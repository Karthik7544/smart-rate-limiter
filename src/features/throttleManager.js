class ThrottleManager {
  constructor(config) {
    this.warningThreshold = config.warningThreshold || 0.8
  }

  // Check if request is in warning zone
  isInWarningZone(requestCount, limit) {
    const usagePercentage = requestCount / limit
    return usagePercentage >= this.warningThreshold && requestCount <= limit
  }

  // Calculate retry after in seconds
  calculateRetryAfter(resetTime) {
    const now = Date.now()
    const retryAfterMs = resetTime - now
    return Math.ceil(retryAfterMs / 1000)
  }

  // Calculate usage percentage
  calculateUsagePercentage(requestCount, limit) {
    return Math.min(100, Math.floor((requestCount / limit) * 100))
  }

  // Build rate limit headers for response
  buildHeaders(windowResult, limit) {
    const retryAfter = this.calculateRetryAfter(windowResult.resetTime)
    const usagePercentage = this.calculateUsagePercentage(
      windowResult.requestCount,
      limit
    )

    const headers = {
      'X-RateLimit-Limit': limit,
      'X-RateLimit-Remaining': windowResult.remaining,
      'X-RateLimit-Reset': Math.ceil(windowResult.resetTime / 1000),
      'X-RateLimit-Usage-Percent': usagePercentage
    }

    // Add warning header if in warning zone
    if (this.isInWarningZone(windowResult.requestCount, limit)) {
      headers['X-RateLimit-Warning'] =
        `Approaching limit. ${windowResult.remaining} requests remaining`
    }

    // Add retry after header if blocked
    if (!windowResult.allowed) {
      headers['Retry-After'] = retryAfter
      headers['X-RateLimit-Reason'] = 'Rate limit exceeded'
    }

    return headers
  }

  // Get throttle status
  getStatus(windowResult, limit) {
    if (!windowResult.allowed) {
      return 'blocked'
    }

    if (this.isInWarningZone(windowResult.requestCount, limit)) {
      return 'warning'
    }

    return 'allowed'
  }

  // Build blocked response body
  buildBlockedResponse(windowResult, limit, plan) {
    const retryAfter = this.calculateRetryAfter(windowResult.resetTime)

    return {
      error: 'Too Many Requests',
      message: `Rate limit exceeded for ${plan} plan`,
      limit,
      retryAfter,
      resetAt: new Date(windowResult.resetTime).toISOString()
    }
  }
}

module.exports = ThrottleManager