import { createApp } from "./app.js";
import { config } from "./config/env.js";
import { closePool } from "./db/pool.js";
import { logger } from "./utils/logger.js";

const app = createApp();

const server = app.listen(config.port, "0.0.0.0", () => {
  logger.info("Kwetu backend listening", { port: config.port, env: config.env });
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("Shutting down backend", { signal });

  // Stop accepting new connections; finish in-flight requests with a bounded grace period.
  const forceTimer = setTimeout(() => {
    logger.warn("Forced shutdown after grace period");
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  server.closeIdleConnections?.();

  server.close(async (error) => {
    try {
      await closePool();
    } catch (poolError) {
      logger.error("Error closing database pool", { error: poolError });
    }
    if (error) logger.error("Error closing HTTP server", { error });
    clearTimeout(forceTimer);
    process.exit(error ? 1 : 0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
