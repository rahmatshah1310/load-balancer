const http = require("http");
const { CONFIG, log } = require("../config");

class HealthService {
  constructor(state) {
    this.state = state;
    // Production defaults if not in CONFIG
    this.failThreshold = CONFIG.failThreshold || 3;
    this.successThreshold = CONFIG.successThreshold || 2;
  }

  checkHealth(server) {
    const target = new URL(CONFIG.healthPath, server.url);
    
    // Initialize counters if they don't exist
    server.consecutiveFails = server.consecutiveFails || 0;
    server.consecutiveSuccesses = server.consecutiveSuccesses || 0;

    const req = http.request({
      hostname: target.hostname,
      port: target.port,
      path: target.pathname,
      method: "GET",
      family: 4,
      timeout: 2000, // Reduced timeout for faster detection
    }, (res) => {
      // Rule: ONLY 200 OK is healthy
      const isSuccess = res.statusCode === 200;
      this.handleResult(server, isSuccess, `Status: ${res.statusCode}`);
      res.resume();
    });

    req.on("error", (err) => {
      this.handleResult(server, false, err.message);
    });

    req.on("timeout", () => {
      req.destroy();
    });
    
    req.end();
  }

  handleResult(server, isSuccess, reason) {
    const wasHealthy = server.healthy;

    if (isSuccess) {
      server.consecutiveFails = 0;
      server.consecutiveSuccesses++;

      // Only recover if we hit the threshold
      if (!wasHealthy && server.consecutiveSuccesses >= this.successThreshold) {
        server.healthy = true;
        log("info", `↑ Recovered: ${server.id} (Verified ${this.successThreshold}x)`);
      }
    } else {
      server.consecutiveSuccesses = 0;
      server.consecutiveFails++;

      // Only drop if we hit the failure threshold
      if (wasHealthy && server.consecutiveFails >= this.failThreshold) {
        server.healthy = false;
        log("warn", `↓ Down: ${server.id} (${reason} - Failed ${this.failThreshold}x)`);
      }
    }
    server.lastHealthCheck = new Date().toISOString();
  }

  start() {
    // Immediate first check
    this.state.servers.forEach((s) => this.checkHealth(s));
    
    // Periodic interval
    setInterval(() => {
      this.state.servers.forEach((s) => this.checkHealth(s));
    }, CONFIG.healthInterval);

    log("info", `Health checks active [Thresholds: ${this.failThreshold} fail / ${this.successThreshold} success]`);
  }
}

module.exports = HealthService;