import express from "express";
import { config } from "./config/env.js";
import { checkDatabaseConnection } from "./db/pool.js";
import { asyncHandler } from "./errors.js";
import { securityHeaders } from "./middleware/securityHeaders.js";
import { corsMiddleware } from "./middleware/cors.js";
import { requestContext } from "./middleware/requestContext.js";
import { apiRateLimiter } from "./middleware/rateLimit.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { authRouter } from "./routes/auth.js";
import { listingsRouter } from "./routes/listings.js";
import { messagesRouter } from "./routes/messages.js";
import { adminRouter } from "./routes/admin.js";

export function createApp() {
  const app = express();

  // Disable framework fingerprint header; only trust proxy headers when configured.
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxyHops);

  app.use(requestContext);
  app.use(securityHeaders);
  app.use(corsMiddleware);
  app.use(express.json({ limit: config.jsonBodyLimit }));

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", service: "kwetu-backend" });
  });

  app.get(
    "/api/health/db",
    asyncHandler(async (req, res) => {
      try {
        await checkDatabaseConnection();
        res.json({ status: "ok", database: "connected" });
      } catch {
        res.status(503).json({ status: "error", database: "unavailable" });
      }
    }),
  );

  // General API rate ceiling (authentication endpoints add stricter per-account limits).
  app.use("/api", apiRateLimiter);

  app.use("/api/auth", authRouter);
  app.use("/api", listingsRouter);
  app.use("/api", messagesRouter);
  app.use("/api", adminRouter);

  // Uploaded listing photos: random UUID filenames, dotfiles denied, no directory listing.
  app.use(
    "/uploads",
    express.static(config.uploadsDir, {
      dotfiles: "deny",
      index: false,
      fallthrough: true,
      setHeaders(res) {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; sandbox");
        res.setHeader("Cross-Origin-Resource-Policy", "same-site");
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      },
    }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
