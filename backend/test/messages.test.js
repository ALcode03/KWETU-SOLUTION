import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  cleanupCreatedUsers,
  photoForm,
  pool,
  registerUser,
  request,
  runMigrations,
  startTestServer,
} from "../test-utils/helpers.js";

let app;
let baseUrl;
let owner;
let seeker;
let stranger;

async function createListing(user, neighborhood = "Messaging") {
  const response = await request(baseUrl, "/api/listings", {
    method: "POST",
    token: user.token,
    body: photoForm({
      neighborhood,
      propertyType: "Studio",
      dailyPriceUsd: "40",
      acceptsLongStay: "false",
      description: "Listing for messaging tests",
    }),
  });
  assert.equal(response.status, 201, JSON.stringify(response.data));
  return response.data.listing;
}

async function setAvailability(listingId, code) {
  const { rows } = await pool.query("SELECT id FROM availability_statuses WHERE code = $1", [code]);
  await pool.query("UPDATE listings SET availability_status_id = $1 WHERE id = $2", [rows[0].id, listingId]);
}

async function setPublication(listingId, code) {
  const { rows } = await pool.query("SELECT id FROM publication_statuses WHERE code = $1", [code]);
  await pool.query("UPDATE listings SET publication_status_id = $1 WHERE id = $2", [rows[0].id, listingId]);
}

before(async () => {
  runMigrations();
  app = await startTestServer();
  baseUrl = app.baseUrl;
  owner = await registerUser(baseUrl, "Message Owner");
  seeker = await registerUser(baseUrl, "Message Seeker");
  stranger = await registerUser(baseUrl, "Message Stranger");
});

after(async () => {
  await cleanupCreatedUsers();
  await app?.close();
});

test("BR-11/BR-09: only logged-in non-owners can start a conversation", async () => {
  const listing = await createListing(owner, "AuthCheck");

  const anonymous = await request(baseUrl, "/api/conversations", {
    method: "POST",
    body: { listingId: listing.id },
  });
  assert.equal(anonymous.status, 401);

  const ownListing = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: owner.token,
    body: { listingId: listing.id },
  });
  assert.equal(ownListing.status, 403);

  const missing = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: seeker.token,
    body: { listingId: 9999999 },
  });
  assert.equal(missing.status, 404);

  const badId = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: seeker.token,
    body: { listingId: "abc" },
  });
  assert.equal(badId.status, 400);
});

test("BR-08/FR-25: contacting again opens the existing conversation", async () => {
  const listing = await createListing(owner, "Reopen");

  const first = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: seeker.token,
    body: { listingId: listing.id },
  });
  assert.equal(first.status, 201);
  assert.equal(first.data.conversation.listing.id, listing.id);
  assert.equal(first.data.conversation.otherParticipant.displayName, "Message Owner");
  assert.equal(first.data.conversation.unreadCount, 0);

  const second = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: seeker.token,
    body: { listingId: listing.id },
  });
  assert.equal(second.status, 200);
  assert.equal(second.data.conversation.id, first.data.conversation.id);

  const { rows } = await pool.query(
    "SELECT count(*)::int AS count FROM conversations WHERE listing_id = $1 AND seeker_id = $2",
    [listing.id, seeker.id],
  );
  assert.equal(rows[0].count, 1);
});

test("FR-26/NFR-05: both parties exchange ordered messages and outsiders cannot read them", async () => {
  const listing = await createListing(owner, "Exchange");
  const { data: { conversation } } = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: seeker.token,
    body: { listingId: listing.id },
  });
  const conversationId = conversation.id;

  const badBody = await request(baseUrl, `/api/conversations/${conversationId}/messages`, {
    method: "POST",
    token: seeker.token,
    body: { body: "   " },
  });
  assert.equal(badBody.status, 400);
  assert.equal(badBody.data.error.details[0].field, "body");

  const badUuid = await request(baseUrl, `/api/conversations/${conversationId}/messages`, {
    method: "POST",
    token: seeker.token,
    body: { body: "Hello", clientMessageId: "not-a-uuid" },
  });
  assert.equal(badUuid.status, 400);

  const first = await request(baseUrl, `/api/conversations/${conversationId}/messages`, {
    method: "POST",
    token: seeker.token,
    body: { body: "Is this still available?" },
  });
  assert.equal(first.status, 201);
  assert.equal(first.data.message.senderId, seeker.id);
  assert.equal(first.data.message.body, "Is this still available?");

  const reply = await request(baseUrl, `/api/conversations/${conversationId}/messages`, {
    method: "POST",
    token: owner.token,
    body: { body: "Yes, it is available." },
  });
  assert.equal(reply.status, 201);
  assert.equal(reply.data.message.senderId, owner.id);

  const outsider = await request(baseUrl, `/api/conversations/${conversationId}`, {
    token: stranger.token,
  });
  assert.equal(outsider.status, 404);

  const outsiderSend = await request(baseUrl, `/api/conversations/${conversationId}/messages`, {
    method: "POST",
    token: stranger.token,
    body: { body: "Intruder" },
  });
  assert.equal(outsiderSend.status, 404);

  const detail = await request(baseUrl, `/api/conversations/${conversationId}`, {
    token: seeker.token,
  });
  assert.equal(detail.status, 200);
  assert.deepEqual(
    detail.data.messages.map((m) => m.body),
    ["Is this still available?", "Yes, it is available."],
  );
  assert.ok(detail.data.messages[0].createdAt <= detail.data.messages[1].createdAt);
  // Opening the conversation marked the owner's reply as read.
  assert.equal(detail.data.conversation.unreadCount, 0);
  assert.ok(detail.data.messages[1].readAt);
});

test("FR-27/US19: inbox shows listing, unread indicator and clears it on read", async () => {
  const listing = await createListing(owner, "Inbox");
  const { data: { conversation } } = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: seeker.token,
    body: { listingId: listing.id },
  });
  const conversationId = conversation.id;

  await request(baseUrl, `/api/conversations/${conversationId}/messages`, {
    method: "POST",
    token: seeker.token,
    body: { body: "Can we agree on the price?" },
  });

  const ownerInbox = await request(baseUrl, "/api/conversations", { token: owner.token });
  assert.equal(ownerInbox.status, 200);
  const item = ownerInbox.data.conversations.find((c) => c.id === conversationId);
  assert.ok(item);
  assert.equal(item.role, "owner");
  assert.equal(item.listing.neighborhood, "Inbox");
  assert.equal(item.listing.primaryPhotoUrl, listing.photos[0].url);
  assert.equal(item.lastMessage.body, "Can we agree on the price?");
  assert.equal(item.unreadCount, 1);
  assert.equal(
    ownerInbox.data.unreadConversationCount,
    ownerInbox.data.conversations.filter((c) => c.unreadCount > 0).length,
  );

  const ownerListings = await request(baseUrl, "/api/owner/listings", { token: owner.token });
  const own = ownerListings.data.listings.find((l) => l.id === listing.id);
  assert.equal(own.unreadMessageCount, 1);

  const opened = await request(baseUrl, `/api/conversations/${conversationId}`, { token: owner.token });
  assert.equal(opened.status, 200);
  assert.equal(opened.data.conversation.unreadCount, 0);

  const afterRead = await request(baseUrl, "/api/conversations", { token: owner.token });
  const afterItem = afterRead.data.conversations.find((c) => c.id === conversationId);
  assert.equal(afterItem.unreadCount, 0);
  assert.equal(
    afterRead.data.unreadConversationCount,
    afterRead.data.conversations.filter((c) => c.unreadCount > 0).length,
  );
});

test("NFR-09: retrying a failed send with the same clientMessageId is idempotent", async () => {
  const listing = await createListing(owner, "Retry");
  const { data: { conversation } } = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: seeker.token,
    body: { listingId: listing.id },
  });
  const conversationId = conversation.id;
  const clientMessageId = randomUUID();

  const first = await request(baseUrl, `/api/conversations/${conversationId}/messages`, {
    method: "POST",
    token: seeker.token,
    body: { body: "Hello again", clientMessageId },
  });
  assert.equal(first.status, 201);
  assert.equal(first.data.replayed, false);
  assert.equal(first.data.message.clientMessageId, clientMessageId);

  const retry = await request(baseUrl, `/api/conversations/${conversationId}/messages`, {
    method: "POST",
    token: seeker.token,
    body: { body: "Hello again", clientMessageId },
  });
  assert.equal(retry.status, 200);
  assert.equal(retry.data.replayed, true);
  assert.equal(retry.data.message.id, first.data.message.id);

  const conflictingRetry = await request(baseUrl, `/api/conversations/${conversationId}/messages`, {
    method: "POST",
    token: seeker.token,
    body: { body: "Different text", clientMessageId },
  });
  assert.equal(conflictingRetry.status, 409);

  const detail = await request(baseUrl, `/api/conversations/${conversationId}`, {
    token: seeker.token,
  });
  assert.equal(detail.data.messages.length, 1);
});

test("FR-30/BR-07: taken, archived or suspended listings block new conversations but keep existing ones readable", async () => {
  const listing = await createListing(owner, "Statuses");
  const { data: { conversation } } = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: seeker.token,
    body: { listingId: listing.id },
  });
  const conversationId = conversation.id;

  await setAvailability(listing.id, "taken");

  const takenStart = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: stranger.token,
    body: { listingId: listing.id },
  });
  assert.equal(takenStart.status, 409);
  assert.equal(takenStart.data.error.details[0].reason, "taken");

  // Existing conversation stays readable and usable (FR-30).
  const existingRead = await request(baseUrl, `/api/conversations/${conversationId}`, {
    token: seeker.token,
  });
  assert.equal(existingRead.status, 200);
  const stillSend = await request(baseUrl, `/api/conversations/${conversationId}/messages`, {
    method: "POST",
    token: seeker.token,
    body: { body: "Following up on our existing conversation" },
  });
  assert.equal(stillSend.status, 201);

  await setPublication(listing.id, "archived");
  const archivedStart = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: stranger.token,
    body: { listingId: listing.id },
  });
  assert.equal(archivedStart.status, 409);
  assert.equal(archivedStart.data.error.details[0].reason, "unavailable");

  const afterArchive = await request(baseUrl, `/api/conversations/${conversationId}`, {
    token: owner.token,
  });
  assert.equal(afterArchive.status, 200);
  assert.ok(afterArchive.data.messages.some((m) => m.body === "Following up on our existing conversation"));

  // Suspended owner: their active listing cannot receive new conversations either.
  const activeListing = await createListing(owner, "SuspendedOwner");
  const { rows: suspendedRows } = await pool.query(
    "SELECT id FROM account_statuses WHERE code = 'suspended'",
  );
  await pool.query("UPDATE users SET account_status_id = $1 WHERE id = $2", [suspendedRows[0].id, owner.id]);
  const suspendedStart = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: stranger.token,
    body: { listingId: activeListing.id },
  });
  assert.equal(suspendedStart.status, 409);
  assert.equal(suspendedStart.data.error.details[0].reason, "unavailable");

  // Restore owner so cleanup and other test files are unaffected.
  const { rows: activeRows } = await pool.query("SELECT id FROM account_statuses WHERE code = 'active'");
  await pool.query("UPDATE users SET account_status_id = $1 WHERE id = $2", [activeRows[0].id, owner.id]);
});
