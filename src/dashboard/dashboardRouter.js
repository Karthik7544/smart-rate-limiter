const express = require('express')
const path = require('path')

function createDashboardRouter(redisClient, limiter) {
  const router = express.Router()
  const dashboardFile = path.join(__dirname, 'dashboardUI.html')

  router.get('/', (req, res) => {
    res.sendFile(dashboardFile)
  })

  router.use(express.static(__dirname))

  router.get('/stats', async (req, res, next) => {
    try {
      if (limiter && typeof limiter.getDashboardStats === 'function') {
        return res.json(limiter.getDashboardStats())
      }

      const keys = await redisClient.keys('rate:*')
      const abuseKeys = await redisClient.keys('abuse:*')
      const topHitters = []
      let totalRequests = 0

      for (const key of keys) {
        const count = await redisClient.zcard(key)
        totalRequests += count
        topHitters.push({ key, count })
      }

      const abusers = limiter ? await limiter.abuseDetector.getAllAbusers() : []

      return res.json({
        metrics: {
          requestsPerMinute: totalRequests,
          changeFromLastMinute: 0,
          allowed: totalRequests,
          blocked: 0,
          warning: 0,
          abusersFlagged: abusers.length,
          avgLatency: 0,
          p99Latency: 0,
          passRate: 100,
          blockRate: 0
        },
        planDistribution: [
          { plan: 'enterprise', count: 0, percent: 0 },
          { plan: 'paid', count: 0, percent: 0 },
          { plan: 'free', count: 0, percent: 0 }
        ],
        topHitters: topHitters.sort((a, b) => b.count - a.count).slice(0, 5).map(item => ({
          identity: item.key,
          displayIdentity: item.key,
          status: 'free',
          count: item.count
        })),
        endpointActivity: [],
        recentActivity: abuseKeys.map(key => ({
          type: 'abuse',
          displayIdentity: key.replace('abuse:', ''),
          endpoint: 'unknown',
          plan: 'unknown',
          used: 0,
          limit: 0,
          retryAfter: 0,
          timestamp: Date.now()
        })).slice(0, 20),
        generatedAt: new Date().toISOString()
      })
    } catch (error) {
      next(error)
    }
  })

  return router
}

module.exports = createDashboardRouter
