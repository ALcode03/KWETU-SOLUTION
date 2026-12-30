import pg from "pg";
import { config } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { assertSafeParameterizedQuery } from "./queryGuard.js";

const { Pool } = pg;

const rawPool = new Pool({
  connectionString: config.databaseUrl,
  ssl: config.db.ssl || undefined,
  max: config.db.max,
  idleTimeoutMillis: config.db.idleTimeoutMillis,
  connectionTimeoutMillis: config.db.connectionTimeoutMillis,
});

rawPool.on("error", (error) => {
  logger.error("Unexpected PostgreSQL pool error", { error });
});

// Every SQL query executed through this module passes through this guard before
// node-postgres sends it over PostgreSQL's extended query protocol (Parse/Bind).
export function guardedQuery(executor, text, params = []) {
  assertSafeParameterizedQuery(text, params);
  return executor.query(text, params);
}

function wrapClient(client) {
  return {
    query(text, params = []) {
      return guardedQuery(client, text, params);
    },
  };
}

// Export a guarded pool facade so callers cannot accidentally bypass the guard.
export const pool = {
  query(text, params = []) {
    return guardedQuery(rawPool, text, params);
  },
  async connect() {
    const rawClient = await rawPool.connect();
    const wrapped = wrapClient(rawClient);
    return {
      query: wrapped.query,
      release: () => rawClient.release(),
    };
  },
};

export function query(text, params = []) {
  return guardedQuery(rawPool, text, params);
}

export async function getClient() {
  return pool.connect();
}

// Runs `fn(client)` inside BEGIN/COMMIT with guaranteed ROLLBACK on failure and
// client release in all cases. Repositories receive the guarded client as executor,
// so transaction queries are checked by the exact same SQL guard as pool queries.
export async function withTransaction(fn) {
  const client = await pool.connect();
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
  const result = await query("SELECT 1 AS ok");
  return result.rowCount === 1;
}

export async function closePool() {
  await rawPool.end();
}

export { assertSafeParameterizedQuery };
