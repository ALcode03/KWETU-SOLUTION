// Wrapper around node-pg-migrate so `npm run migrate` resolves the exact same
// database URL as the application (backend/.env -> root .env -> DEV_DB_* defaults),
// on any OS (Windows PowerShell, macOS, Linux) without requiring manual `export`.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import dotenv from "dotenv";

const backendDir = fileURLToPath(new URL("../", import.meta.url));

dotenv.config({ path: path.join(backendDir, ".env"), quiet: true });
dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

if (!process.env.DATABASE_URL && process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

const { config } = await import("../src/config/env.js");
process.env.DATABASE_URL = config.databaseUrl;

const migrateBin = fileURLToPath(
  new URL("../node_modules/node-pg-migrate/bin/node-pg-migrate.js", import.meta.url),
);

const args = process.argv.slice(2);
if (args.length === 0) args.push("up");

execFileSync(process.execPath, [migrateBin, ...args], {
  cwd: backendDir,
  env: process.env,
  stdio: "inherit",
});
