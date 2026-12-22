import "dotenv/config";

function readPositiveInt(name, fallback) {
  const raw = process.env[name];

  if (raw === undefined || raw === "") {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return value;
}

const port = readPositiveInt("PORT", 5000);

if (port > 65535) {
  throw new Error("PORT must be between 1 and 65535.");
}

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

export const config = {
  env: process.env.NODE_ENV || "development",
  port,
  databaseUrl,
  db: {
    max: readPositiveInt("DB_POOL_MAX", 10),
    idleTimeoutMillis: readPositiveInt("DB_IDLE_TIMEOUT_MS", 30000),
    connectionTimeoutMillis: readPositiveInt("DB_CONNECTION_TIMEOUT_MS", 5000),
  },
};
