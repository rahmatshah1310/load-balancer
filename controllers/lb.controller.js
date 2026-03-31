const { log, formatUptime } = require("../config");

class LBController {
  constructor(state, cacheService, healthService) {
    this.state = state;
    this.cacheService = cacheService;
    this.healthService = healthService;
  }

  serveStats(res) {
    const payload = {
      uptime: formatUptime(Date.now() - this.state.startTime),
      redisConnected: this.cacheService.redisUp,
      totalRequests: this.state.totalRequests,
      totalCacheHits: this.state.totalCacheHits,
      servers: this.state.servers.map((s) => ({
        id: s.id, healthy: s.healthy, activeConns: s.activeConns, avgResponseMs: s.avgResponseMs
      })),
    };
    res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
    res.end(JSON.stringify(payload));
  }

  async flushCache(res) {
    const count = await this.cacheService.flush();
    log("info", `Cache flushed — ${count} keys removed`);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ flushed: count }));
  }

  async manageServers(req, res) {
    let body = "";
    for await (const chunk of req) body += chunk;
    let data = JSON.parse(body || "{}");

    if (req.url === "/_lb/servers/add" && data.url) {
      const newServer = {
        id: `server-${this.state.servers.length + 1}`,
        label: data.label || `Server ${this.state.servers.length + 1}`,
        url: data.url.trim(),
        healthy: true, activeConns: 0, totalRequests: 0, totalErrors: 0,
        totalCacheHits: 0, avgResponseMs: 0, responseTimes: [], lastHealthCheck: null,
      };
      this.state.servers.push(newServer);
      this.healthService.checkHealth(newServer);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ added: newServer.id }));
    } else {
      res.writeHead(400).end();
    }
  }
}

module.exports = LBController;