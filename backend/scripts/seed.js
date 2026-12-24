// Idempotent seed loader for the sample apartments from Project Definition / old prototype.
// Usage: npm run seed (runs migrations first, then loads/updates the 7 sample listings).
import { execFileSync } from "node:child_process";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// Load env the same way the app does (backend/.env then repo root .env), then allow
// TEST_DATABASE_URL to drive the script when running against the test database.
const backendDir = fileURLToPath(new URL("../", import.meta.url));
dotenv.config({ path: path.join(backendDir, ".env") });
dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });
if (!process.env.DATABASE_URL && process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
if (!process.env.DATABASE_URL && process.env.TEST_DB_USER && process.env.TEST_DB_PASSWORD && process.env.TEST_DB_NAME) {
  process.env.DATABASE_URL = `postgresql://${encodeURIComponent(process.env.TEST_DB_USER)}:${encodeURIComponent(process.env.TEST_DB_PASSWORD)}@127.0.0.1:${process.env.TEST_DB_PORT || 5511}/${process.env.TEST_DB_NAME}`;
}

const { hashPassword } = await import("../src/auth.js");
const { config } = await import("../src/config.js");
const { closePool, getClient } = await import("../src/db.js");
const apartments = (await import("../seed/sample-apartments.json", { with: { type: "json" } })).default;

const photosDir = fileURLToPath(new URL("../seed/photos/", import.meta.url));
const seedOwnerEmail = process.env.SEED_OWNER_EMAIL || "demo-owner@kwetu.local";
const seedOwnerPassword = process.env.SEED_OWNER_PASSWORD || "KwetuSeed123!";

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

async function getCodeId(client, table, code) {
  const { rows } = await client.query(`SELECT id FROM ${table} WHERE code = $1`, [code]);
  if (!rows[0]) throw new Error(`Missing '${code}' seed in ${table}. Run migrations first.`);
  return rows[0].id;
}

async function getPropertyTypeId(client, name) {
  // BR-02: every seeded apartment must use a property type from the fixed list.
  const { rows } = await client.query("SELECT id FROM property_types WHERE lower(name) = lower($1)", [name]);
  if (!rows[0]) {
    throw new Error(`Unknown property type '${name}'. Allowed: Studio, One Room Apartment, Two Bedroom Apartment, Family House.`);
  }
  return rows[0].id;
}

async function getOrCreateNeighborhoodId(client, name) {
  await client.query(
    "INSERT INTO neighborhoods (name) VALUES ($1) ON CONFLICT (lower(name)) DO NOTHING",
    [name],
  );
  const { rows } = await client.query(
    "SELECT id FROM neighborhoods WHERE lower(name) = lower($1)",
    [name],
  );
  return rows[0].id;
}

async function getOrCreateSeedOwner(client) {
  const { rows: statusRows } = await client.query(
    "SELECT id FROM account_statuses WHERE code = 'active'",
  );
  const passwordHash = await hashPassword(seedOwnerPassword);

  await client.query(
    `INSERT INTO users (display_name, email, password_hash, account_status_id)
     VALUES ('Kwetu Demo Owner', $1, $2, $3)
     ON CONFLICT (email) DO NOTHING`,
    [seedOwnerEmail, passwordHash, statusRows[0].id],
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
  runMigrations();
  await mkdir(config.uploadsDir, { recursive: true });

  const client = await getClient();
  let created = 0;
  let updated = 0;

  try {
    await client.query("BEGIN");

    const ownerId = await getOrCreateSeedOwner(client);
    const publishedStatusId = await getCodeId(client, "publication_statuses", "published");
    const availableStatusId = await getCodeId(client, "availability_statuses", "available");
    const takenStatusId = await getCodeId(client, "availability_statuses", "taken");

    for (const apartment of apartments) {
      const sourcePhoto = path.join(photosDir, apartment.photo);
      // Serve with a clean .jpg name so Content-Type matches the JPEG bytes (nosniff).
      const uploadName = apartment.uploadName || apartment.photo;
      await copyFile(sourcePhoto, path.join(config.uploadsDir, uploadName));

      const photoUrl = `/uploads/${uploadName}`;
      const propertyTypeId = await getPropertyTypeId(client, apartment.propertyType);
      const neighborhoodId = await getOrCreateNeighborhoodId(client, apartment.neighborhood);
      const availabilityStatusId =
        apartment.availability === "taken" ? takenStatusId : availableStatusId;

      // The deterministic photo URL is the stable key for re-runs: no duplicate listings.
      const { rows: existing } = await client.query(
        `SELECT l.id
           FROM listings l
           JOIN listing_photos p ON p.listing_id = l.id
          WHERE p.image_url = $1
          ORDER BY l.id
          LIMIT 1`,
        [photoUrl],
      );

      let listingId;

      if (existing[0]) {
        listingId = existing[0].id;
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
            neighborhoodId,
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
            neighborhoodId,
            propertyTypeId,
            publishedStatusId,
            availabilityStatusId,
            apartment.description,
            apartment.dailyPriceUsd,
            apartment.acceptsLongStay,
          ],
        );
        listingId = rows[0].id;
        await client.query(
          "INSERT INTO listing_photos (listing_id, image_url, position) VALUES ($1, $2, 1)",
          [listingId, photoUrl],
        );
        created += 1;
      }
    }

    await client.query("COMMIT");
    console.log(`Seed complete: ${created} created, ${updated} updated (${apartments.length} sample apartments).`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await closePool();
  }
}

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exitCode = 1;
});
