import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import jwt from "jsonwebtoken";
import { config } from "./config.js";
import { pool } from "./db.js";

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;
const DUMMY_HASH = `scrypt$${"0".repeat(32)}$${"0".repeat(KEY_LENGTH * 2)}`;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, salt, KEY_LENGTH);
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(password, storedHash) {
  const [algorithm, salt, hex] = String(storedHash || "").split("$");

  if (algorithm !== "scrypt" || !salt || !hex) {
    return false;
  }

  const expected = Buffer.from(hex, "hex");
  const actual = await scryptAsync(password, salt, expected.length || KEY_LENGTH);

  return expected.length > 0 && expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function verifyPasswordConstantTime(password, storedHash) {
  return verifyPassword(password, storedHash || DUMMY_HASH);
}

export async function createSession(user) {
  const tokenId = randomUUID();
  const expiresAt = new Date(Date.now() + config.sessionTtlSeconds * 1000);

  await pool.query(
    "INSERT INTO user_sessions (user_id, token_id, expires_at) VALUES ($1, $2, $3)",
    [user.id, tokenId, expiresAt],
  );

  return jwt.sign(
    { sub: String(user.id), sid: tokenId, roles: user.roles },
    config.jwtSecret,
    { algorithm: "HS256", expiresIn: config.sessionTtlSeconds },
  );
}

export async function resolveSession(token) {
  let payload;

  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
  } catch {
    return null;
  }

  if (!payload.sid || !payload.sub) {
    return null;
  }

  const { rows } = await pool.query(
    `SELECT u.id, u.display_name, u.email, st.code AS account_status,
            COALESCE(array_agg(r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles
       FROM user_sessions sess
       JOIN users u ON u.id = sess.user_id
       LEFT JOIN account_statuses st ON st.id = u.account_status_id
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
      WHERE sess.token_id = $1
        AND sess.revoked_at IS NULL
        AND sess.expires_at > now()
      GROUP BY u.id, st.code`,
    [payload.sid],
  );

  const row = rows[0];

  if (!row || String(row.id) !== String(payload.sub)) {
    return null;
  }

  return {
    id: Number(row.id),
    displayName: row.display_name,
    email: row.email,
    accountStatus: row.account_status,
    roles: row.roles,
  };
}

export async function revokeSession(token) {
  let payload;

  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
  } catch {
    return;
  }

  if (payload.sid) {
    await pool.query(
      "UPDATE user_sessions SET revoked_at = now() WHERE token_id = $1 AND revoked_at IS NULL",
      [payload.sid],
    );
  }
}
