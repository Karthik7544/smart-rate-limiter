const logger = require('../logger/logger')

class SlidingWindow {
  constructor(redisClient) {
    this.redis = redisClient
  }

  // Core sliding window algorithm using Redis sorted sets
  async isAllowed(key, limit, windowMs) {
    const now = Date.now()
    const windowStart = now - windowMs

    try {
      // Use Redis pipeline for atomic operations
      const pipeline = this.redis.pipeline()

      // Remove requests outside current window
      pipeline.zremrangebyscore(key, '-inf', windowStart)

      // Add current request with timestamp as score
      pipeline.zadd(key, now, `${now}-${Math.random()}`)

      // Count total requests in current window
      pipeline.zcard(key)

      // Set expiry on key to auto cleanup
      pipeline.expire(key, Math.ceil(windowMs / 1000))

      const results = await pipeline.exec()

      // zcard result is at index 2
      const requestCount = results[2][1]

      // Calculate remaining requests
      const remaining = Math.max(0, limit - requestCount)

      // Calculate when window resets
      const oldestRequest = await this.redis.zrange(key, 0, 0, 'WITHSCORES')
      let resetTime = now + windowMs

      if (oldestRequest.length >= 2) {
        resetTime = parseInt(oldestRequest[1]) + windowMs
      }

      return {
        allowed: requestCount <= limit,
        requestCount,
        remaining,
        resetTime,
        limit
      }
    } catch (error) {
      logger.redisError(error)
      // Fail open — if Redis errors, allow request
      return {
        allowed: true,
        requestCount: 0,
        remaining: limit,
        resetTime: now + windowMs,
        limit
      }
    }
  }

  // Get current request count without adding new request
  async getCount(key, windowMs) {
    const now = Date.now()
    const windowStart = now - windowMs

    try {
      await this.redis.zremrangebyscore(key, '-inf', windowStart)
      const count = await this.redis.zcard(key)
      return count
    } catch (error) {
      logger.redisError(error)
      return 0
    }
  }

  // Clear all requests for a key
  async reset(key) {
    try {
      await this.redis.del(key)
      return true
    } catch (error) {
      logger.redisError(error)
      return false
    }
  }
}

module.exports = SlidingWindow