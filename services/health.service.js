const http = require("http");
const { CONFIG, log } = require("../config");

class HealthService {
  constructor(state) {
    this.state = state;
  }

  checkHealth(server) {
    const target = new URL(CONFIG.healthPath, server.url);
    const req = http.request({
      hostname: target.hostname,
      port: target.port,
      path: target.pathname,
      method: "GET",
      // Avoid Windows/Node preferring IPv6 for "localhost" (can cause false negatives)
      family: 4,
      timeout: 3000,
    }, (res) => {
      const wasHealthy = server.healthy;
      server.healthy = res.statusCode < 500;
      server.lastHealthCheck = new Date().toISOString();
      if (!wasHealthy && server.healthy) log("info", `↑ Recovered:   ${server.id}`);
      if (wasHealthy && !server.healthy) log("warn", `↓ Down:        ${server.id}`);
      res.resume();
    });

    req.on("error", () => {
      if (server.healthy) log("warn", `↓ Unreachable: ${server.id}`);
      server.healthy = false;
      server.lastHealthCheck = new Date().toISOString();
    });
    req.on("timeout", () => req.destroy());
    req.end();
  }

  start() {
    this.state.servers.forEach((s) => this.checkHealth(s));
    setInterval(() => this.state.servers.forEach((s) => this.checkHealth(s)), CONFIG.healthInterval);
    log("info", `Health checks active on "${CONFIG.healthPath}"`);
  }
}

module.exports = HealthService;