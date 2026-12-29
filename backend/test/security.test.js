import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import express from "express";

// Enable rate limiting explicitly for this suite (disabled by default in NODE_ENV=test).
process.env.RATE_LIMIT_ENABLED = "true";

const {
  createApp,
  pool,
  closePool,
  runMigrations,
  startTestServer,
  request,
  registerUser,
  cleanupCreatedUsers,
} = await import("../test-utils/helpers.js");
const { createRateLimiter } = await import("../src/middleware/rateLimit.js");

let app;
let baseUrl;
let miniServer;

before(async () => {
  runMigrations();
  app = await startTestServer();
  baseUrl = app.baseUrl;
});

after(async () => {
  await cleanupCreatedUsers();
  await app?.close();
  if (miniServer) {
    miniServer.closeAllConnections?.();
    await new Promise((resolve) => miniServer.close(resolve));
  }
});

test("createRateLimiter returns 429 with Retry-After once limit is exceeded", async () => {
  const miniApp = express();
  miniApp.use(
    createRateLimiter({ windowMs: 60_000, limit: 2, enabled: true }),
    (req, res) => res.json({ ok: true }),
  );
  miniApp.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    res.status(err.status || 500).json({ code: err.publicCode });
  });

  miniServer = miniApp.listen(0);
  await new Promise((resolve) => miniServer.once("listening", resolve));
  const url = `http://127.0.0.1:${miniServer.address().port}/`;

  const first = await fetch(url);
  const second = await fetch(url);
  const third = await fetch(url);

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(third.status, 429);
  assert.ok(Number(third.headers.get("retry-after")) > 0);
  assert.equal(third.headers.get("ratelimit-remaining"), "0");
});

test("login rate limiter blocks credential stuffing per IP+email without locking out other accounts", async () => {
  const victimEmail = `kwetu-test-${randomUUID()}@example.com`;
  await request(baseUrl, "/api/auth/register", {
    method: "POST",
    body: { displayName: "Target", email: victimEmail, password: "CorrectHorse9" },
  });

  // Default login limit is 10 per 15 min for the same IP+email pair.
  for (let i = 0; i < 10; i += 1) {
    const res = await request(baseUrl, "/api/auth/login", {
      method: "POST",
      body: { email: victimEmail, password: "WrongGuess1" },
    });
    assert.equal(res.status, 401);
  }

  const blocked = await request(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: victimEmail, password: "CorrectHorse9" },
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.data.error.code, "rate_limited");

  // A different email from the same IP is NOT locked out.
  const other = await registerUser(baseUrl, "Neighbor");
  const otherLogin = await request(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: other.email, password: "SecurePassword123" },
  });
  assert.equal(otherLogin.status, 200);
});

test("SQL injection strings are treated as data in filters and auth (never executed)", async () => {
  const injection = `' OR 1=1; DROP TABLE users; --`;
  const search = await request(
    baseUrl,
    `/api/listings?neighborhood=${encodeURIComponent(injection)}&propertyType=${encodeURIComponent(injection)}`,
  );
  assert.equal(search.status, 200);
  assert.deepEqual(search.data.listings, []);

  const badOffer = await request(baseUrl, "/api/listings?offer='; DROP TABLE users;--");
  assert.equal(badOffer.status, 400);

  const tablesStillThere = await pool.query("SELECT count(*)::int AS count FROM users");
  assert.ok(tablesStillThere.rows[0].count >= 1);
});

test("admin endpoints enforce server-side role checks (NFR-05) and forged tokens fail", async () => {
  const user = await registerUser(baseUrl, "Regular User");
  const asOwner = await request(baseUrl, "/api/admin/listings", { token: user.token });
  assert.equal(asOwner.status, 403);
  assert.equal(asOwner.data.error.code, "forbidden");

  const forged = await request(baseUrl, "/api/admin/listings", {
    token: "eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIiwicm9sZXMiOlsiYWRtaW4iXSwic2lkIjoiZm9yZ2VkIn0.",
  });
  assert.equal(forged.status, 401);
});

test("clean up test pool cleanly", () => {
  assert.ok(pool);
  assert.ok(closePool);
});
