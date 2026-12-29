import { config } from "../config/env.js";

// Defense-in-depth HTTP response headers (helmet-equivalent defaults without extra dependencies).
export function securityHeaders(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");

  // JSON API responses never render HTML; restrict uploaded image documents to images only.
  if (req.path.startsWith("/uploads/")) {
    res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; sandbox");
  } else {
    res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  }

  // NFR-04: only advertise HSTS over actual TLS connections (never on http://localhost).
  if (config.isProduction && req.secure) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  next();
}
