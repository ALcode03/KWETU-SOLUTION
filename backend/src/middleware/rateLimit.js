import { config } from "../config/env.js";
import { HttpError } from "../errors.js";

const MAX_TRACKED_KEYS = 50_000;

// Fixed-window in-memory rate limiter. For multi-instance production deployments,
// replace the Map store with a shared Redis-backed limiter (same interface).
export function createRateLimiter({
  windowMs,
  limit,
  keyGenerator = (req) => `ip:${req.ip || req.socket?.remoteAddress || "unknown"}`,
  enabled = config.rateLimit.enabled,
  message = "Too many requests. Please try again later.",
} = {}) {
  const hits = new Map();

  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, Math.min(windowMs || 60_000, 60_000));
  timer.unref();

  return (req, res, next) => {
    if (!enabled) return next();

    const now = Date.now();
    const key = keyGenerator(req);

    if (hits.size > MAX_TRACKED_KEYS) {
      for (const [k, entry] of hits) {
        if (entry.resetAt <= now) hits.delete(k);
      }
      if (hits.size > MAX_TRACKED_KEYS) hits.clear();
    }

    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    const remaining = Math.max(0, limit - entry.count);
    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader("RateLimit-Limit", String(limit));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > limit) {
      res.setHeader("Retry-After", String(resetSeconds));
      return next(new HttpError(429, "rate_limited", message));
    }

    next();
  };
}

// General API ceiling per IP per minute.
export const apiRateLimiter = createRateLimiter({
  windowMs: config.rateLimit.apiWindowMs,
  limit: config.rateLimit.apiMax,
  message: "Too many requests. Please slow down and try again shortly.",
});

// Registration abuse limit per IP.
export const registerRateLimiter = createRateLimiter({
  windowMs: config.rateLimit.authWindowMs,
  limit: config.rateLimit.registerMax,
  keyGenerator: (req) => `register:${req.ip || "unknown"}`,
  message: "Too many registration attempts. Please try again later.",
});

// Credential-stuffing protection per IP + target email, so one user mistyping a
// password never locks out everyone else behind the same Wi-Fi / Nginx IP.
export const loginRateLimiter = createRateLimiter({
  windowMs: config.rateLimit.authWindowMs,
  limit: config.rateLimit.loginMax,
  keyGenerator: (req) => {
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase().slice(0, 255)
        : "";
    return `login:${req.ip || "unknown"}:${email}`;
  },
  message: "Too many login attempts for this account. Please wait a few minutes and try again.",
});
