import "dotenv/config";

const required = ["PORT", "DATABASE_URL"];
const missing = required.filter((name) => !process.env[name]);

if (missing.length > 0) {
  console.error(`Missing required environment variables: ${missing.join(", ")}`);
  console.error("Copy .env.example to .env and fill in the values.");
  process.exit(1);
}

export const config = {
  port: Number(process.env.PORT),
  databaseUrl: process.env.DATABASE_URL,
};