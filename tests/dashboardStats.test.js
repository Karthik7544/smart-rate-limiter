const RateLimiter = require('../src/core/rateLimiter')
const FakeRedis = require('./helpers/fakeRedis')
const defaultConfig = require('../src/config/defaultConfig')

describe('dashboard stats telemetry', () => {
  test('returns metrics and activity required by dashboard UI', async () => {
    const limiter = new RateLimiter(new FakeRedis(), {
      ...defaultConfig,
      plans: {
        free: { limit: 5, windowMs: 60000 },
        paid: { limit: 10, windowMs: 60000 },
        enterprise: { limit: 50, windowMs: 60000 }
      },
      sensitivityMultipliers: {
        high: 1,
        medium: 1,
        low: 1
      }
    })
    const req = {
      headers: {
        'x-user-id': 'dashboard_user',
        'x-plan': 'free'
      },
      path: '/api/data',
      method: 'GET',
      query: {},
      socket: { remoteAddress: '127.0.0.1' }
    }
    const res = {
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      json: jest.fn()
    }
    const next = jest.fn()

    await limiter.handle(req, res, next)
    const stats = limiter.getDashboardStats()

    expect(stats.metrics.requestsPerMinute).toBe(1)
    expect(stats.metrics.allowed).toBe(1)
    expect(stats.planDistribution).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ plan: 'free', count: 1 })
      ])
    )
    expect(stats.topHitters[0]).toEqual(
      expect.objectContaining({
        displayIdentity: expect.stringContaining('dashboard_user'),
        count: 1
      })
    )
    expect(stats.endpointActivity[0]).toEqual(
      expect.objectContaining({
        method: 'GET',
        endpoint: '/api/data',
        count: 1
      })
    )
    expect(stats.recentActivity[0]).toEqual(
      expect.objectContaining({
        endpoint: '/api/data',
        plan: 'free'
      })
    )
  })
})
