// Backward-compatible re-exports. Auth logic lives in src/services/authService.js
// and crypto helpers in src/utils/password.js + src/utils/jwt.js.
import { randomUUID } from "node:crypto";
import { config } from "./config/env.js";
import { pool } from "./db/pool.js";
import { hashPassword, verifyPassword, verifyPasswordConstantTime } from "./utils/password.js";
import { signSessionToken } from "./utils/jwt.js";
import { insertSession } from "./repositories/sessionRepository.js";
import { revokeSession, resolveSession } from "./services/authService.js";

export { hashPassword, verifyPassword, verifyPasswordConstantTime, revokeSession, resolveSession };

export async function createSession(user) {
  const tokenId = randomUUID();
  const expiresAt = new Date(Date.now() + config.sessionTtlSeconds * 1000);
  await insertSession(pool, { userId: user.id, tokenId, expiresAt });
  return signSessionToken({ userId: user.id, tokenId, roles: user.roles });
}
