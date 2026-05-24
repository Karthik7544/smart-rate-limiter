# Smart Rate Limiter

Smart Rate Limiter is an Express middleware that adds business context to rate limiting. It does not only ask, "How many requests came from this IP?" It resolves a composite identity from IP, authenticated user, and API key, maps that identity to a business plan, applies endpoint sensitivity, detects repeated cross-window abuse, and exposes live Redis-backed observability.

Existing rate limiters protect your server. This one protects your business.

## What It Does

- Resolves identity from `x-forwarded-for`, `x-real-ip`, `req.user`, `x-user-id`, bearer tokens, and `x-api-key`.
- Applies plan-aware limits for `free`, `paid`, and `enterprise` users.
- Adjusts limits by endpoint sensitivity: auth and payment routes are stricter, public routes are more relaxed.
- Uses Redis sorted sets for sliding-window accuracy.
- Tracks repeated limit violations as abuse score.
- Applies an abuse penalty after repeated violations.
- Supports runtime whitelisting by IP, user ID, or API key.
- Adds useful rate-limit headers to every protected response.
- Ships with a small dashboard at `/dashboard`.

## Project Structure

```text
smart-rate-limiter/
  src/
    core/
      slidingWindow.js
      identityResolver.js
      rateLimiter.js
    features/
      planManager.js
      abuseDetector.js
      throttleManager.js
      whitelistManager.js
    middleware/
      index.js
    dashboard/
      dashboardRouter.js
      dashboardUI.html
    logger/
      logger.js
    config/
      defaultConfig.js
  tests/
  example/
  artillery.yml
```

## Setup On Windows

Install dependencies:

```bash
npm install
```

Create your environment file:

```bash
copy .env.example .env
```

Start Redis. The easiest Windows-friendly path is Docker Desktop:

```bash
docker run --name smart-rate-redis -p 6379:6379 -d redis:7
```

Start the example app:

```bash
npm run dev
```

Open:

```text
http://localhost:3000/dashboard
```

## Basic Usage

```js
const express = require('express')
const createSmartRateLimiter = require('smart-rate-limiter')

const app = express()
const limiter = createSmartRateLimiter()

app.use(limiter)
app.get('/api/data', (req, res) => res.json({ ok: true }))
app.listen(3000)
```

You can also pass custom config:

```js
const limiter = createSmartRateLimiter({
  plans: {
    free: { limit: 50, windowMs: 60000 },
    paid: { limit: 500, windowMs: 60000 },
    enterprise: { limit: 5000, windowMs: 60000 }
  },
  whitelist: {
    ips: ['127.0.0.1'],
    userIds: ['internal-admin'],
    apiKeys: ['service-key']
  }
})
```

## Response Headers

Successful protected responses include headers like:

```text
X-RateLimit-Limit: 50
X-RateLimit-Remaining: 49
X-RateLimit-Reset: 1760000000
X-RateLimit-Usage-Percent: 2
X-RateLimit-Plan: free
X-RateLimit-Identity: identity:ip=127.0.0.1|user=free_user_123
X-RateLimit-Sensitivity: medium
```

When usage crosses 80%, the response also includes:

```text
X-RateLimit-Warning: Approaching limit. 10 requests remaining
```

When blocked, the response returns `429` with:

```text
Retry-After: 42
X-RateLimit-Reason: Rate limit exceeded
```

## Manual Testing

Normal free user:

```bash
curl -i -H "x-user-id: free_user_123" -H "x-plan: free" http://localhost:3000/api/data
```

Paid user:

```bash
curl -i -H "x-user-id: paid_user_456" -H "x-plan: paid" http://localhost:3000/api/data
```

High-sensitivity auth endpoint:

```bash
curl -i -X POST -H "x-user-id: free_user_123" -H "x-plan: free" http://localhost:3000/auth/login
```

Watch the dashboard while sending traffic:

```text
http://localhost:3000/dashboard
```

## Automated Tests

The Jest tests use an in-memory fake Redis, so unit tests do not require Redis:

```bash
npm test
```

Coverage includes:

- Sliding-window counting and reset behavior.
- Plan limit lookup and sensitivity multipliers.
- Abuse score escalation and reset.
- Express middleware allow, warning, block, retry, paid-plan, and whitelist behavior.

## Load Testing

Run the example server first:

```bash
npm run dev
```

Then run Artillery in a second terminal:

```bash
npm run loadtest
```

Artillery sends free-user, paid-user, and repeated auth-login traffic. While it runs, open `/dashboard` to watch active identities, top hitters, and abuse records update in real time.

## How The Request Pipeline Works

1. Resolve a composite identity from IP, user ID, and API key.
2. Determine endpoint sensitivity from the request path.
3. Load the effective plan limit and apply sensitivity multiplier.
4. Bypass the limiter if IP, user, or API key is whitelisted.
5. Apply an abuse penalty if the identity has repeated violations.
6. Count the request in a Redis-backed sliding window.
7. Attach headers, allow the request, warn near the threshold, or return `429`.
8. Record limit violations into abuse tracking.

## Notes

This is intentionally small enough to read and demo, while still showing the parts that make the project distinct: business-aware identity, plan-aware rules, cross-window abuse detection, smooth warnings, endpoint sensitivity, and live observability.
