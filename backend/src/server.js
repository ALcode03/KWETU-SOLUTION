import express from "express";
import cors from "cors";
import { config } from "./config.js";
import { checkDatabaseConnection, closePool } from "./db.js";

const app = express();

app.use(cors());
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "kwetu-backend" });
});

app.get("/api/health/db", async (req, res) => {
  try {
    await checkDatabaseConnection();
    res.json({ status: "ok", database: "connected" });
  } catch (error) {
    console.error("Database health check failed:", error.message);
    res.status(503).json({ status: "error", database: "unavailable" });
  }
});

const server = app.listen(config.port, () => {
  console.log(`Kwetu backend listening on port ${config.port}`);
});

async function shutdown() {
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