// SQL injection prevention & environment hardening regression suite.
// Covers:
//  1. Runtime query guard (queryGuard.js): static text, no stacked statements, exact
//     placeholder/parameter arity, scalar-only params, applied to pool AND transactions.
//  2. Static source audit: every repository file contains ZERO JS interpolation in SQL.
//  3. Live PostgreSQL integration tests with real SQLi payloads against the test DB.
//  4. Production environment guards (no localhost CORS fallback, no weak secrets,
//     no placeholder DB passwords) verified in isolated child processes.

import { readdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";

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
const { assertSafeParameterizedQuery, withTransaction } = await import("../src/db/pool.js");

const backendDir = fileURLToPath(new URL("../", import.meta.url));

let app;
let baseUrl;

before(async () => {
  runMigrations();
  app = await startTestServer();
  baseUrl = app.baseUrl;
});

after(async () => {
  await cleanupCreatedUsers();
  await app?.close();
});

// ---------------------------------------------------------------------------
// 1. Query guard unit tests
// ---------------------------------------------------------------------------

test("query guard accepts static parameterized SQL and rejects unsafe queries before DB execution", async () => {
  assert.equal(assertSafeParameterizedQuery("SELECT id FROM users WHERE email = $1", ["a@b.c"]), true);
  assert.equal(assertSafeParameterizedQuery("SELECT 1"), true);
  assert.equal(
    assertSafeParameterizedQuery("SELECT 1 WHERE '$1; DROP TABLE users' = $1 -- comment ;\n", ["x"]),
    true,
  );

  const unsafeCases = [
    ["SELECT $1", []], // missing parameter
    ["SELECT 1", [1]], // unexpected extra parameter
    ["SELECT $2", ["only-one"]], // max placeholder exceeds params length
    ["SELECT 1; DROP TABLE users; --", []], // stacked statements
    ["SELECT * FROM users WHERE id = 1; DELETE FROM listings", []], // second statement
    [{ text: "SELECT $1", values: ["x"] }, ["x"]], // config object bypass attempt
    ["SELECT $1", [{ toString: () => "1 OR 1=1" }]], // object param coercion
    ["SELECT 1\0DROP TABLE users", []], // NUL byte
    ["", []], // empty query
  ];

  for (const [sql, params] of unsafeCases) {
    assert.throws(() => assertSafeParameterizedQuery(sql, params), undefined, `should reject ${JSON.stringify(sql)}`);
  }

  // pool facade enforces the guard for real calls too (throws synchronously before any network I/O)
  assert.throws(() => pool.query("SELECT $1"), /SQL safety guard/);
  assert.throws(() => pool.query("SELECT 1; SELECT 2", []), /SQL safety guard/);

  // transaction executor is guarded with the same checks
  await assert.rejects(
    withTransaction(async (client) => {
      await client.query("SELECT $1", []);
    }),
    /SQL safety guard/,
  );
});

// ---------------------------------------------------------------------------
// 2. Static source audit: repositories never interpolate JS values into SQL
// ---------------------------------------------------------------------------

test("all repository SQL is static literal with zero JavaScript interpolation", () => {
  const repoDir = path.join(backendDir, "src", "repositories");
  const files = readdirSync(repoDir).filter((f) => f.endsWith(".js"));
  assert.ok(files.length >= 3, "expected repository files to audit");

  for (const file of files) {
    const source = readFileSync(path.join(repoDir, file), "utf8");
    assert.ok(!source.includes("${"), `${file} must not contain template interpolation anywhere`);
    // No string concatenation building SQL via `query("..." + var)`
    assert.doesNotMatch(source, /\.query\(\s*["'`][^)]*\+/, `${file} must not concatenate SQL strings in query()`);
  }
});

// ---------------------------------------------------------------------------
// 3. Live SQL injection attacks against real endpoints + PostgreSQL
// ---------------------------------------------------------------------------

test("live SQL injection payloads against filters, auth, search, and path IDs never execute", async () => {
  const payloads = [
    "' OR '1'='1",
    "' OR 1=1; DROP TABLE users; --",
    "1; DROP TABLE listings CASCADE; --",
    "' UNION SELECT id, email, password_hash, 4 FROM users --",
    "1 OR pg_sleep(5)",
    "99999999999999999999999999999999999999", // huge numeric overflow attempt
    "'; SELECT pg_sleep(5); --",
  ];

  // Seed one real listing so `OR 1=1` would leak rows if vulnerable.
  const owner = await registerUser(baseUrl, "SQLi Owner");
  const created = await request(baseUrl, "/api/listings", {
    method: "POST",
    token: owner.token,
    body: (await import("../test-utils/helpers.js")).photoForm({
      neighborhood: "SQLi Test Neighborhood",
      propertyType: "Studio",
      dailyPriceUsd: "45",
      description: "Listing for SQL injection verification",
    }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  for (const payload of payloads) {
    const encoded = encodeURIComponent(payload);

    const filterRes = await request(
      baseUrl,
      `/api/listings?neighborhood=${encoded}&propertyType=${encoded}`,
    );
    assert.ok(filterRes.status === 200 || filterRes.status === 400, `unexpected ${filterRes.status}`);
    if (filterRes.status === 200) {
      assert.ok(Array.isArray(filterRes.data.listings));
      assert.equal(filterRes.data.listings.length, 0, `SQLi filter leaked listings: ${payload}`);
    }

    const availabilityRes = await request(baseUrl, `/api/listings?availability=${encoded}`);
    assert.equal(availabilityRes.status, 400, "invalid availability enum must be rejected with 400");

    const offerRes = await request(baseUrl, `/api/listings?offer=${encoded}`);
    assert.equal(offerRes.status, 400, "invalid offer enum must be rejected with 400");

    const loginRes = await request(baseUrl, "/api/auth/login", {
      method: "POST",
      body: { email: payload, password: payload },
    });
    assert.ok(loginRes.status === 400 || loginRes.status === 401, `login SQLi must not succeed: ${loginRes.status}`);
    assert.equal(loginRes.data?.token, undefined, "SQLi login must never return a token");

    // Non-numeric path IDs on listings / conversations must reject safely
    const idRes = await request(baseUrl, `/api/listings/${encoded}`);
    assert.ok(
      idRes.status === 400 || idRes.status === 404,
      `listing path param SQLi status ${idRes.status}`,
    );
    const convIdRes = await request(baseUrl, `/api/conversations/${encoded}`, { token: owner.token });
    assert.ok(
      convIdRes.status === 400 || convIdRes.status === 404,
      `conversation path param SQLi status ${convIdRes.status}`,
    );
  }

  // SQLi inside registration displayName & email-like field is stored strictly as data
  const displayNameInjection = "Robert'); DROP TABLE users; --";
  const injectedUser = await registerUser(baseUrl, displayNameInjection);
  assert.equal(injectedUser.displayName, displayNameInjection);

  // All tables and rows still intact after every attack
  const { rows: userCount } = await pool.query("SELECT count(*)::int AS c FROM users");
  assert.ok(userCount[0].c >= 2);
  const { rows: listingRows } = await pool.query("SELECT id FROM listings WHERE id = $1", [created.data.listing.id]);
  assert.equal(listingRows.length, 1);

  // Parameterized equality never matches via SQL syntax tricks
  const exact = await pool.query("SELECT id FROM users WHERE display_name = $1", ["' OR '1'='1"]);
  assert.equal(exact.rows.length, 0);
});

test("status column updates reject unknown identifiers via static whitelist", async () => {
  const { updateListingStatusColumn } = await import("../src/repositories/listingRepository.js");
  const { getStatusId } = await import("../src/repositories/referenceRepository.js");

  await assert.rejects(
    updateListingStatusColumn(pool, 1, "publication_status_id; DROP TABLE users; --", 1),
    /Unsupported listing status column/,
  );
  await assert.rejects(getStatusId(pool, "users; DROP TABLE users; --", "active"), /Unsupported status table/);
});

// ---------------------------------------------------------------------------
// 4. Production environment guards (no localhost fallback, required secrets)
// ---------------------------------------------------------------------------

function runEnvImport(envOverrides) {
  const cleanEnv = { ...process.env };
  // Remove local defaults that could mask missing production variables
  delete cleanEnv.DATABASE_URL;
  delete cleanEnv.CORS_ORIGIN;
  delete cleanEnv.AUTH_API_JWT_SECRET_KEY;
  delete cleanEnv.DEV_DB_PASSWORD;

  const envModuleUrl = pathToFileURL(path.join(backendDir, "src", "config", "env.js")).href;
  return execFileSync(
    process.execPath,
    ["-e", `import(${JSON.stringify(envModuleUrl)}).then(() => console.log('ENV_OK')).catch((e) => { console.error(e.message); process.exit(1); })`],
    {
      cwd: backendDir,
      encoding: "utf8",
      env: { ...cleanEnv, NODE_ENV: "production", ...envOverrides },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
}

function expectEnvFailure(envOverrides, expectedPattern) {
  try {
    const out = runEnvImport(envOverrides);
    assert.fail(`Expected env validation to fail, but succeeded with: ${out}`);
  } catch (error) {
    if (error.code === "ERR_ASSERTION") throw error;
    const combined = `${error.stdout || ""}\n${error.stderr || ""}`;
    assert.match(combined, expectedPattern, `stderr did not match ${expectedPattern}:\n${combined}`);
  }
}

test("container entrypoint validates env config BEFORE running database migrations", () => {
  const entrypoint = readFileSync(path.join(backendDir, "docker-entrypoint.sh"), "utf8");
  const validateIdx = entrypoint.indexOf("Validating environment configuration");
  const migrateIdx = entrypoint.indexOf("node-pg-migrate.js up");
  assert.ok(validateIdx !== -1 && migrateIdx !== -1 && validateIdx < migrateIdx,
    "env validation must run before node-pg-migrate so invalid prod env never connects to or mutates the DB");
});

test("production config fails fast when DATABASE_URL, CORS_ORIGIN, or strong JWT secret are missing", () => {
  const baseProd = {
    DATABASE_URL: "postgresql://app:SuperStrongDbPass987!@postgres.internal:5432/kwetu_prod",
    AUTH_API_JWT_SECRET_KEY: "a7f3c9e1b5d2048f6a3c9e1b5d2048f6a3c9e1b5d2048f6a3c9e1b5d2048f",
    CORS_ORIGIN: "https://kwetu-frontend.onrender.com",
  };
  assert.match(runEnvImport(baseProd), /ENV_OK/);

  expectEnvFailure({ ...baseProd, DATABASE_URL: "" }, /Missing required environment variable: DATABASE_URL/);
  expectEnvFailure({ ...baseProd, CORS_ORIGIN: "" }, /Missing required environment variable: CORS_ORIGIN/);
  expectEnvFailure({ ...baseProd, CORS_ORIGIN: "*" }, /CORS_ORIGIN must not contain '\*'/);
  expectEnvFailure({ ...baseProd, AUTH_API_JWT_SECRET_KEY: "" }, /AUTH_API_JWT_SECRET_KEY must be set/);
  expectEnvFailure(
    { ...baseProd, AUTH_API_JWT_SECRET_KEY: "kwetu-local-dev-only-jwt-secret-7f3a9c1e5b2d4806-not-for-production" },
    /AUTH_API_JWT_SECRET_KEY must be set/,
  );
  expectEnvFailure(
    { ...baseProd, DATABASE_URL: "postgresql://developer:change_me_dev_password@postgres.internal:5432/kwetu_prod" },
    /default 'change_me\.\.\.' placeholder password/,
  );
});
