class WhitelistManager {
  constructor(config) {
    // Load whitelist from config
    this.ips = new Set(config.whitelist.ips)
    this.userIds = new Set(config.whitelist.userIds)
    this.apiKeys = new Set(config.whitelist.apiKeys)
  }

  // Check if IP is whitelisted
  isIPWhitelisted(ip) {
    return this.ips.has(ip)
  }

  // Check if user ID is whitelisted
  isUserWhitelisted(userId) {
    if (!userId) return false
    return this.userIds.has(userId)
  }

  // Check if API key is whitelisted
  isAPIKeyWhitelisted(apiKey) {
    if (!apiKey) return false
    return this.apiKeys.has(apiKey)
  }

  // Check if entire identity is whitelisted
  isWhitelisted(identity) {
    return (
      this.isIPWhitelisted(identity.ip) ||
      this.isUserWhitelisted(identity.userId) ||
      this.isAPIKeyWhitelisted(identity.apiKey)
    )
  }

  // Add IP to whitelist at runtime
  addIP(ip) {
    this.ips.add(ip)
    return true
  }

  // Add user ID to whitelist at runtime
  addUserID(userId) {
    this.userIds.add(userId)
    return true
  }

  // Add API key to whitelist at runtime
  addAPIKey(apiKey) {
    this.apiKeys.add(apiKey)
    return true
  }

  // Remove IP from whitelist
  removeIP(ip) {
    return this.ips.delete(ip)
  }

  // Remove user ID from whitelist
  removeUserID(userId) {
    return this.userIds.delete(userId)
  }

  // Remove API key from whitelist
  removeAPIKey(apiKey) {
    return this.apiKeys.delete(apiKey)
  }

  // Get all whitelisted entries
  getWhitelist() {
    return {
      ips: Array.from(this.ips),
      userIds: Array.from(this.userIds),
      apiKeys: Array.from(this.apiKeys)
    }
  }
}

module.exports = WhitelistManager