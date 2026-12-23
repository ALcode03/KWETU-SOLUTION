import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const backendDir = fileURLToPath(new URL("../", import.meta.url));
const rootEnvPath = fileURLToPath(new URL("../../.env", import.meta.url));
dotenv.config({ path: rootEnvPath });

// Use the dedicated test database by default, never the development database.
const testDbUrl =
  process.env.TEST_DATABASE_URL ||
  (process.env.TEST_DB_USER && process.env.TEST_DB_PASSWORD && process.env.TEST_DB_NAME
    ? `postgresql://${encodeURIComponent(process.env.TEST_DB_USER)}:${encodeURIComponent(process.env.TEST_DB_PASSWORD)}@127.0.0.1:${process.env.TEST_DB_PORT || 5511}/${process.env.TEST_DB_NAME}`
    : null);

if (testDbUrl) {
  process.env.DATABASE_URL = testDbUrl;
}

const { createApp } = await import("../src/app.js");
const { pool, closePool } = await import("../src/db.js");

let server;
let baseUrl;
const createdEmails = [];

function uniqueEmail() {
  const email = `kwetu-test-${randomUUID()}@example.com`;
  createdEmails.push(email);
  return email;
}

async function request(path, { method = "GET", body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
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

before(async () => {
  const migrateBin = fileURLToPath(
    new URL("../node_modules/node-pg-migrate/bin/node-pg-migrate.js", import.meta.url),
  );
  execFileSync(process.execPath, [migrateBin, "up"], {
    cwd: backendDir,
    env: process.env,
    stdio: "pipe",
  });

  server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (createdEmails.length > 0) {
    await pool.query(
      "DELETE FROM user_roles WHERE user_id IN (SELECT id FROM users WHERE email = ANY($1::text[]))",
      [createdEmails],
    );
    await pool.query("DELETE FROM users WHERE email = ANY($1::text[])", [createdEmails]);
  }
  if (server) {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
  await closePool();
});

test("health endpoints respond", async () => {
  const health = await request("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.status, "ok");

  const dbHealth = await request("/api/health/db");
  assert.equal(dbHealth.status, 200);
  assert.equal(dbHealth.data.database, "connected");
});

test("register creates a user with seeker and owner roles and hashes the password", async () => {
  const email = uniqueEmail();
  const response = await request("/api/auth/register", {
    method: "POST",
    body: { displayName: "  Amina  ", email: email.toUpperCase(), password: "securePassword123" },
  });

  assert.equal(response.status, 201);
  assert.equal(response.data.user.displayName, "Amina");
  assert.equal(response.data.user.email, email);
  assert.ok(response.data.user.roles.includes("seeker"));
  assert.ok(response.data.user.roles.includes("owner"));
  assert.equal(typeof response.data.token, "string");

  const { rows } = await pool.query(
    "SELECT password_hash FROM users WHERE email = $1",
    [email],
  );
  assert.equal(rows.length, 1);
  assert.ok(rows[0].password_hash.startsWith("scrypt$"));
  assert.ok(!rows[0].password_hash.includes("securePassword123"));
});

test("register rejects duplicate email and invalid input with specific messages", async () => {
  const email = uniqueEmail();
  const first = await request("/api/auth/register", {
    method: "POST",
    body: { displayName: "Jean", email, password: "securePassword123" },
  });
  assert.equal(first.status, 201);

  const duplicate = await request("/api/auth/register", {
    method: "POST",
    body: { displayName: "Jean 2", email, password: "securePassword123" },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.data.error.code, "email_in_use");

  const invalid = await request("/api/auth/register", {
    method: "POST",
    body: { displayName: "", email: "not-an-email", password: "short" },
  });
  assert.equal(invalid.status, 400);
  const fields = invalid.data.error.details.map((d) => d.field);
  assert.deepEqual(fields, ["displayName", "email", "password"]);
});

test("login returns a session token and hides which credential was wrong", async () => {
  const email = uniqueEmail();
  await request("/api/auth/register", {
    method: "POST",
    body: { displayName: "Grace", email, password: "securePassword123" },
  });

  const ok = await request("/api/auth/login", {
    method: "POST",
    body: { email, password: "securePassword123" },
  });
  assert.equal(ok.status, 200);
  assert.equal(typeof ok.data.token, "string");
  assert.equal(ok.data.user.email, email);

  const wrongPassword = await request("/api/auth/login", {
    method: "POST",
    body: { email, password: "wrongPassword123" },
  });
  const unknownEmail = await request("/api/auth/login", {
    method: "POST",
    body: { email: "nobody@example.com", password: "wrongPassword123" },
  });

  assert.equal(wrongPassword.status, 401);
  assert.equal(unknownEmail.status, 401);
  assert.equal(wrongPassword.data.error.message, unknownEmail.data.error.message);
  assert.equal(wrongPassword.data.error.code, "invalid_credentials");

  // BR-14: suspended account cannot log in.
  const { rows } = await pool.query("SELECT id FROM account_statuses WHERE code = 'suspended'");
  await pool.query("UPDATE users SET account_status_id = $1 WHERE email = $2", [rows[0].id, email]);

  const suspended = await request("/api/auth/login", {
    method: "POST",
    body: { email, password: "securePassword123" },
  });
  assert.equal(suspended.status, 403);
  assert.equal(suspended.data.error.code, "account_suspended");
});

test("authenticated routes require a valid session and logout revokes it", async () => {
  const email = uniqueEmail();
  const registered = await request("/api/auth/register", {
    method: "POST",
    body: { displayName: "Paul", email, password: "securePassword123" },
  });
  const token = registered.data.token;

  const anonymous = await request("/api/auth/me");
  assert.equal(anonymous.status, 401);

  const me = await request("/api/auth/me", { token });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, email);

  const logout = await request("/api/auth/logout", { method: "POST", token });
  assert.equal(logout.status, 204);

  const afterLogout = await request("/api/auth/me", { token });
  assert.equal(afterLogout.status, 401);
});
