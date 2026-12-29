import jwt from "jsonwebtoken";
import { config } from "../config/env.js";

// Only HMAC SHA-256 is accepted (never alg: none or RS256/HS256 confusion).
export function signSessionToken({ userId, tokenId, roles }, { expiresInSeconds = config.sessionTtlSeconds } = {}) {
  return jwt.sign(
    { sub: String(userId), sid: tokenId, roles },
    config.jwtSecret,
    {
      algorithm: "HS256",
      expiresIn: expiresInSeconds,
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
    },
  );
}

export function verifySessionToken(token) {
  if (typeof token !== "string" || !token) return null;

  try {
    const payload = jwt.verify(token, config.jwtSecret, {
      algorithms: ["HS256"],
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
    });
    if (typeof payload !== "object" || !payload.sid || !payload.sub) return null;
    return payload;
  } catch {
    return null;
  }
}
