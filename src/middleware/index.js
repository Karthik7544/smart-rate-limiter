const Redis = require('ioredis')
const RateLimiter = require('../core/rateLimiter')
const defaultConfig = require('../config/defaultConfig')

function mergeConfig(base, override = {}) {
  return {
    ...base,
    ...override,
    redis: { ...base.redis, ...override.redis },
    plans: { ...base.plans, ...override.plans },
    abuse: { ...base.abuse, ...override.abuse },
    sensitivity: { ...base.sensitivity, ...override.sensitivity },
    sensitivityMultipliers: {
      ...base.sensitivityMultipliers,
      ...override.sensitivityMultipliers
    },
    whitelist: {
      ...base.whitelist,
      ...override.whitelist
    },
    dashboard: {
      ...base.dashboard,
      ...override.dashboard
    }
  }
}

function createSmartRateLimiter(options = {}) {
  const config = mergeConfig(defaultConfig, options)
  const redisClient = options.redisClient || new Redis(config.redis)
  const limiter = new RateLimiter(redisClient, config)

  const middleware = (req, res, next) => {
    limiter.handle(req, res, next).catch(next)
  }

  middleware.limiter = limiter
  middleware.redis = redisClient
  middleware.config = config
  middleware.whitelist = limiter.whitelistManager

  return middleware
}

module.exports = createSmartRateLimiter
module.exports.createSmartRateLimiter = createSmartRateLimiter
module.exports.RateLimiter = RateLimiter
