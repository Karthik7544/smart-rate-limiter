const logger = require('../logger/logger')

class AbuseDetector {
  constructor(redisClient, config) {
    this.redis = redisClient
    this.threshold = config.abuse.threshold
    this.windowMs = config.abuse.windowMs
  }

  // Build abuse tracking key for identity
  buildAbuseKey(fingerprint) {
    return `abuse:${fingerprint}`
  }

  // Record a limit violation for identity
  async recordViolation(fingerprint, endpoint) {
    const key = this.buildAbuseKey(fingerprint)

    try {
      const pipeline = this.redis.pipeline()

      // Increment abuse score
      pipeline.incr(key)

      // Set expiry window for abuse tracking
      pipeline.expire(key, Math.ceil(this.windowMs / 1000))

      const results = await pipeline.exec()
      const abuseScore = results[0][1]

      // Check if abuse threshold exceeded
      if (abuseScore >= this.threshold) {
        logger.abuse(fingerprint, abuseScore, endpoint)
        return {
          isAbuser: true,
          abuseScore,
          message: 'Repeated violations detected'
        }
      }

      return {
        isAbuser: false,
        abuseScore,
        message: 'Violation recorded'
      }
    } catch (error) {
      logger.redisError(error)
      return {
        isAbuser: false,
        abuseScore: 0,
        message: 'Error recording violation'
      }
    }
  }

  // Get current abuse score for identity
  async getAbuseScore(fingerprint) {
    const key = this.buildAbuseKey(fingerprint)

    try {
      const score = await this.redis.get(key)
      return parseInt(score) || 0
    } catch (error) {
      logger.redisError(error)
      return 0
    }
  }

  // Check if identity is currently flagged as abuser
  async isAbuser(fingerprint) {
    const score = await this.getAbuseScore(fingerprint)
    return score >= this.threshold
  }

  // Reset abuse score for identity
  async resetAbuse(fingerprint) {
    const key = this.buildAbuseKey(fingerprint)

    try {
      await this.redis.del(key)
      return true
    } catch (error) {
      logger.redisError(error)
      return false
    }
  }

  // Get all current abusers from Redis
  async getAllAbusers() {
    try {
      const keys = await this.redis.keys('abuse:*')
      const abusers = []

      for (const key of keys) {
        const score = await this.redis.get(key)
        const fingerprint = key.replace('abuse:', '')

        if (parseInt(score) >= this.threshold) {
          abusers.push({
            fingerprint,
            abuseScore: parseInt(score)
          })
        }
      }

      return abusers
    } catch (error) {
      logger.redisError(error)
      return []
    }
  }
}

module.exports = AbuseDetector