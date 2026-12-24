import express from "express";
import cors from "cors";
import { config } from "./config.js";
import { checkDatabaseConnection } from "./db.js";
import { asyncHandler, errorHandler, HttpError } from "./errors.js";
import { authRouter } from "./routes/auth.js";
import { listingsRouter } from "./routes/listings.js";
import { messagesRouter } from "./routes/messages.js";
import { adminRouter } from "./routes/admin.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", config.trustProxyHops);
  app.use(cors({ origin: config.corsOrigin || true }));
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", service: "kwetu-backend" });
  });

  app.get(
    "/api/health/db",
    asyncHandler(async (req, res) => {
      try {
        await checkDatabaseConnection();
        res.json({ status: "ok", database: "connected" });
      } catch (error) {
        console.error("Database health check failed:", error.message);
        res.status(503).json({ status: "error", database: "unavailable" });
      }
    }),
  );

  app.use("/api/auth", authRouter);
  app.use("/api", listingsRouter);
  app.use("/api", messagesRouter);
  app.use("/api", adminRouter);

  // Uploaded listing photos (filenames are random UUIDs; never serve dotfiles).
  app.use(
    "/uploads",
    express.static(config.uploadsDir, {
      dotfiles: "deny",
      index: false,
      setHeaders(res) {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      },
    }),
  );

  app.use((req, res, next) => {
    next(new HttpError(404, "not_found", "Endpoint not found."));
  });

  app.use(errorHandler);

  return app;
}
