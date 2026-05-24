class Pipeline {
  constructor(redis) {
    this.redis = redis
    this.commands = []
  }

  zremrangebyscore(...args) {
    this.commands.push(['zremrangebyscore', args])
    return this
  }

  zadd(...args) {
    this.commands.push(['zadd', args])
    return this
  }

  zcard(...args) {
    this.commands.push(['zcard', args])
    return this
  }

  expire(...args) {
    this.commands.push(['expire', args])
    return this
  }

  incr(...args) {
    this.commands.push(['incr', args])
    return this
  }

  async exec() {
    const results = []
    for (const [command, args] of this.commands) {
      results.push([null, await this.redis[command](...args)])
    }
    return results
  }
}

class FakeRedis {
  constructor() {
    this.sortedSets = new Map()
    this.values = new Map()
  }

  pipeline() {
    return new Pipeline(this)
  }

  async zadd(key, score, member) {
    if (!this.sortedSets.has(key)) this.sortedSets.set(key, new Map())
    this.sortedSets.get(key).set(member, Number(score))
    return 1
  }

  async zremrangebyscore(key, min, max) {
    const set = this.sortedSets.get(key)
    if (!set) return 0
    const minScore = min === '-inf' ? -Infinity : Number(min)
    const maxScore = max === '+inf' ? Infinity : Number(max)
    let removed = 0

    for (const [member, score] of set.entries()) {
      if (score >= minScore && score <= maxScore) {
        set.delete(member)
        removed += 1
      }
    }

    return removed
  }

  async zcard(key) {
    return this.sortedSets.get(key)?.size || 0
  }

  async zrange(key, start, stop, withScores) {
    const entries = Array.from(this.sortedSets.get(key)?.entries() || [])
      .sort((a, b) => a[1] - b[1])
      .slice(start, stop + 1)

    if (withScores === 'WITHSCORES') {
      return entries.flatMap(([member, score]) => [member, String(score)])
    }

    return entries.map(([member]) => member)
  }

  async expire() {
    return 1
  }

  async incr(key) {
    const next = (Number(this.values.get(key)) || 0) + 1
    this.values.set(key, String(next))
    return next
  }

  async get(key) {
    return this.values.get(key) || null
  }

  async set(key, value) {
    this.values.set(key, String(value))
    return 'OK'
  }

  async del(key) {
    const existed = this.sortedSets.delete(key) || this.values.delete(key)
    return existed ? 1 : 0
  }

  async keys(pattern) {
    const prefix = pattern.replace('*', '')
    return [
      ...Array.from(this.sortedSets.keys()),
      ...Array.from(this.values.keys())
    ].filter(key => key.startsWith(prefix))
  }

  async quit() {
    return 'OK'
  }
}

module.exports = FakeRedis
