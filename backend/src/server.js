import { createApp } from "./app.js";
import { config } from "./config.js";
import { closePool } from "./db.js";

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`Kwetu backend listening on port ${config.port}`);
});

async function shutdown() {
  server.closeAllConnections?.();
  server.close(async (error) => {
    if (error) {
      console.error("Error closing HTTP server:", error);
    }

    await closePool();
    process.exit(error ? 1 : 0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
