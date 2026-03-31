const httpProxy = require("http-proxy");
const { CONFIG, log } = require("../config");

class ProxyService {
  constructor(state) {
    this.state = state;
    this.proxy = httpProxy.createProxyServer({ changeOrigin: true });

    this.proxy.on("error", (err, req, res) => {
      const server = req._target;
      if (server) {
        server.totalErrors++;
        server.activeConns = Math.max(0, server.activeConns - 1);
        this.state.totalErrors++;
      }
      log("error", `Proxy error → ${server?.id}: ${err.message}`);
      if (!res.headersSent) {
        res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Bad Gateway", server: server?.id }));
      }
    });
  }

  pickServer() {
    const healthy = this.state.servers.filter((s) => s.healthy);
    if (healthy.length === 0) return null;

    if (CONFIG.algorithm === "least-connections") {
      return healthy.reduce((a, b) => (a.activeConns <= b.activeConns ? a : b));
    }

    const server = healthy[this.state.rrIndex % healthy.length];
    this.state.rrIndex = (this.state.rrIndex + 1) % healthy.length;
    return server;
  }

  recordResponseTime(server, ms) {
    server.responseTimes.push(ms);
    if (server.responseTimes.length > 50) server.responseTimes.shift();
    server.avgResponseMs = Math.round(
      server.responseTimes.reduce((a, b) => a + b, 0) / server.responseTimes.length
    );
  }

  web(req, res, target) {
    this.proxy.web(req, res, { target });
  }
}

module.exports = ProxyService;