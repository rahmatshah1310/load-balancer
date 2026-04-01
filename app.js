const http = require("http");
const { CONFIG, log } = require("./config");
const CacheService = require("./services/cache.service");
const ProxyService = require("./services/proxy.service");
const HealthService = require("./services/health.service");
const LBController = require("./controllers/lb.controller");
const RateLimitService = require("./services/ratelimit.service");
let port = CONFIG.port;

// Initial State
const state = {
  servers: CONFIG.initialServers.map((s) => ({
    ...s,
    healthy: true,
    activeConns: 0,
    totalRequests: 0,
    totalErrors: 0,
    totalCacheHits: 0,
    avgResponseMs: 0,
    responseTimes: [],
    lastHealthCheck: null,
  })),
  rrIndex: 0,
  totalRequests: 0,
  totalCacheHits: 0,
  totalErrors: 0,
  startTime: Date.now(),
};

// Services
const cache = new CacheService(CONFIG);
const proxy = new ProxyService(state);
const health = new HealthService(state);
const controller = new LBController(state, cache, health);
const rate=new RateLimitService(cache);

async function handleRequest(req, res) {
  const throttled = await rate.isRateLimited(req);
  if (throttled) {
    res.writeHead(429, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "Too Many Requests" }));
  }
  // Admin Routes
  if (req.url === "/_lb/stats") return controller.serveStats(res);
  if (req.url === "/_lb/flush" && req.method === "POST")
    return controller.flushCache(res);
  if (req.url.startsWith("/_lb/servers") && req.method === "POST")
    return controller.manageServers(req, res);

  state.totalRequests++;
  const start = Date.now();
  const server = proxy.pickServer();

  if (!server) {
    res.writeHead(503).end(JSON.stringify({ error: "No healthy servers" }));
    return;
  }

  // Caching Logic
  if (cache.shouldCache(req)) {
    const key = cache.buildCacheKey(req);
    const cached = await cache.get(key);
    if (cached) {
      state.totalCacheHits++;
      server.totalCacheHits++;
      res.writeHead(200, { "X-Cache": "HIT", "X-Served-By": server.id });
      return res.end(cached);
    }

    // Cache Miss Interception
   // Cache Miss Interception
   server.activeConns++;
    
   const _write = res.write.bind(res); // 1. Store original write
   const _end = res.end.bind(res);     // 2. Store original end
   
   let responseBody = "";

   res.write = (chunk) => {
     responseBody += chunk;
     return _write(chunk); // 3. Call ORIGINAL write, not res.write
   };

   res.end = async (chunk) => {
     if (chunk) responseBody += chunk;
     proxy.recordResponseTime(server, Date.now() - start);
     server.activeConns = Math.max(0, server.activeConns - 1);
     
     // 4. Save to cache ONLY if successful and body exists
     if (res.statusCode === 200 && responseBody) {
       await cache.set(key, responseBody, CONFIG.cacheTTL);
     }
     _end(chunk);
   };
  } else {
    server.activeConns++;
    const _end = res.end.bind(res);
    res.end = (...args) => {
      proxy.recordResponseTime(server, Date.now() - start);
      server.activeConns = Math.max(0, server.activeConns - 1);
      _end(...args);
    };
  }

  req._target = server;
  proxy.web(req, res, server.url);
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => log("error", err.message));
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.log(`[warn] Port ${port} busy — trying ${port + 1}`);
    server.listen(++port); // Increment and try again
  } else {
    log("error", err.message);
    process.exit(1);
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`\nSearchAgora LB Running on port ${port}\n`);
  health.start();
});
