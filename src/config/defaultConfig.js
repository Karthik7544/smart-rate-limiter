require('dotenv').config()

const defaultConfig = {
  // Redis connection
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    retryStrategy: (times) => {
      if (times > 3) return null
      return Math.min(times * 200, 2000)
    }
  },

  // Time window for rate limiting (1 minute default)
  windowMs: parseInt(process.env.WINDOW_MS) || 60000,

  // Request limits per plan
  plans: {
    free: {
      limit: parseInt(process.env.FREE_PLAN_LIMIT) || 50,
      windowMs: parseInt(process.env.WINDOW_MS) || 60000
    },
    paid: {
      limit: parseInt(process.env.PAID_PLAN_LIMIT) || 500,
      windowMs: parseInt(process.env.WINDOW_MS) || 60000
    },
    enterprise: {
      limit: parseInt(process.env.ENTERPRISE_PLAN_LIMIT) || 5000,
      windowMs: parseInt(process.env.WINDOW_MS) || 60000
    }
  },

  // Warning threshold percentage (warn at 80% of limit)
  warningThreshold: 0.8,

  // Abuse detection
  abuse: {
    threshold: parseInt(process.env.ABUSE_THRESHOLD) || 5,
    windowMs: parseInt(process.env.ABUSE_WINDOW_MS) || 300000,
    penaltyMultiplier: parseFloat(process.env.ABUSE_PENALTY_MULTIPLIER) || 0.5
  },

  // Endpoint sensitivity tiers
  sensitivity: {
    high: ['/auth', '/login', '/payment', '/reset-password'],
    medium: ['/api', '/user'],
    low: ['/public', '/health']
  },

  // High sensitivity multiplier (stricter limits)
  sensitivityMultipliers: {
    high: 0.3,
    medium: 0.7,
    low: 1.5
  },

  // Whitelist — these bypass rate limiting
  whitelist: {
    ips: [],
    userIds: [],
    apiKeys: []
  },

  // Dashboard
  dashboard: {
    enabled: process.env.DASHBOARD_ENABLED !== 'false',
    path: '/dashboard'
  }
}

module.exports = defaultConfig
