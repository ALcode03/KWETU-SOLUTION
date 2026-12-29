// Backward-compatible re-export. Canonical database pool lives in src/db/pool.js.
export { pool, query, getClient, withTransaction, checkDatabaseConnection, closePool } from "./db/pool.js";
