import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import {
  createdUserIds,
  cleanupCreatedUsers,
  photoForm,
  PNG_1X1,
  pool,
  registerUser,
  request,
  runMigrations,
  startTestServer,
} from "../test-utils/helpers.js";

let app;
let baseUrl;
let owner;
let otherOwner;

const defaultFields = {
  neighborhood: "Goma",
  propertyType: "Studio",
  dailyPriceUsd: "45",
  acceptsLongStay: "true",
  description: "Bright studio near the lake",
};

before(async () => {
  runMigrations();
  app = await startTestServer();
  baseUrl = app.baseUrl;
  owner = await registerUser(baseUrl, "Owner One");
  otherOwner = await registerUser(baseUrl, "Owner Two");
});

after(async () => {
  await cleanupCreatedUsers();
  await app?.close();
});

async function createListing(fields = defaultFields, photos) {
  return request(baseUrl, "/api/listings", {
    method: "POST",
    token: owner.token,
    body: photoForm(fields, photos),
  });
}

test("reference endpoints expose fixed property types and neighborhoods", async () => {
  const types = await request(baseUrl, "/api/property-types");
  assert.equal(types.status, 200);
  assert.deepEqual(
    types.data.propertyTypes.map((t) => t.name),
    ["Studio", "One Room Apartment", "Two Bedroom Apartment", "Family House"],
  );

  const neighborhoods = await request(baseUrl, "/api/neighborhoods");
  assert.equal(neighborhoods.status, 200);
  assert.ok(Array.isArray(neighborhoods.data.neighborhoods));
});

test("create listing validates BR-02, BR-03 and photo uploads with specific errors", async () => {
  const anonymous = await request(baseUrl, "/api/listings", {
    method: "POST",
    body: photoForm(defaultFields),
  });
  assert.equal(anonymous.status, 401);

  // BR-03: neither daily price nor long stay.
  const noOffer = await createListing({
    neighborhood: "Goma",
    propertyType: "Studio",
    acceptsLongStay: "false",
  });
  assert.equal(noOffer.status, 400);
  assert.ok(noOffer.data.error.details.some((d) => d.field === "offer"));

  // BR-02: missing neighborhood and property type, plus missing photo.
  const missing = await request(baseUrl, "/api/listings", {
    method: "POST",
    token: owner.token,
    body: photoForm({ dailyPriceUsd: "30" }, []),
  });
  assert.equal(missing.status, 400);
  const fields = missing.data.error.details.map((d) => d.field);
  assert.ok(fields.includes("neighborhood"));
  assert.ok(fields.includes("propertyType"));
  assert.ok(fields.includes("photos"));

  // FR-09: invalid image bytes are rejected.
  const fakeImage = await createListing(defaultFields, [
    { buffer: Buffer.from("this is not a png"), type: "image/png", name: "fake.png" },
  ]);
  assert.equal(fakeImage.status, 400);
  assert.equal(fakeImage.data.error.code, "upload_error");

  // FR-09: oversized upload is rejected.
  const oversized = await createListing(defaultFields, [
    { buffer: Buffer.concat([PNG_1X1, Buffer.alloc(5 * 1024 * 1024)]), type: "image/png", name: "big.png" },
  ]);
  assert.equal(oversized.status, 413);
  assert.equal(oversized.data.error.code, "upload_error");
});

test("create listing produces published card with photo, price label and hidden contact details", async () => {
  const created = await createListing();
  assert.equal(created.status, 201);

  const listing = created.data.listing;
  assert.equal(listing.neighborhood, "Goma");
  assert.equal(listing.propertyType, "Studio");
  assert.equal(listing.dailyPriceUsd, 45);
  assert.equal(listing.acceptsLongStay, true);
  assert.equal(listing.priceLabel, "from $45");
  assert.equal(listing.publicationStatus, "published");
  assert.equal(listing.availability, "available");
  assert.equal(listing.photos.length, 1);
  assert.match(listing.photos[0].url, /^\/uploads\/[0-9a-f-]+\.png$/);
  assert.equal(listing.owner.displayName, "Owner One");
  assert.equal(listing.owner.email, undefined);

  // Uploaded photo is served with nosniff.
  const photoResponse = await fetch(`${baseUrl}${listing.photos[0].url}`);
  assert.equal(photoResponse.status, 200);
  assert.equal(photoResponse.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await photoResponse.arrayBuffer()), PNG_1X1);

  // Public card and details endpoint.
  const list = await request(baseUrl, "/api/listings");
  assert.equal(list.status, 200);
  assert.ok(list.data.listings.some((l) => l.id === listing.id));

  const details = await request(baseUrl, `/api/listings/${listing.id}`);
  assert.equal(details.status, 200);
  assert.equal(details.data.listing.description, "Bright studio near the lake");
  assert.equal(details.data.listing.photos.length, 1);
});

test("long-stay-only listing shows the BR-05 notice and combined filters work", async () => {
  const longStay = await createListing({
    neighborhood: "Birere",
    propertyType: "Family House",
    acceptsLongStay: "true",
    description: "Negotiable long-term family house",
  });
  assert.equal(longStay.status, 201);
  const listing = longStay.data.listing;
  assert.equal(listing.dailyPriceUsd, null);
  assert.equal(listing.priceLabel, "Long stay: ask the owner");

  const dailyOnly = await request(baseUrl, "/api/listings?offer=daily&neighborhood=Birere");
  assert.equal(dailyOnly.status, 200);
  assert.ok(!dailyOnly.data.listings.some((l) => l.id === listing.id));

  const longStayOnly = await request(
    baseUrl,
    "/api/listings?offer=long_stay&neighborhood=birere&propertyType=Family%20House",
  );
  assert.equal(longStayOnly.status, 200);
  assert.ok(longStayOnly.data.listings.some((l) => l.id === listing.id));

  // FR-18: empty filter result.
  const none = await request(baseUrl, "/api/listings?neighborhood=NoSuchPlace&availability=taken");
  assert.equal(none.status, 200);
  assert.equal(none.data.count, 0);
  assert.deepEqual(none.data.listings, []);

  const badFilter = await request(baseUrl, "/api/listings?availability=unknown");
  assert.equal(badFilter.status, 400);
});

test("BR-01 ownership, FR-10 edit, FR-11 availability and FR-13 owner list with unread count", async () => {
  const created = await createListing({
    neighborhood: "Karisimbi",
    propertyType: "One Room Apartment",
    dailyPriceUsd: "60",
    acceptsLongStay: "false",
  });
  assert.equal(created.status, 201);
  const id = created.data.listing.id;

  // Another owner cannot edit or change availability.
  const forbiddenEdit = await request(baseUrl, `/api/listings/${id}`, {
    method: "PUT",
    token: otherOwner.token,
    body: { dailyPriceUsd: "10" },
  });
  assert.equal(forbiddenEdit.status, 403);

  const forbiddenAvailability = await request(baseUrl, `/api/listings/${id}/availability`, {
    method: "PATCH",
    token: otherOwner.token,
    body: { availability: "taken" },
  });
  assert.equal(forbiddenAvailability.status, 403);

  // Owner edits listing (partial body merges with existing values).
  const edited = await request(baseUrl, `/api/listings/${id}`, {
    method: "PUT",
    token: owner.token,
    body: { dailyPriceUsd: "75", description: "Updated description" },
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.listing.dailyPriceUsd, 75);
  assert.equal(edited.data.listing.priceLabel, "from $75");
  assert.equal(edited.data.listing.description, "Updated description");
  assert.equal(edited.data.listing.propertyType, "One Room Apartment");

  // An edit that removes the only offer is refused (BR-03).
  const invalidEdit = await request(baseUrl, `/api/listings/${id}`, {
    method: "PUT",
    token: owner.token,
    body: { dailyPriceUsd: null, acceptsLongStay: false },
  });
  assert.equal(invalidEdit.status, 400);

  // Add an unread message from a seeker to verify FR-13 count.
  const seeker = await registerUser(baseUrl, "Seeker One");
  const { rows: convRows } = await pool.query(
    "INSERT INTO conversations (listing_id, seeker_id) VALUES ($1, $2) RETURNING id",
    [id, seeker.id],
  );
  await pool.query(
    "INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, 'Is this still available?')",
    [convRows[0].id, seeker.id],
  );

  const ownListings = await request(baseUrl, "/api/owner/listings", { token: owner.token });
  assert.equal(ownListings.status, 200);
  const own = ownListings.data.listings.find((l) => l.id === id);
  assert.ok(own);
  assert.equal(own.publicationStatus, "published");
  assert.equal(own.availability, "available");
  assert.equal(own.unreadMessageCount, 1);

  // Mark taken: still visible publicly (BR-07) but flagged taken.
  const taken = await request(baseUrl, `/api/listings/${id}/availability`, {
    method: "PATCH",
    token: owner.token,
    body: { availability: "taken" },
  });
  assert.equal(taken.status, 200);
  assert.equal(taken.data.listing.availability, "taken");

  const takenCards = await request(baseUrl, "/api/listings?availability=taken");
  assert.ok(takenCards.data.listings.some((l) => l.id === id && l.availability === "taken"));
});

test("photo removal and replacement keeps at least one photo", async () => {
  const created = await createListing(
    { ...defaultFields, neighborhood: "Mabanga" },
    [
      { buffer: PNG_1X1, type: "image/png", name: "one.png" },
      { buffer: PNG_1X1, type: "image/png", name: "two.png" },
    ],
  );
  assert.equal(created.status, 201);
  const id = created.data.listing.id;
  const [first, second] = created.data.listing.photos;

  const removed = await request(baseUrl, `/api/listings/${id}`, {
    method: "PUT",
    token: owner.token,
    body: photoForm(
      { removePhotoIds: JSON.stringify([first.id]) },
      [{ buffer: PNG_1X1, type: "image/png", name: "three.png" }],
    ),
  });
  assert.equal(removed.status, 200);
  assert.equal(removed.data.listing.photos.length, 2);
  assert.ok(removed.data.listing.photos.some((p) => p.id === second.id));
  assert.ok(!removed.data.listing.photos.some((p) => p.id === first.id));

  // Old file removed from disk.
  const oldFilename = first.url.split("/").pop();
  const oldFile = await fetch(`${baseUrl}/uploads/${oldFilename}`);
  assert.equal(oldFile.status, 404);

  const removeAll = await request(baseUrl, `/api/listings/${id}`, {
    method: "PUT",
    token: owner.token,
    body: { removePhotoIds: removed.data.listing.photos.map((p) => p.id) },
  });
  assert.equal(removeAll.status, 400);
});

test("admin may modify another owner's listing; suspended owner listings are hidden (BR-14)", async () => {
  const created = await createListing({ ...defaultFields, neighborhood: "Lac" });
  assert.equal(created.status, 201);
  const id = created.data.listing.id;

  // Create an admin-only account directly for the moderation check.
  const email = `kwetu-admin-${Date.now()}@example.com`;
  const { rows: statusRows } = await pool.query("SELECT id FROM account_statuses WHERE code = 'active'");
  const { rows: userRows } = await pool.query(
    `INSERT INTO users (display_name, email, password_hash, account_status_id)
     VALUES ('Admin', $1, 'unused', $2) RETURNING id`,
    [email, statusRows[0].id],
  );
  const adminId = Number(userRows[0].id);
  createdUserIds.push(adminId);
  const { rows: roleRows } = await pool.query("SELECT id FROM roles WHERE name = 'admin'");
  await pool.query("INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)", [adminId, roleRows[0].id]);

  // Token for the admin user via the same session helper.
  const { createSession } = await import("../src/auth.js");
  const adminToken = await createSession({ id: adminId, roles: ["admin"] });

  const adminEdit = await request(baseUrl, `/api/listings/${id}`, {
    method: "PUT",
    token: adminToken,
    body: { description: "Reviewed by admin" },
  });
  assert.equal(adminEdit.status, 200);
  assert.equal(adminEdit.data.listing.description, "Reviewed by admin");

  // Suspend the owner: their listings disappear from the public browse (BR-14).
  const { rows: suspendedRows } = await pool.query(
    "SELECT id FROM account_statuses WHERE code = 'suspended'",
  );
  await pool.query("UPDATE users SET account_status_id = $1 WHERE id = $2", [suspendedRows[0].id, owner.id]);

  const publicList = await request(baseUrl, "/api/listings?neighborhood=Lac");
  assert.ok(!publicList.data.listings.some((l) => l.id === id));

  // Restore owner so other tests are unaffected.
  await pool.query("UPDATE users SET account_status_id = $1 WHERE id = $2", [statusRows[0].id, owner.id]);
});

test("DELETE archives a listing instead of destroying conversation history", async () => {
  const created = await createListing({ ...defaultFields, neighborhood: "Tunu" });
  assert.equal(created.status, 201);
  const id = created.data.listing.id;

  const seeker = await registerUser(baseUrl, "Seeker Two");
  const { rows: convRows } = await pool.query(
    "INSERT INTO conversations (listing_id, seeker_id) VALUES ($1, $2) RETURNING id",
    [id, seeker.id],
  );
  await pool.query(
    "INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, 'Hello')",
    [convRows[0].id, seeker.id],
  );

  const deleted = await request(baseUrl, `/api/listings/${id}`, {
    method: "DELETE",
    token: owner.token,
  });
  assert.equal(deleted.status, 204);

  const publicList = await request(baseUrl, "/api/listings?neighborhood=Tunu");
  assert.ok(!publicList.data.listings.some((l) => l.id === id));

  const ownListings = await request(baseUrl, "/api/owner/listings", { token: owner.token });
  const archived = ownListings.data.listings.find((l) => l.id === id);
  assert.equal(archived.publicationStatus, "archived");

  const messages = await pool.query("SELECT count(*)::int AS count FROM messages WHERE conversation_id = $1", [
    convRows[0].id,
  ]);
  assert.equal(messages.rows[0].count, 1);
});
