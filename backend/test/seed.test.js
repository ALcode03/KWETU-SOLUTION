import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const backendDir = fileURLToPath(new URL("../", import.meta.url));
const rootEnvPath = fileURLToPath(new URL("../../.env", import.meta.url));
process.env.NODE_ENV = "test";
dotenv.config({ path: rootEnvPath, quiet: true });

const testDbUser = process.env.TEST_DB_USER || "tester";
const testDbPassword = process.env.TEST_DB_PASSWORD || "change_me_test_password";
const testDbName = process.env.TEST_DB_NAME || "kwetu_solution_db_test";
const testDbPort = process.env.TEST_DB_PORT || 5511;

process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  `postgresql://${encodeURIComponent(testDbUser)}:${encodeURIComponent(testDbPassword)}@127.0.0.1:${testDbPort}/${testDbName}`;

const uploadsDir = await mkdtemp(path.join(tmpdir(), "kwetu-seed-test-"));
process.env.UPLOADS_DIR = uploadsDir;

const seedOwnerEmail = "kwetu-seed-test@kwetu.local";
process.env.SEED_OWNER_EMAIL = seedOwnerEmail;

const { pool, request, runMigrations, startTestServer } = await import("../test-utils/helpers.js");
const sampleApartments = (await import("../seed/sample-apartments.json", { with: { type: "json" } })).default;

let app;
let baseUrl;
let firstRunIds;

function runSeed() {
  return execFileSync(process.execPath, ["scripts/seed.js"], {
    cwd: backendDir,
    env: process.env,
    encoding: "utf8",
  });
}

async function seededListings() {
  const { rows } = await pool.query(
    `SELECT l.id, l.daily_price_usd, l.accepts_long_stay, l.description,
            n.name AS neighborhood, pt.name AS property_type,
            ps.code AS publication_status, av.code AS availability,
            p.image_url
       FROM listings l
       JOIN users u ON u.id = l.owner_id
       JOIN neighborhoods n ON n.id = l.neighborhood_id
       JOIN property_types pt ON pt.id = l.property_type_id
       JOIN publication_statuses ps ON ps.id = l.publication_status_id
       JOIN availability_statuses av ON av.id = l.availability_status_id
       JOIN listing_photos p ON p.listing_id = l.id
      WHERE lower(u.email) = lower($1)
      ORDER BY p.image_url`,
    [seedOwnerEmail],
  );
  return rows;
}

before(async () => {
  runMigrations();
  app = await startTestServer();
  baseUrl = app.baseUrl;
});

after(async () => {
  const { rows } = await pool.query("SELECT id FROM users WHERE lower(email) = lower($1)", [seedOwnerEmail]);
  const userIds = rows.map((row) => row.id);

  if (userIds.length > 0) {
    await pool.query(
      `DELETE FROM messages WHERE conversation_id IN (
         SELECT c.id FROM conversations c JOIN listings l ON l.id = c.listing_id
        WHERE l.owner_id = ANY($1::bigint[])
       )`,
      [userIds],
    );
    await pool.query(
      `DELETE FROM conversations WHERE listing_id IN (
         SELECT id FROM listings WHERE owner_id = ANY($1::bigint[])
       )`,
      [userIds],
    );
    await pool.query(
      "DELETE FROM moderation_actions WHERE admin_id = ANY($1::bigint[]) OR target_user_id = ANY($1::bigint[])",
      [userIds],
    );
    await pool.query(
      "DELETE FROM listing_photos WHERE listing_id IN (SELECT id FROM listings WHERE owner_id = ANY($1::bigint[]))",
      [userIds],
    );
    await pool.query("DELETE FROM listings WHERE owner_id = ANY($1::bigint[])", [userIds]);
    await pool.query("DELETE FROM user_sessions WHERE user_id = ANY($1::bigint[])", [userIds]);
    await pool.query("DELETE FROM user_roles WHERE user_id = ANY($1::bigint[])", [userIds]);
    await pool.query("DELETE FROM users WHERE id = ANY($1::bigint[])", [userIds]);
  }

  await app?.close(); // also closes the shared pool
  await rm(uploadsDir, { recursive: true, force: true });
});

test("seed loads all 7 sample apartments with separate neighborhood, fixed property type and photo", async () => {
  const output = runSeed();
  assert.match(output, /7 created, 0 updated/);

  const rows = await seededListings();
  assert.equal(rows.length, sampleApartments.length);
  firstRunIds = rows.map((row) => Number(row.id));

  const fixedTypes = ["Studio", "One Room Apartment", "Two Bedroom Apartment", "Family House"];
  for (const apartment of sampleApartments) {
    const row = rows.find((item) => item.image_url === `/uploads/${apartment.uploadName}`);
    assert.ok(row, `Missing seeded listing for ${apartment.slug}`);
    assert.equal(row.neighborhood, apartment.neighborhood);
    assert.ok(fixedTypes.includes(row.property_type));
    assert.equal(row.property_type, apartment.propertyType);
    assert.equal(row.daily_price_usd === null ? null : Number(row.daily_price_usd), apartment.dailyPriceUsd);
    assert.equal(row.accepts_long_stay, apartment.acceptsLongStay);
    assert.equal(row.availability, apartment.availability);
    assert.equal(row.publication_status, "published");
    assert.equal(row.description, apartment.description);
  }

  // Seeded photos are served with a JPEG content type matching their bytes.
  const photoResponse = await fetch(`${baseUrl}${rows[0].image_url}`);
  assert.equal(photoResponse.status, 200);
  assert.equal(photoResponse.headers.get("content-type"), "image/jpeg");
  assert.equal(photoResponse.headers.get("x-content-type-options"), "nosniff");
  const bytes = Buffer.from(await photoResponse.arrayBuffer());
  assert.ok(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff);

  // Public browse exposes both available and taken seeded listings (BR-07).
  const browse = await request(baseUrl, "/api/listings");
  assert.equal(browse.status, 200);
  for (const id of firstRunIds) {
    assert.ok(browse.data.listings.some((l) => l.id === id));
  }
  assert.ok(browse.data.listings.some((l) => firstRunIds.includes(l.id) && l.availability === "taken"));
});

test("running the seed script twice does not create duplicates", async () => {
  const output = runSeed();
  assert.match(output, /0 created, 7 updated/);

  const rows = await seededListings();
  assert.equal(rows.length, sampleApartments.length);
  assert.deepEqual(rows.map((row) => Number(row.id)), firstRunIds);
});
