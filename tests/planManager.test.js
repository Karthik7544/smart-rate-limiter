const PlanManager = require('../src/features/planManager')
const defaultConfig = require('../src/config/defaultConfig')

describe('PlanManager', () => {
  const manager = new PlanManager(defaultConfig)

  test('free user gets 50 request limit before sensitivity adjustment', () => {
    expect(manager.getPlanLimits('free').limit).toBe(50)
  })

  test('paid user gets 500 request limit before sensitivity adjustment', () => {
    expect(manager.getPlanLimits('paid').limit).toBe(500)
  })

  test('enterprise user gets 5000 request limit before sensitivity adjustment', () => {
    expect(manager.getPlanLimits('enterprise').limit).toBe(5000)
  })

  test('unknown user defaults to free tier', () => {
    expect(manager.getPlanLimits('unknown').limit).toBe(50)
  })

  test('applies endpoint sensitivity multiplier', () => {
    const limit = manager.getEffectiveLimit('free', 'high')

    expect(limit.limit).toBe(15)
    expect(limit.sensitivity).toBe('high')
  })
})
