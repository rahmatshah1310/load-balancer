const { log } = require("../config");

class RateLimitService {
  constructor(cacheService) {
    this.redis = cacheService.redis; // Reuse the existing Redis connection
    this.limit = 100; // Max requests
    this.window = 60; // Per 60 seconds
  }

  async isRateLimited(req) {
    const ip = req.headers["x-forwarded-for"] || req.socket.remoteAddress;
    const key = `rl:${ip}`;

    try {
      const current = await this.redis.incr(key);
      if (current === 1) await this.redis.expire(key, this.window);

      if (current > this.limit) {
        log("warn", `Rate limit exceeded for IP: ${ip}`);
        return true;
      }
      return false;
    } catch (e) {
      // If Redis fails, fail-safe: let traffic through
      return false;
    }
  }
}

module.exports = RateLimitService;