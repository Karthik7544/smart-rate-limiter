const express = require('express')
const request = require('supertest')
const createSmartRateLimiter = require('../src/middleware')
const FakeRedis = require('./helpers/fakeRedis')

function buildApp(options = {}) {
  const app = express()
  const middleware = createSmartRateLimiter({
    redisClient: new FakeRedis(),
    plans: {
      free: { limit: 5, windowMs: 60000 },
      paid: { limit: 10, windowMs: 60000 },
      enterprise: { limit: 50, windowMs: 60000 }
    },
    sensitivityMultipliers: {
      high: 1,
      medium: 1,
      low: 1
    },
    ...options
  })

  app.use(middleware)
  app.get('/api/data', (req, res) => res.json({ ok: true }))
  app.get('/auth/login', (req, res) => res.json({ ok: true }))
  return { app, middleware }
}

describe('RateLimiter middleware', () => {
  test('allows requests under limit', async () => {
    const { app } = buildApp()

    const res = await request(app).get('/api/data').set('x-user-id', 'free_1')

    expect(res.status).toBe(200)
    expect(res.headers['x-ratelimit-remaining']).toBe('4')
  })

  test('blocks requests over limit', async () => {
    const { app } = buildApp()

    for (let i = 0; i < 5; i += 1) {
      await request(app).get('/api/data').set('x-user-id', 'free_2')
    }
    const res = await request(app).get('/api/data').set('x-user-id', 'free_2')

    expect(res.status).toBe(429)
    expect(res.body.error).toBe('Too Many Requests')
  })

  test('returns 429 with correct headers', async () => {
    const { app } = buildApp()

    for (let i = 0; i < 6; i += 1) {
      await request(app).get('/api/data').set('x-user-id', 'free_3')
    }
    const res = await request(app).get('/api/data').set('x-user-id', 'free_3')

    expect(res.status).toBe(429)
    expect(res.headers['retry-after']).toBeDefined()
    expect(res.headers['x-ratelimit-reason']).toBeDefined()
  })

  test('attaches warning header at 80% threshold', async () => {
    const { app } = buildApp()

    for (let i = 0; i < 4; i += 1) {
      await request(app).get('/api/data').set('x-user-id', 'free_4')
    }
    const res = await request(app).get('/api/data').set('x-user-id', 'free_4')

    expect(res.status).toBe(200)
    expect(res.headers['x-ratelimit-warning']).toContain('Approaching limit')
  })

  test('returns correct retry-after value', async () => {
    const { app } = buildApp()

    for (let i = 0; i < 6; i += 1) {
      await request(app).get('/api/data').set('x-user-id', 'free_5')
    }
    const res = await request(app).get('/api/data').set('x-user-id', 'free_5')

    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0)
  })

  test('paid plan gets a higher threshold than free plan', async () => {
    const { app } = buildApp()

    for (let i = 0; i < 6; i += 1) {
      await request(app).get('/api/data').set('x-user-id', 'paid_1').set('x-plan', 'paid')
    }
    const res = await request(app).get('/api/data').set('x-user-id', 'paid_1').set('x-plan', 'paid')

    expect(res.status).toBe(200)
    expect(res.headers['x-ratelimit-plan']).toBe('paid')
  })

  test('whitelisted IP bypasses rate limiting', async () => {
    const { app } = buildApp({
      whitelist: {
        ips: ['::ffff:127.0.0.1'],
        userIds: [],
        apiKeys: []
      }
    })

    for (let i = 0; i < 8; i += 1) {
      const res = await request(app).get('/api/data')
      expect(res.status).toBe(200)
      expect(res.headers['x-ratelimit-bypass']).toBe('whitelist')
    }
  })
})
