import cors from "cors";
import { config } from "../config/env.js";
import { logger } from "../utils/logger.js";

// In development only, allow any localhost / private-LAN origin so a phone on the
// same Wi-Fi (e.g. http://192.168.1.50:6080 or http://172.20.10.7:6080) works
// without editing .env. In production ONLY exact CORS_ORIGIN entries are allowed.
const DEV_LAN_ORIGIN =
  /^http:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d{1,5})?$/;

export function isOriginAllowed(origin) {
  if (!origin) return true; // Non-browser clients / same-origin navigations have no Origin header.
  const normalized = origin.replace(/\/+$/, "");
  if (config.corsOrigins.includes(normalized)) return true;
  if (!config.isProduction && DEV_LAN_ORIGIN.test(normalized)) return true;
  return false;
}

export const corsMiddleware = cors({
  origin(origin, callback) {
    if (isOriginAllowed(origin)) return callback(null, true);
    logger.warn("Blocked disallowed CORS origin", { origin });
    // Never reflect arbitrary origins: omit CORS headers so browsers block reading.
    callback(null, false);
  },
  credentials: false, // Bearer tokens in Authorization header, never ambient cookies (CSRF-safe).
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  exposedHeaders: ["X-Request-Id", "RateLimit-Limit", "RateLimit-Remaining", "RateLimit-Reset"],
  maxAge: 600,
});
