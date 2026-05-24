const winston = require('winston')

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.timestamp({ format: 'HH:mm:ss' }),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
          const metaStr = Object.keys(meta).length
            ? JSON.stringify(meta, null, 0)
            : ''
          return `[${timestamp}] ${level}: ${message} ${metaStr}`
        })
      )
    })
  ]
})

// Rate limit specific log methods
const rateLimitLogger = {
  // Request passed through
  allowed: (identity, endpoint, remaining, plan) => {
    logger.info('REQUEST ALLOWED', {
      identity,
      endpoint,
      remaining,
      plan
    })
  },

  // Request in warning zone
  warning: (identity, endpoint, remaining, plan) => {
    logger.warn('APPROACHING LIMIT', {
      identity,
      endpoint,
      remaining,
      plan,
      alert: 'user approaching rate limit'
    })
  },

  // Request blocked
  blocked: (identity, endpoint, retryAfter, plan) => {
    logger.warn('REQUEST BLOCKED', {
      identity,
      endpoint,
      retryAfter,
      plan,
      alert: 'rate limit exceeded'
    })
  },

  // Abuse detected
  abuse: (identity, abuseScore, endpoint) => {
    logger.error('ABUSE DETECTED', {
      identity,
      abuseScore,
      endpoint,
      alert: 'repeated limit violations detected'
    })
  },

  // Whitelisted request
  whitelisted: (identity, endpoint) => {
    logger.info('WHITELISTED REQUEST', {
      identity,
      endpoint,
      alert: 'bypassing rate limit'
    })
  },

  // Redis connection
  redisConnected: () => {
    logger.info('Redis connected successfully')
  },

  // Redis error
  redisError: (error) => {
    logger.error('Redis connection error', { error: error.message })
  },

  // Server start
  serverStarted: (port) => {
    logger.info(`Server running on port ${port}`)
  }
}

module.exports = rateLimitLogger