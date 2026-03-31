const http = require("http");
require("dotenv").config();

/**
 * createServer
 * id            → server name shown in responses
 * port          → port to listen on
 * opts:
 * latency     → base response time in ms
 * latencyJitter → random ms added (makes it realistic)
 * errorRate   → 0.0–1.0 chance of returning a 500 error
 */
function createServer(id, port, opts = {}) {
  const stats = { requests: 0, errors: 0 };

  const server = http.createServer((req, res) => {
    stats.requests++;

    // Randomly simulate a server error (e.g., 0.05 = 5%)
    if (Math.random() < (opts.errorRate || 0.05)) {
      stats.errors++;
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Simulated server error", server: id }));
      return;
    }

    // Calculate response delay (latency + jitter)
    const jitter = Math.floor(Math.random() * (opts.latencyJitter || 0));
    const latency = opts.latency ? opts.latency + jitter : Math.floor(Math.random() * 80) + 10;

    setTimeout(() => {
      res.setHeader("Content-Type", "application/json");
      res.setHeader("X-Handled-By", id);

      // ── /health — Required for the LB Health Check ──
      if (req.url.replace(/\/$/, "") === "/health") { 
        res.writeHead(200);
        return res.end(JSON.stringify({ status: "ok" }));
    }

      // ── API Routes (Search, Collections, Products) ──
      const isSearch = req.url.startsWith("/search");
      const isCollections = req.url.startsWith("/collections");
      const isProducts = req.url.startsWith("/api/products");

      if (isSearch || isCollections || isProducts) {
        res.writeHead(200);
        return res.end(JSON.stringify({
          server: id,
          route: req.url,
          latencyMs: latency,
          timestamp: new Date().toISOString(),
          data: "This is a mock response from the backend"
        }));
      }

      // ── Default Response ──
      res.writeHead(200);
      res.end(JSON.stringify({
        server: id,
        method: req.method,
        url: req.url,
        stats
      }));
    }, latency);
  });

  const startListening = (p) => {
    // Bind to all interfaces (dual-stack where supported) so both IPv4 and IPv6 "localhost" work.
    server.listen(p, () => {
      console.log(`[${id}] Running on port: ${p} | Latency: ~${opts.latency || "var"}ms`);
    });
  };

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      const next = port + 1;
      console.log(`[${id}] Port ${port} busy — trying ${next}`);
      port = next;
      startListening(port);
      return;
    }
    throw err;
  });

  startListening(port);

  return server;
}

// Start the Mock Backends (Node-style on 3000, Flask-style on 4000)
const port1 = parseInt(process.env.MOCK_PORT_1 || "3000", 10);
const port2 = parseInt(process.env.MOCK_PORT_2 || "4000", 10);
createServer("server-1", port1, { latency: 20, latencyJitter: 30, errorRate: 0.03 });
createServer("server-2", port2, { latency: 45, latencyJitter: 60, errorRate: 0.05 });

console.log("\n✓ Mock servers ready for SearchAgora Load Balancer testing.");