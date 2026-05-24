const SlidingWindow = require('../src/core/slidingWindow')
const FakeRedis = require('./helpers/fakeRedis')

describe('SlidingWindow', () => {
  let redis
  let window

  beforeEach(() => {
    redis = new FakeRedis()
    window = new SlidingWindow(redis)
  })

  test('counts requests correctly within window', async () => {
    await window.isAllowed('rate:user:1', 3, 60000)
    const result = await window.isAllowed('rate:user:1', 3, 60000)

    expect(result.allowed).toBe(true)
    expect(result.requestCount).toBe(2)
    expect(result.remaining).toBe(1)
  })

  test('removes expired requests outside window', async () => {
    await redis.zadd('rate:user:1', Date.now() - 120000, 'old-request')

    const result = await window.isAllowed('rate:user:1', 3, 60000)

    expect(result.requestCount).toBe(1)
    expect(result.remaining).toBe(2)
  })

  test('returns accurate remaining count', async () => {
    const result = await window.isAllowed('rate:user:1', 5, 60000)

    expect(result.remaining).toBe(4)
    expect(result.limit).toBe(5)
  })

  test('resets correctly after window expires', async () => {
    await window.isAllowed('rate:user:1', 1, 60000)
    await window.reset('rate:user:1')

    expect(await window.getCount('rate:user:1', 60000)).toBe(0)
  })
})
