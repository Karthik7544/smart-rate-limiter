const AbuseDetector = require('../src/features/abuseDetector')
const FakeRedis = require('./helpers/fakeRedis')
const defaultConfig = require('../src/config/defaultConfig')

describe('AbuseDetector', () => {
  let detector

  beforeEach(() => {
    detector = new AbuseDetector(new FakeRedis(), {
      ...defaultConfig,
      abuse: { ...defaultConfig.abuse, threshold: 3 }
    })
  })

  test('increments abuse score on repeated limit hits', async () => {
    await detector.recordViolation('user:free_123', '/api/data')
    const result = await detector.recordViolation('user:free_123', '/api/data')

    expect(result.abuseScore).toBe(2)
    expect(result.isAbuser).toBe(false)
  })

  test('escalates restrictions after threshold', async () => {
    await detector.recordViolation('user:free_123', '/api/data')
    await detector.recordViolation('user:free_123', '/api/data')
    const result = await detector.recordViolation('user:free_123', '/api/data')

    expect(result.isAbuser).toBe(true)
    expect(result.abuseScore).toBe(3)
  })

  test('resets score after clean period when reset is called', async () => {
    await detector.recordViolation('user:free_123', '/api/data')
    await detector.resetAbuse('user:free_123')

    expect(await detector.getAbuseScore('user:free_123')).toBe(0)
  })

  test('flags IP as abusive correctly', async () => {
    await detector.recordViolation('ip:127.0.0.1', '/auth/login')
    await detector.recordViolation('ip:127.0.0.1', '/auth/login')
    await detector.recordViolation('ip:127.0.0.1', '/auth/login')

    expect(await detector.isAbuser('ip:127.0.0.1')).toBe(true)
  })
})
