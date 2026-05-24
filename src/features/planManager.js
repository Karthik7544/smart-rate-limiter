class PlanManager {
  constructor(config) {
    this.config = config
  }

  // Get limits for a specific plan
  getPlanLimits(plan) {
    const planConfig = this.config.plans[plan]

    // If plan not found default to free
    if (!planConfig) {
      return this.config.plans.free
    }

    return planConfig
  }

  // Apply sensitivity multiplier to limit
  // High sensitivity endpoints get stricter limits
  applySensitivityMultiplier(limit, sensitivity) {
    const multiplier =
      this.config.sensitivityMultipliers[sensitivity] || 1
    return Math.floor(limit * multiplier)
  }

  // Get effective limit for a request
  // Combines plan limit with sensitivity adjustment
  getEffectiveLimit(plan, sensitivity) {
    const planLimits = this.getPlanLimits(plan)
    const effectiveLimit = this.applySensitivityMultiplier(
      planLimits.limit,
      sensitivity
    )

    return {
      limit: effectiveLimit,
      windowMs: planLimits.windowMs,
      plan,
      sensitivity
    }
  }

  // Get human readable plan info
  getPlanInfo(plan) {
    const limits = this.getPlanLimits(plan)
    return {
      plan,
      requestsPerMinute: limits.limit,
      windowSeconds: limits.windowMs / 1000
    }
  }

  // Check if plan exists
  isValidPlan(plan) {
    return Object.keys(this.config.plans).includes(plan)
  }

  // Get all available plans
  getAllPlans() {
    return Object.keys(this.config.plans).map(plan => ({
      name: plan,
      ...this.getPlanInfo(plan)
    }))
  }
}

module.exports = PlanManager