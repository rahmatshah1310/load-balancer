require("dotenv").config();

const CONFIG = {
  port: parseInt(process.env.LB_PORT) || 8000,
  algorithm: process.env.LB_ALGORITHM || "round-robin",
  cacheTTL: parseInt(process.env.LB_CACHE_TTL) || 60,
  cacheRoutes: (process.env.LB_CACHE_ROUTES || "/search,/collections,/api/products")
    .split(",")
    .map((r) => r.trim()),
  healthInterval: parseInt(process.env.LB_HEALTH_INTERVAL) || 5000,
  healthPath: process.env.LB_HEALTH_PATH || "/health",
  redis: {
    host: process.env.REDIS_HOST || "127.0.0.1",
    port: parseInt(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
  },
  initialServers: (process.env.SERVERS || "http://127.0.0.1:3000,http://127.0.0.1:4000")
    .split(",")
    .map((rawUrl, i) => {
      const input = rawUrl.trim();
      let normalized = input;
      try {
        const u = new URL(input);
        // Windows often resolves "localhost" to IPv6 (::1). Normalize to IPv4
        // because our default mock servers bind to 127.0.0.1.
        if (u.hostname === "localhost") u.hostname = "127.0.0.1";
        normalized = u.toString().replace(/\/$/, "");
      } catch {
        // Leave as-is; validation occurs elsewhere (proxy/health will mark unhealthy)
      }
      return {
        id: `server-${i + 1}`,
        label: (process.env.SERVER_LABELS || "").split(",")[i]?.trim() || `Server ${i + 1}`,
        url: normalized,
      };
    }),
};

const log = (level, msg) => {
  const icons = { info: "✓", warn: "⚠", error: "✗", cache: "◈", route: "→" };
  console.log(`[${new Date().toISOString()}] ${icons[level] || "·"}  ${msg}`);
};

const formatUptime = (ms) => {
  const s = Math.floor(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
};

module.exports = { CONFIG, log, formatUptime };