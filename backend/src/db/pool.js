import pg from "pg";
import { config } from "../config/env.js";
import { logger } from "../utils/logger.js";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: config.db.max,
  idleTimeoutMillis: config.db.idleTimeoutMillis,
  connectionTimeoutMillis: config.db.connectionTimeoutMillis,
});

pool.on("error", (error) => {
  logger.error("Unexpected PostgreSQL pool error", { error });
});

export function query(text, params) {
  return pool.query(text, params);
}

export function getClient() {
  return pool.connect();
}

// Runs `fn(client)` inside BEGIN/COMMIT with guaranteed ROLLBACK on failure and
// client release in all cases. Repositories accept this client as their executor.
export async function withTransaction(fn) {
  const client = await getClient();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      logger.error("Transaction rollback failed", { error: rollbackError });
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function checkDatabaseConnection() {
  const client = await getClient();
  try {
    await client.query("SELECT 1");
    return true;
  } finally {
    client.release();
  }
}

export async function closePool() {
  await pool.end();
}
