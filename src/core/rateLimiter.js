const SlidingWindow = require('./slidingWindow')
const IdentityResolver = require('./identityResolver')
const PlanManager = require('../features/planManager')
const AbuseDetector = require('../features/abuseDetector')
const ThrottleManager = require('../features/throttleManager')
const WhitelistManager = require('../features/whitelistManager')
const logger = require('../logger/logger')

class RateLimiter {
  constructor(redisClient, config) {
    this.redis = redisClient
    this.config = config
    this.window = new SlidingWindow(redisClient)
    this.identityResolver = new IdentityResolver(config)
    this.planManager = new PlanManager(config)
    this.abuseDetector = new AbuseDetector(redisClient, config)
    this.throttleManager = new ThrottleManager(config)
    this.whitelistManager = new WhitelistManager(config)
    this.telemetry = {
      events: [],
      activity: [],
      totals: {
        allowed: 0,
        blocked: 0,
        warning: 0,
        whitelisted: 0
      }
    }
  }

  buildRateLimitKey(identity) {
    return [
      'rate',
      identity.sensitivity,
      identity.method,
      identity.endpoint.replace(/[^\w:-]/g, '_'),
      identity.fingerprint
    ].join(':')
  }

  applyAbusePenalty(limit, isAbuser) {
    if (!isAbuser) return limit
    const multiplier = this.config.abuse.penaltyMultiplier || 0.5
    return Math.max(1, Math.floor(limit * multiplier))
  }

  setHeaders(res, headers) {
    Object.entries(headers).forEach(([name, value]) => {
      res.setHeader(name, String(value))
    })
  }

  formatIdentity(fingerprint) {
    return fingerprint
      .replace('identity:', '')
      .replace('user=', '')
      .replace('ip=', 'ip:')
      .slice(0, 96)
  }

  pruneTelemetry(now = Date.now()) {
    this.telemetry.events = this.telemetry.events.filter(event => now - event.timestamp <= 120000)
    this.telemetry.activity = this.telemetry.activity.slice(0, 20)
  }

  recordTelemetry(decision, req, durationMs) {
    const now = Date.now()
    const retryAfter = decision.windowResult
      ? this.throttleManager.calculateRetryAfter(decision.windowResult.resetTime)
      : 0
    const status = decision.status
    const event = {
      timestamp: now,
      status,
      allowed: decision.allowed,
      identity: decision.identity.fingerprint,
      displayIdentity: this.formatIdentity(decision.identity.fingerprint),
      endpoint: decision.identity.endpoint,
      method: decision.identity.method,
      plan: decision.identity.plan,
      sensitivity: decision.identity.sensitivity,
      limit: decision.plan.limit,
      used: decision.windowResult?.requestCount || 0,
      remaining: decision.windowResult?.remaining || decision.plan.limit,
      retryAfter,
      durationMs,
      abuseScore: decision.abuse?.abuseScore || 0
    }

    this.telemetry.events.push(event)
    this.telemetry.totals[status] = (this.telemetry.totals[status] || 0) + 1

    this.telemetry.activity.unshift({
      ...event,
      type: decision.abuse?.isAbuser && !decision.allowed ? 'abuse' : status
    })

    this.pruneTelemetry(now)
  }

  getDashboardStats() {
    const now = Date.now()
    this.pruneTelemetry(now)

    const events = this.telemetry.events
    const currentMinute = events.filter(event => now - event.timestamp <= 60000)
    const previousMinute = events.filter(event => now - event.timestamp > 60000)
    const countBy = (items, predicate) => items.filter(predicate).length
    const requestsPerMinute = currentMinute.length
    const previousCount = previousMinute.length
    const changeFromLastMinute = previousCount
      ? Math.round(((requestsPerMinute - previousCount) / previousCount) * 100)
      : requestsPerMinute > 0 ? 100 : 0
    const allowed = countBy(currentMinute, event => event.allowed)
    const blocked = countBy(currentMinute, event => !event.allowed)
    const warning = countBy(currentMinute, event => event.status === 'warning')
    const abusers = currentMinute.filter(event => event.abuseScore >= this.config.abuse.threshold)
    const latencyValues = currentMinute.map(event => event.durationMs).sort((a, b) => a - b)
    const avgLatency = latencyValues.length
      ? Math.round(latencyValues.reduce((sum, value) => sum + value, 0) / latencyValues.length)
      : 0
    const p99Index = latencyValues.length ? Math.min(latencyValues.length - 1, Math.ceil(latencyValues.length * 0.99) - 1) : 0
    const p99Latency = latencyValues[p99Index] || 0
    const passRate = requestsPerMinute ? Math.round((allowed / requestsPerMinute) * 100) : 100
    const blockRate = requestsPerMinute ? Math.round((blocked / requestsPerMinute) * 100) : 0

    const planDistribution = ['enterprise', 'paid', 'free'].map(plan => ({
      plan,
      count: countBy(currentMinute, event => event.plan === plan)
    }))
    const maxPlanCount = Math.max(1, ...planDistribution.map(item => item.count))

    const groupByKey = (items, getKey, build) => {
      const map = new Map()
      items.forEach(item => {
        const key = getKey(item)
        const existing = map.get(key) || build(item)
        existing.count += 1
        existing.blocked += item.allowed ? 0 : 1
        existing.warning += item.status === 'warning' ? 1 : 0
        existing.abuseScore = Math.max(existing.abuseScore || 0, item.abuseScore || 0)
        map.set(key, existing)
      })
      return Array.from(map.values()).sort((a, b) => b.count - a.count)
    }

    const topHitters = groupByKey(
      currentMinute,
      event => event.identity,
      event => ({
        identity: event.identity,
        displayIdentity: event.displayIdentity,
        plan: event.plan,
        status: event.abuseScore >= this.config.abuse.threshold
          ? 'abuse'
          : event.allowed ? event.status : 'blocked',
        count: 0,
        blocked: 0,
        warning: 0,
        abuseScore: event.abuseScore
      })
    ).slice(0, 5)

    const endpointActivity = groupByKey(
      currentMinute,
      event => `${event.method} ${event.endpoint}`,
      event => ({
        method: event.method,
        endpoint: event.endpoint,
        sensitivity: event.sensitivity,
        status: event.sensitivity === 'high' ? 'high sensitivity' : 'normal',
        count: 0,
        blocked: 0,
        warning: 0,
        abuseScore: event.abuseScore
      })
    )

    return {
      metrics: {
        requestsPerMinute,
        changeFromLastMinute,
        allowed,
        blocked,
        warning,
        abusersFlagged: new Set(abusers.map(event => event.identity)).size,
        avgLatency,
        p99Latency,
        passRate,
        blockRate
      },
      planDistribution: planDistribution.map(item => ({
        ...item,
        percent: Math.round((item.count / maxPlanCount) * 100)
      })),
      topHitters,
      endpointActivity,
      recentActivity: this.telemetry.activity,
      generatedAt: new Date(now).toISOString()
    }
  }

  async check(req) {
    const identity = this.identityResolver.resolve(req)
    const plan = this.planManager.getEffectiveLimit(identity.plan, identity.sensitivity)

    if (this.whitelistManager.isWhitelisted(identity)) {
      return {
        allowed: true,
        status: 'whitelisted',
        identity,
        plan,
        headers: {
          'X-RateLimit-Bypass': 'whitelist'
        }
      }
    }

    const isAbuser = await this.abuseDetector.isAbuser(identity.fingerprint)
    const effectiveLimit = this.applyAbusePenalty(plan.limit, isAbuser)
    const key = this.buildRateLimitKey(identity)
    const windowResult = await this.window.isAllowed(key, effectiveLimit, plan.windowMs)
    const headers = this.throttleManager.buildHeaders(windowResult, effectiveLimit)
    const status = this.throttleManager.getStatus(windowResult, effectiveLimit)
    let abuseScore = isAbuser ? await this.abuseDetector.getAbuseScore(identity.fingerprint) : 0

    headers['X-RateLimit-Plan'] = identity.plan
    headers['X-RateLimit-Identity'] = identity.fingerprint
    headers['X-RateLimit-Sensitivity'] = identity.sensitivity
    if (abuseScore) headers['X-RateLimit-Abuse-Score'] = abuseScore

    let abuse = { isAbuser, abuseScore }
    if (!windowResult.allowed) {
      abuse = await this.abuseDetector.recordViolation(identity.fingerprint, identity.endpoint)
      abuseScore = abuse.abuseScore
      if (abuse.isAbuser) {
        headers['X-RateLimit-Reason'] = 'Repeated limit violations detected'
        headers['X-RateLimit-Abuse-Score'] = abuseScore
      }
    }

    return {
      allowed: windowResult.allowed,
      status,
      identity,
      plan: { ...plan, limit: effectiveLimit },
      windowResult,
      headers,
      abuse
    }
  }

  async handle(req, res, next) {
    const startedAt = Date.now()
    const decision = await this.check(req)

    req.rateLimit = decision
    this.setHeaders(res, decision.headers)

    if (decision.status === 'whitelisted') {
      this.recordTelemetry(decision, req, Date.now() - startedAt)
      logger.whitelisted(decision.identity.fingerprint, decision.identity.endpoint)
      return next()
    }

    if (decision.allowed) {
      this.recordTelemetry(decision, req, Date.now() - startedAt)
      if (decision.status === 'warning') {
        logger.warning(
          decision.identity.fingerprint,
          decision.identity.endpoint,
          decision.windowResult.remaining,
          decision.identity.plan
        )
      } else {
        logger.allowed(
          decision.identity.fingerprint,
          decision.identity.endpoint,
          decision.windowResult.remaining,
          decision.identity.plan
        )
      }
      return next()
    }

    const retryAfter = this.throttleManager.calculateRetryAfter(decision.windowResult.resetTime)
    logger.blocked(
      decision.identity.fingerprint,
      decision.identity.endpoint,
      retryAfter,
      decision.identity.plan
    )
    this.recordTelemetry(decision, req, Date.now() - startedAt)

    return res.status(429).json(
      this.throttleManager.buildBlockedResponse(
        decision.windowResult,
        decision.plan.limit,
        decision.identity.plan
      )
    )
  }
}

module.exports = RateLimiter
