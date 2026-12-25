import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const backendDir = fileURLToPath(new URL("../", import.meta.url));
const rootEnvPath = fileURLToPath(new URL("../../.env", import.meta.url));
dotenv.config({ path: rootEnvPath });

const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  (process.env.TEST_DB_USER && process.env.TEST_DB_PASSWORD && process.env.TEST_DB_NAME
    ? `postgresql://${encodeURIComponent(process.env.TEST_DB_USER)}:${encodeURIComponent(process.env.TEST_DB_PASSWORD)}@127.0.0.1:${process.env.TEST_DB_PORT || 5511}/${process.env.TEST_DB_NAME}`
    : null);

if (testDbUrl) {
  process.env.DATABASE_URL = testDbUrl;
}

export const { createApp } = await import("../src/app.js");
export const { pool, closePool } = await import("../src/db.js");

export function runMigrations() {
  const migrateBin = fileURLToPath(
    new URL("../node_modules/node-pg-migrate/bin/node-pg-migrate.js", import.meta.url),
  );
  execFileSync(process.execPath, [migrateBin, "up"], {
    cwd: backendDir,
    env: process.env,
    stdio: "pipe",
  });
}

export async function startTestServer() {
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  return {
    baseUrl,
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
      await closePool();
    },
  };
}

export async function request(baseUrl, path, { method = "GET", body, token } = {}) {
  const headers = {};
  if (body !== undefined && !(body instanceof FormData)) {
    headers["content-type"] = "application/json";
  }
  if (token) headers.authorization = `Bearer ${token}`;

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  return { status: response.status, data };
}

export const createdUserIds = [];

export async function registerUser(baseUrl, displayName = "Test User") {
  const email = `kwetu-test-${randomUUID()}@example.com`;
  const response = await request(baseUrl, "/api/auth/register", {
    method: "POST",
    body: { displayName, email, password: "securePassword123" },
  });
  if (response.status !== 201) {
    throw new Error(`Failed to register test user: ${JSON.stringify(response.data)}`);
  }
  createdUserIds.push(response.data.user.id);
  return { ...response.data.user, token: response.data.token };
}

export async function promoteToAdmin(userId) {
  const { rows } = await pool.query("SELECT id FROM roles WHERE name = 'admin'");
  await pool.query(
    "INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [userId, rows[0].id],
  );
}

export async function cleanupCreatedUsers() {
  if (createdUserIds.length === 0) return;

  await pool.query(
    `DELETE FROM messages WHERE conversation_id IN (
       SELECT c.id FROM conversations c JOIN listings l ON l.id = c.listing_id
      WHERE l.owner_id = ANY($1::bigint[]) OR c.seeker_id = ANY($1::bigint[])
     )`,
    [createdUserIds],
  );
  await pool.query(
    `DELETE FROM conversations WHERE seeker_id = ANY($1::bigint[])
        OR listing_id IN (SELECT id FROM listings WHERE owner_id = ANY($1::bigint[]))`,
    [createdUserIds],
  );
  await pool.query(
    `DELETE FROM listing_photos WHERE listing_id IN (SELECT id FROM listings WHERE owner_id = ANY($1::bigint[]))`,
    [createdUserIds],
  );
  await pool.query(
    "DELETE FROM moderation_actions WHERE admin_id = ANY($1::bigint[]) OR target_user_id = ANY($1::bigint[])",
    [createdUserIds],
  );
  await pool.query("DELETE FROM listings WHERE owner_id = ANY($1::bigint[])", [createdUserIds]);
  await pool.query("DELETE FROM user_sessions WHERE user_id = ANY($1::bigint[])", [createdUserIds]);
  await pool.query("DELETE FROM user_roles WHERE user_id = ANY($1::bigint[])", [createdUserIds]);
  await pool.query("DELETE FROM users WHERE id = ANY($1::bigint[])", [createdUserIds]);
  createdUserIds.length = 0;
}

export const PNG_1X1 = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000001e221bc330000000049454e44ae426082",
  "hex",
);

export function photoForm(fields = {}, photos = [{ buffer: PNG_1X1, type: "image/png", name: "photo.png" }]) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null) form.append(key, String(value));
  }
  for (const photo of photos) {
    form.append("photos", new Blob([photo.buffer], { type: photo.type }), photo.name);
  }
  return form;
}
