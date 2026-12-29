import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const backendDir = fileURLToPath(new URL("../", import.meta.url));
const rootEnvPath = fileURLToPath(new URL("../../.env", import.meta.url));
process.env.NODE_ENV = "test";
dotenv.config({ path: rootEnvPath, quiet: true });

// Always use the dedicated test database, never the development database.
const testDbUser = process.env.TEST_DB_USER || "tester";
const testDbPassword = process.env.TEST_DB_PASSWORD || "change_me_test_password";
const testDbName = process.env.TEST_DB_NAME || "kwetu_solution_db_test";
const testDbPort = process.env.TEST_DB_PORT || 5511;

process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  `postgresql://${encodeURIComponent(testDbUser)}:${encodeURIComponent(testDbPassword)}@127.0.0.1:${testDbPort}/${testDbName}`;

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
    body: { displayName: "  Amina  ", email: email.toUpperCase(), password: "SecurePassword123" },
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
  assert.ok(!rows[0].password_hash.includes("SecurePassword123"));
});

test("register rejects duplicate email and invalid input with specific messages", async () => {
  const email = uniqueEmail();
  const first = await request("/api/auth/register", {
    method: "POST",
    body: { displayName: "Jean", email, password: "SecurePassword123" },
  });
  assert.equal(first.status, 201);

  const duplicate = await request("/api/auth/register", {
    method: "POST",
    body: { displayName: "Jean 2", email, password: "SecurePassword123" },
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
    body: { displayName: "Grace", email, password: "SecurePassword123" },
  });

  const ok = await request("/api/auth/login", {
    method: "POST",
    body: { email, password: "SecurePassword123" },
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
    body: { email, password: "SecurePassword123" },
  });
  assert.equal(suspended.status, 403);
  assert.equal(suspended.data.error.code, "account_suspended");
});

test("authenticated routes require a valid session and logout revokes it", async () => {
  const email = uniqueEmail();
  const registered = await request("/api/auth/register", {
    method: "POST",
    body: { displayName: "Paul", email, password: "SecurePassword123" },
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

test("registration requires a capital letter (A-Z), login still allows legacy lowercase passwords", async () => {
  const noCapitalEmail = uniqueEmail();
  const noCapital = await request("/api/auth/register", {
    method: "POST",
    body: { displayName: "Lower Case", email: noCapitalEmail, password: "alllowercase123" },
  });
  assert.equal(noCapital.status, 400);
  assert.equal(noCapital.data.error.code, "validation_error");
  assert.equal(noCapital.data.error.details.length, 1);
  assert.equal(noCapital.data.error.details[0].field, "password");
  assert.match(noCapital.data.error.details[0].message, /capital letter/i);

  const tooLong = await request("/api/auth/register", {
    method: "POST",
    body: { displayName: "Long Pass", email: uniqueEmail(), password: `A${"a".repeat(128)}` },
  });
  assert.equal(tooLong.status, 400);

  const okEmail = uniqueEmail();
  const ok = await request("/api/auth/register", {
    method: "POST",
    body: { displayName: "Capital User", email: okEmail, password: "GomaHouse2026" },
  });
  assert.equal(ok.status, 201);

  // Simulate an account created before the capital-letter rule existed.
  const { hashPassword } = await import("../src/utils/password.js");
  const legacyEmail = uniqueEmail();
  const legacyHash = await hashPassword("legacylowerpass99");
  const { rows: statusRows } = await pool.query(
    "SELECT id FROM account_statuses WHERE code = 'active'",
  );
  await pool.query(
    `INSERT INTO users (display_name, email, password_hash, account_status_id)
     VALUES ('Legacy User', $1, $2, $3)`,
    [legacyEmail, legacyHash, statusRows[0].id],
  );
  const legacyLogin = await request("/api/auth/login", {
    method: "POST",
    body: { email: legacyEmail, password: "legacylowerpass99" },
  });
  assert.equal(legacyLogin.status, 200);
  assert.equal(legacyLogin.data.user.email, legacyEmail);
});

test("responses include security headers and never reflect untrusted CORS origins", async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.headers.get("x-content-type-options"), "nosniff");
  assert.equal(health.headers.get("x-frame-options"), "DENY");
  assert.ok(health.headers.get("content-security-policy"));
  assert.equal(health.headers.get("x-powered-by"), null);
  assert.ok(health.headers.get("x-request-id"));

  const allowed = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "http://localhost:6080" },
  });
  assert.equal(allowed.headers.get("access-control-allow-origin"), "http://localhost:6080");

  const disallowed = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "https://evil-phishing.example" },
  });
  assert.equal(disallowed.headers.get("access-control-allow-origin"), null);
});

test("malformed JSON returns 400 invalid_json rather than 500, and unknown routes return 404", async () => {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{not valid json",
  });
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error.code, "invalid_json");
  assert.equal(JSON.stringify(body).includes("at "), false);

  const missing = await request("/api/does-not-exist");
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error.code, "not_found");
});
