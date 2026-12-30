import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { logger } from "../utils/logger.js";

// Load backend/.env first, then fall back to the repository root .env.
// dotenv never overwrites variables already present in process.env.
const backendDir = fileURLToPath(new URL("../../", import.meta.url));
const repoRootEnv = fileURLToPath(new URL("../../../.env", import.meta.url));
dotenv.config({ path: path.join(backendDir, ".env"), quiet: true });
dotenv.config({ path: repoRootEnv, quiet: true });

const DEV_ONLY_JWT_SECRET = "kwetu-local-dev-only-jwt-secret-7f3a9c1e5b2d4806-not-for-production";

function readInt(name, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const raw = process.env[name];

  if (raw === undefined || raw === "") {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }

  return value;
}

function readBool(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  throw new Error(`${name} must be true or false.`);
}

function buildPostgresUrl({ user, password, host, port, database }) {
  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
}

export function isWeakSecret(value) {
  if (typeof value !== "string" || value.length < 32) return true;
  if (/^(replace_with|change_me|changeme|your[_-]?(secret|jwt))/i.test(value)) return true;
  if (/kwetu-local-dev-only|not-for-production/i.test(value)) return true;
  if (/^(.)\1+$/.test(value)) return true;
  return false;
}

const env = process.env.NODE_ENV || "development";
const isProduction = env === "production";
const isTest = env === "test";

const port = readInt("PORT", 5000, { min: 1, max: 65535 });

let databaseUrl = process.env.DATABASE_URL?.trim();

if (!databaseUrl) {
  if (isProduction) {
    throw new Error(
      "Missing required environment variable: DATABASE_URL. " +
        "Pass it explicitly in production (e.g. docker run --env-file .env ..., Compose environment, or Render environment).",
    );
  }
  if (isTest) {
    // Tests must default to the dedicated test database, never the dev database.
    databaseUrl =
      process.env.TEST_DATABASE_URL ||
      buildPostgresUrl({
        user: process.env.TEST_DB_USER || "tester",
        password: process.env.TEST_DB_PASSWORD || "change_me_test_password",
        host: process.env.TEST_DB_HOST || "127.0.0.1",
        port: Number(process.env.TEST_DB_PORT || 5511),
        database: process.env.TEST_DB_NAME || "kwetu_solution_db_test",
      });
  } else {
    databaseUrl = buildPostgresUrl({
      user: process.env.DEV_DB_USER || "developer",
      password: process.env.DEV_DB_PASSWORD || "change_me_dev_password",
      host: process.env.DEV_DB_HOST || "127.0.0.1",
      port: Number(process.env.DEV_DB_PORT || 5533),
      database: process.env.DEV_DB_NAME || "kwetu_solution_db_dev",
    });
    logger.info("DATABASE_URL not set; using local development database default.");
  }
}

let parsedDatabaseUrl;
try {
  parsedDatabaseUrl = new URL(databaseUrl);
} catch {
  throw new Error("DATABASE_URL must be a valid PostgreSQL connection string.");
}

if (!["postgres:", "postgresql:"].includes(parsedDatabaseUrl.protocol)) {
  throw new Error("DATABASE_URL must use the postgres:// or postgresql:// scheme.");
}

if (isProduction && /^change_me/i.test(decodeURIComponent(parsedDatabaseUrl.password || ""))) {
  throw new Error(
    "DATABASE_URL in production must not use a default 'change_me...' placeholder password.",
  );
}

const databaseName = decodeURIComponent(parsedDatabaseUrl.pathname.replace(/^\//, ""));
if (isTest && !databaseName.toLowerCase().includes("test")) {
  throw new Error(
    `Refusing to run tests against non-test database "${databaseName}". ` +
      "Set TEST_DATABASE_URL or TEST_DB_* to a dedicated test database.",
  );
}

const rawJwtSecret = process.env.AUTH_API_JWT_SECRET_KEY?.trim();

if (isProduction && isWeakSecret(rawJwtSecret)) {
  throw new Error(
    "AUTH_API_JWT_SECRET_KEY must be set to a random secret of at least 32 characters " +
      "(not a placeholder such as 'replace_with...'). Generate one with: " +
      "node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"",
  );
}

let jwtSecret = rawJwtSecret;
if (!isProduction) {
  if (!jwtSecret) {
    jwtSecret = DEV_ONLY_JWT_SECRET;
    logger.info("Using built-in local development JWT secret (set AUTH_API_JWT_SECRET_KEY outside local dev).");
  } else if (isWeakSecret(jwtSecret)) {
    logger.warn("AUTH_API_JWT_SECRET_KEY is shorter than 32 characters or looks like a placeholder. Change it before deployment.");
  }
}

const corsOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

if (corsOrigins.includes("*")) {
  throw new Error("CORS_ORIGIN must not contain '*'. List exact frontend origins instead.");
}

// Only non-production environments fall back to local dev origins. In production,
// CORS_ORIGIN is REQUIRED (no localhost fallback that could mask misconfiguration).
if (isProduction && corsOrigins.length === 0) {
  throw new Error(
    "Missing required environment variable: CORS_ORIGIN in production. " +
      "Set it to a comma-separated list of exact HTTPS frontend origins (no wildcard '*').",
  );
}

const defaultCorsOrigins = !isProduction
  ? ["http://localhost:6080", "http://127.0.0.1:6080"]
  : [];

// SSL for managed PostgreSQL (e.g. Render External Database URL from outside Render):
//   DATABASE_SSL=false    -> plain TCP (default; use for local Docker Postgres AND Render Internal URL)
//   DATABASE_SSL=require  -> TLS with certificate verification (if CA is trusted by the container)
//   DATABASE_SSL=true     -> TLS encrypted (rejectUnauthorized: false, for managed cloud certs)
// Also honored automatically when DATABASE_URL explicitly carries ?sslmode=require (unless DATABASE_SSL=false).
const sslModeRaw = String(process.env.DATABASE_SSL || "").trim().toLowerCase();
const urlRequestsSsl =
  parsedDatabaseUrl.searchParams.get("sslmode") === "require" ||
  parsedDatabaseUrl.searchParams.get("sslmode") === "verify-full" ||
  parsedDatabaseUrl.searchParams.get("sslmode") === "verify-ca";
let dbSsl = false;
if (sslModeRaw === "require" || sslModeRaw === "verify") {
  dbSsl = true;
} else if (sslModeRaw === "true" || sslModeRaw === "no-verify" || (sslModeRaw === "" && urlRequestsSsl)) {
  dbSsl = { rejectUnauthorized: false };
}

export const config = {
  env,
  isProduction,
  isTest,
  port,
  databaseUrl,
  jwtSecret,
  jwt: {
    issuer: "kwetu-api",
    audience: "kwetu-client",
  },
  sessionTtlSeconds: readInt("AUTH_SESSION_TTL_SECONDS", 604800, { min: 60, max: 2_592_000 }),
  corsOrigin: corsOrigins[0] || "",
  corsOrigins: corsOrigins.length > 0 ? corsOrigins : defaultCorsOrigins,
  trustProxyHops: readInt("TRUST_PROXY_HOPS", 0, { min: 0, max: 10 }),
  uploadsDir: process.env.UPLOADS_DIR
    ? path.resolve(process.env.UPLOADS_DIR)
    : fileURLToPath(new URL("../../uploads", import.meta.url)),
  maxPhotoBytes: readInt("MAX_PHOTO_BYTES", 5 * 1024 * 1024, { min: 1024, max: 50 * 1024 * 1024 }),
  maxPhotosPerListing: readInt("MAX_PHOTOS_PER_LISTING", 6, { min: 1, max: 20 }),
  jsonBodyLimit: process.env.JSON_BODY_LIMIT || "256kb",
  rateLimit: {
    enabled: readBool("RATE_LIMIT_ENABLED", !isTest),
    apiWindowMs: readInt("API_RATE_LIMIT_WINDOW_MS", 60000, { min: 1000 }),
    apiMax: readInt("API_RATE_LIMIT_MAX", 600, { min: 1 }),
    authWindowMs: readInt("AUTH_RATE_LIMIT_WINDOW_MS", 900000, { min: 1000 }),
    registerMax: readInt("AUTH_REGISTER_RATE_LIMIT_MAX", 30, { min: 1 }),
    loginMax: readInt("AUTH_LOGIN_RATE_LIMIT_MAX", 10, { min: 1 }),
  },
  db: {
    max: readInt("DB_POOL_MAX", 10),
    idleTimeoutMillis: readInt("DB_IDLE_TIMEOUT_MS", 30000),
    connectionTimeoutMillis: readInt("DB_CONNECTION_TIMEOUT_MS", 5000),
    ssl: dbSsl,
  },
};
