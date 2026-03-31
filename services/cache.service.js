const Redis = require("ioredis");
const crypto = require("crypto");
const { log } = require("../config");

class CacheService {
  constructor(config) {
    this.config = config;
    this.memCache = new Map();
    this.redisUp = false;
    this.redis = new Redis({
      ...config.redis,
      lazyConnect: true,
      enableOfflineQueue: false,
    });

    this.init();
  }

  async init() {
    try {
      await this.redis.connect();
      this.redisUp = true;
      log("info", "Redis connected");
    } catch (e) {
      log("warn", "Redis unavailable — using in-memory cache");
    }
    this.redis.on("connect", () => { this.redisUp = true; });
    this.redis.on("error", () => { this.redisUp = false; });
  }

  buildCacheKey(req) {
    const raw = `${req.method}:${req.url}:${req.headers["x-api-key"] || ""}`;
    return "lb:" + crypto.createHash("sha256").update(raw).digest("hex").slice(0, 20);
  }

  shouldCache(req) {
    if (req.method !== "GET") return false;
    return this.config.cacheRoutes.some((route) => req.url.startsWith(route));
  }

  async get(key) {
    if (this.redisUp) {
      try { return await this.redis.get(key); } catch (_) {}
    }
    const item = this.memCache.get(key);
    if (!item) return null;
    if (Date.now() > item.exp) {
      this.memCache.delete(key);
      return null;
    }
    return item.val;
  }

  async set(key, value, ttlSeconds) {
    if (this.redisUp) {
      try { await this.redis.set(key, value, "EX", ttlSeconds); return; } catch (_) {}
    }
    this.memCache.set(key, { val: value, exp: Date.now() + ttlSeconds * 1000 });
  }

  async flush() {
    let count = 0;
    if (this.redisUp) {
      try {
        const keys = await this.redis.keys("lb:*");
        if (keys.length) { await this.redis.del(...keys); count = keys.length; }
      } catch (_) {}
    }
    count += this.memCache.size;
    this.memCache.clear();
    return count;
  }
}

module.exports = CacheService;