require('dotenv').config()

const express = require('express')
const createSmartRateLimiter = require('../src/middleware')
const createDashboardRouter = require('../src/dashboard/dashboardRouter')
const logger = require('../src/logger/logger')

const app = express()
const port = process.env.PORT || 3000

app.use(express.json())
app.set('trust proxy', true)

const smartLimiter = createSmartRateLimiter()

app.use((req, res, next) => {
  if (req.path.startsWith('/dashboard') || req.path === '/health') return next()
  return smartLimiter(req, res, next)
})

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'smart-rate-limiter' })
})

app.get('/api/data', (req, res) => {
  res.json({
    ok: true,
    message: 'Business-aware request accepted',
    rateLimit: {
      identity: req.rateLimit.identity.fingerprint,
      plan: req.rateLimit.identity.plan,
      sensitivity: req.rateLimit.identity.sensitivity,
      remaining: req.rateLimit.windowResult.remaining
    }
  })
})

app.post('/auth/login', (req, res) => {
  res.json({
    ok: true,
    message: 'Login endpoint protected with high sensitivity limits'
  })
})

app.get('/public/info', (req, res) => {
  res.json({
    ok: true,
    message: 'Public endpoint protected with low sensitivity limits'
  })
})

app.post('/payment/charge', (req, res) => {
  res.json({
    ok: true,
    message: 'Payment endpoint protected with high sensitivity limits'
  })
})

app.use('/dashboard', createDashboardRouter(smartLimiter.redis, smartLimiter.limiter))

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error)
  res.status(500).json({
    error: 'Internal Server Error',
    message: error.message
  })
})

const server = app.listen(port, () => {
  logger.serverStarted(port)
})

process.on('SIGINT', async () => {
  await smartLimiter.redis.quit()
  server.close(() => process.exit(0))
})
