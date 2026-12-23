import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// Load backend/.env first, then fall back to the repository root .env.
// dotenv does not overwrite variables that are already set.
dotenv.config();
dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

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

const port = readInt("PORT", 5000, { min: 1, max: 65535 });

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    "Missing required environment variable: DATABASE_URL. " +
      "Copy .env.example to .env and fill in the values.",
  );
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

const jwtSecret = process.env.AUTH_API_JWT_SECRET_KEY;

if (!jwtSecret) {
  throw new Error(
    "Missing required environment variable: AUTH_API_JWT_SECRET_KEY. " +
      "Set it to a long random string in .env.",
  );
}

export const config = {
  env: process.env.NODE_ENV || "development",
  port,
  databaseUrl,
  jwtSecret,
  sessionTtlSeconds: readInt("AUTH_SESSION_TTL_SECONDS", 604800),
  corsOrigin: process.env.CORS_ORIGIN || "",
  trustProxyHops: readInt("TRUST_PROXY_HOPS", 0, { min: 0 }),
  uploadsDir: process.env.UPLOADS_DIR || fileURLToPath(new URL("../uploads", import.meta.url)),
  maxPhotoBytes: readInt("MAX_PHOTO_BYTES", 5 * 1024 * 1024),
  maxPhotosPerListing: readInt("MAX_PHOTOS_PER_LISTING", 6),
  db: {
    max: readInt("DB_POOL_MAX", 10),
    idleTimeoutMillis: readInt("DB_IDLE_TIMEOUT_MS", 30000),
    connectionTimeoutMillis: readInt("DB_CONNECTION_TIMEOUT_MS", 5000),
  },
};
