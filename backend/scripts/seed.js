// Idempotent seed loader for the 7 sample apartments in Goma (Project Definition).
// Usage:
//   npm run seed                        (runs migrations first, then loads/updates samples)
//   RUN_SEED=true (Docker entrypoint)   (same, on container startup)
import { execFileSync } from "node:child_process";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { logger } from "../src/utils/logger.js";

const backendDir = fileURLToPath(new URL("../", import.meta.url));
dotenv.config({ path: path.join(backendDir, ".env"), quiet: true });
dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

// Allow TEST_DATABASE_URL to drive the script explicitly when seeding a test DB.
if (!process.env.DATABASE_URL && process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

const { hashPassword } = await import("../src/utils/password.js");
const { config } = await import("../src/config/env.js");
const { closePool, withTransaction } = await import("../src/db/pool.js");
const refRepo = await import("../src/repositories/referenceRepository.js");
const apartments = (await import("../seed/sample-apartments.json", { with: { type: "json" } })).default;

const photosDir = fileURLToPath(new URL("../seed/photos/", import.meta.url));
const seedOwnerEmail = (process.env.SEED_OWNER_EMAIL || "demo-owner@kwetu.local").trim().toLowerCase();
const hasCustomSeedPassword = Boolean(process.env.SEED_OWNER_PASSWORD?.trim());
const seedOwnerPassword = process.env.SEED_OWNER_PASSWORD?.trim() || "KwetuSeed123!";

// The demo owner password is for local/demo databases only.
if (config.isProduction && !hasCustomSeedPassword) {
  throw new Error(
    "Refusing to seed a default demo-owner password in production. " +
      "Set a strong SEED_OWNER_PASSWORD (with a capital letter and at least 8 characters) or disable RUN_SEED.",
  );
}

if (!seedOwnerEmail.includes("@")) {
  throw new Error("SEED_OWNER_EMAIL must be a valid email address.");
}

// Resolve photo filenames safely: never allow path traversal outside backend/seed/photos
// or arbitrary target names in the public uploads directory (NFR-07).
function resolveSeedPhotoPaths(apartment) {
  const sourceName = String(apartment.photo || "");
  if (!sourceName || path.basename(sourceName) !== sourceName || !/^[A-Za-z0-9._-]+$/.test(sourceName)) {
    throw new Error(`Unsafe seed photo filename: ${sourceName}`);
  }

  const uploadName = String(apartment.uploadName || "");
  if (!/^seed-[a-z0-9-]+\.jpg$/.test(uploadName)) {
    throw new Error(`Unsafe seed uploadName (must match seed-<slug>.jpg): ${uploadName}`);
  }

  const sourcePath = path.resolve(photosDir, sourceName);
  if (path.dirname(sourcePath) !== path.resolve(photosDir)) {
    throw new Error(`Seed photo escapes photos directory: ${sourceName}`);
  }

  return { sourcePath, uploadName };
}

function runMigrations() {
  const migrateBin = fileURLToPath(
    new URL("../node_modules/node-pg-migrate/bin/node-pg-migrate.js", import.meta.url),
  );
  execFileSync(process.execPath, [migrateBin, "up"], {
    cwd: backendDir,
    env: process.env,
    stdio: "inherit",
  });
}

async function getPropertyTypeId(client, name) {
  const row = await refRepo.findPropertyType(client, { propertyTypeName: name });
  if (!row) {
    throw new Error(
      `Unknown property type '${name}'. Allowed: Studio, One Room Apartment, Two Bedroom Apartment, Family House.`,
    );
  }
  return row.id;
}

async function getOrCreateSeedOwner(client) {
  const activeStatusId = await refRepo.getStatusId(client, "account_statuses", "active");
  const passwordHash = await hashPassword(seedOwnerPassword);

  await client.query(
    `INSERT INTO users (display_name, email, password_hash, account_status_id)
     VALUES ('Kwetu Demo Owner', $1, $2, $3)
     ON CONFLICT (email) DO NOTHING`,
    [seedOwnerEmail, passwordHash, activeStatusId],
  );

  const { rows: userRows } = await client.query(
    "SELECT id FROM users WHERE lower(email) = lower($1)",
    [seedOwnerEmail],
  );
  const ownerId = userRows[0].id;

  await client.query(
    `INSERT INTO user_roles (user_id, role_id)
     SELECT $1, r.id FROM roles r WHERE r.name = 'owner'
     ON CONFLICT DO NOTHING`,
    [ownerId],
  );

  return ownerId;
}

async function main() {
  // Ensure node-pg-migrate connects to the exact database resolved by config/env.js
  // (including DEV_DB_* defaults and root .env), even when DATABASE_URL was not exported.
  process.env.DATABASE_URL = config.databaseUrl;
  runMigrations();
  await mkdir(config.uploadsDir, { recursive: true });

  // Validate all source paths BEFORE writing any file or starting the transaction.
  const prepared = apartments.map((apartment) => ({
    apartment,
    ...resolveSeedPhotoPaths(apartment),
  }));

  let created = 0;
  let updated = 0;

  await withTransaction(async (client) => {
    const ownerId = await getOrCreateSeedOwner(client);
    const publishedStatusId = await refRepo.getStatusId(client, "publication_statuses", "published");
    const availableStatusId = await refRepo.getStatusId(client, "availability_statuses", "available");
    const takenStatusId = await refRepo.getStatusId(client, "availability_statuses", "taken");

    for (const { apartment, sourcePath, uploadName } of prepared) {
      await copyFile(sourcePath, path.join(config.uploadsDir, uploadName));

      const photoUrl = `/uploads/${uploadName}`;
      const propertyTypeId = await getPropertyTypeId(client, apartment.propertyType);
      const neighborhoodRow = await refRepo.upsertNeighborhood(client, apartment.neighborhood);
      const availabilityStatusId =
        apartment.availability === "taken" ? takenStatusId : availableStatusId;

      // Deterministic photo URL is the stable idempotency key (safe under concurrent runs).
      const { rows: existing } = await client.query(
        `SELECT l.id
           FROM listings l
           JOIN listing_photos p ON p.listing_id = l.id
          WHERE p.image_url = $1
          ORDER BY l.id
          LIMIT 1
          FOR UPDATE OF l`,
        [photoUrl],
      );

      if (existing[0]) {
        const listingId = existing[0].id;
        await client.query(
          `UPDATE listings
              SET owner_id = $1,
                  neighborhood_id = $2,
                  property_type_id = $3,
                  publication_status_id = $4,
                  availability_status_id = $5,
                  description = $6,
                  daily_price_usd = $7,
                  accepts_long_stay = $8,
                  updated_at = now()
            WHERE id = $9`,
          [
            ownerId,
            neighborhoodRow.id,
            propertyTypeId,
            publishedStatusId,
            availabilityStatusId,
            apartment.description,
            apartment.dailyPriceUsd,
            apartment.acceptsLongStay,
            listingId,
          ],
        );
        const { rows: photoRows } = await client.query(
          "SELECT id FROM listing_photos WHERE listing_id = $1 AND image_url = $2",
          [listingId, photoUrl],
        );
        if (photoRows[0]) {
          await client.query("UPDATE listing_photos SET position = 1 WHERE id = $1", [photoRows[0].id]);
        } else {
          await client.query(
            "INSERT INTO listing_photos (listing_id, image_url, position) VALUES ($1, $2, 1)",
            [listingId, photoUrl],
          );
        }
        updated += 1;
      } else {
        const { rows } = await client.query(
          `INSERT INTO listings
             (owner_id, neighborhood_id, property_type_id, publication_status_id,
              availability_status_id, description, daily_price_usd, accepts_long_stay)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id`,
          [
            ownerId,
            neighborhoodRow.id,
            propertyTypeId,
            publishedStatusId,
            availabilityStatusId,
            apartment.description,
            apartment.dailyPriceUsd,
            apartment.acceptsLongStay,
          ],
        );
        const listingId = rows[0].id;
        await client.query(
          "INSERT INTO listing_photos (listing_id, image_url, position) VALUES ($1, $2, 1)",
          [listingId, photoUrl],
        );
        created += 1;
      }
    }
  });

  logger.info("Seed complete", { created, updated, total: apartments.length });
  console.log(`Seed complete: ${created} created, ${updated} updated (${apartments.length} sample apartments).`);
  await closePool();
}

main().catch(async (error) => {
  logger.error("Seed failed", { error });
  console.error("Seed failed:", error.message);
  try {
    await closePool();
  } catch {
    // Ignore secondary pool close errors on failure.
  }
  process.exitCode = 1;
});
