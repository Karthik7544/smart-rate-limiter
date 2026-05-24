const crypto = require('crypto')

class IdentityResolver {
  constructor(config) {
    this.config = config
  }

  // Extract IP address from request
  // Handles proxies and load balancers
  extractIP(req) {
    const forwarded = req.headers['x-forwarded-for']
    if (forwarded) {
      // x-forwarded-for can contain multiple IPs
      // first one is the real client IP
      return forwarded.split(',')[0].trim()
    }

    return (
      req.headers['x-real-ip'] ||
      req.connection?.remoteAddress ||
      req.socket?.remoteAddress ||
      'unknown'
    )
  }

  // Extract user ID from request
  // Checks headers, query params, and body
  extractUserID(req) {
    return (
      req.headers['x-user-id'] ||
      req.user?.id ||
      req.query?.userId ||
      null
    )
  }

  // Extract API key from request
  extractAPIKey(req) {
    const authHeader = req.headers['authorization']
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7)
    }

    return (
      req.headers['x-api-key'] ||
      req.query?.apiKey ||
      null
    )
  }

  // Extract plan from request
  extractPlan(req) {
    return (
      req.headers['x-plan'] ||
      req.user?.plan ||
      'free'
    )
  }

  hashValue(value) {
    return crypto
      .createHash('sha256')
      .update(String(value))
      .digest('hex')
      .slice(0, 12)
  }

  // Build composite fingerprint from all identifiers
  buildFingerprint(ip, userId, apiKey) {
    const parts = [`ip=${ip || 'unknown'}`]
    if (userId) parts.push(`user=${userId}`)
    if (apiKey) parts.push(`key=${this.hashValue(apiKey)}`)
    return `identity:${parts.join('|')}`
  }

  // Get endpoint sensitivity tier
  getEndpointSensitivity(path, sensitivityConfig) {
    for (const [tier, paths] of Object.entries(sensitivityConfig)) {
      if (paths.some(p => path.startsWith(p))) {
        return tier
      }
    }
    return 'medium'
  }

  // Resolve complete identity from request
  resolve(req) {
    const ip = this.extractIP(req)
    const userId = this.extractUserID(req)
    const apiKey = this.extractAPIKey(req)
    const plan = this.extractPlan(req)
    const fingerprint = this.buildFingerprint(ip, userId, apiKey)
    const sensitivity = this.getEndpointSensitivity(
      req.path,
      this.config.sensitivity
    )

    return {
      ip,
      userId,
      apiKey,
      plan,
      fingerprint,
      sensitivity,
      endpoint: req.path,
      method: req.method
    }
  }
}

module.exports = IdentityResolver
