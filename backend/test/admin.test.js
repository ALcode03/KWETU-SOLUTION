import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanupCreatedUsers,
  photoForm,
  pool,
  promoteToAdmin,
  registerUser,
  request,
  runMigrations,
  startTestServer,
} from "../test-utils/helpers.js";

let app;
let baseUrl;
let admin;
let owner;
let seeker;

async function createListing(user, neighborhood = "Moderation") {
  const response = await request(baseUrl, "/api/listings", {
    method: "POST",
    token: user.token,
    body: photoForm({
      neighborhood,
      propertyType: "Studio",
      dailyPriceUsd: "40",
      acceptsLongStay: "false",
      description: "Listing for moderation tests",
    }),
  });
  assert.equal(response.status, 201, JSON.stringify(response.data));
  return response.data.listing;
}

before(async () => {
  runMigrations();
  app = await startTestServer();
  baseUrl = app.baseUrl;
  admin = await registerUser(baseUrl, "Moderation Admin");
  await promoteToAdmin(admin.id);
  owner = await registerUser(baseUrl, "Moderation Owner");
  seeker = await registerUser(baseUrl, "Moderation Seeker");
});

after(async () => {
  await cleanupCreatedUsers();
  await app?.close();
});

test("FR-33: only administrators can see all listings and accounts", async () => {
  const listing = await createListing(owner, "AdminView");

  const anonymous = await request(baseUrl, "/api/admin/listings");
  assert.equal(anonymous.status, 401);

  const nonAdmin = await request(baseUrl, "/api/admin/listings", { token: owner.token });
  assert.equal(nonAdmin.status, 403);

  const accountsForbidden = await request(baseUrl, "/api/admin/accounts", { token: seeker.token });
  assert.equal(accountsForbidden.status, 403);

  const allListings = await request(baseUrl, "/api/admin/listings", { token: admin.token });
  assert.equal(allListings.status, 200);
  const found = allListings.data.listings.find((item) => item.id === listing.id);
  assert.ok(found);
  assert.equal(found.owner.id, owner.id);
  assert.equal(found.owner.email, owner.email);
  assert.equal(found.publicationStatus, "published");
  assert.equal(found.photoCount, 1);

  const oneListing = await request(baseUrl, `/api/admin/listings/${listing.id}`, { token: admin.token });
  assert.equal(oneListing.status, 200);
  assert.equal(oneListing.data.listing.photos.length, 1);
  assert.deepEqual(oneListing.data.moderationActions, []);

  const allAccounts = await request(baseUrl, "/api/admin/accounts", { token: admin.token });
  assert.equal(allAccounts.status, 200);
  const ownerAccount = allAccounts.data.accounts.find((item) => item.id === owner.id);
  assert.ok(ownerAccount);
  assert.ok(ownerAccount.roles.includes("owner"));
  assert.equal(ownerAccount.listingCount, 1);

  const oneAccount = await request(baseUrl, `/api/admin/accounts/${owner.id}`, { token: admin.token });
  assert.equal(oneAccount.status, 200);
  assert.equal(oneAccount.data.account.listings.length, 1);
  assert.equal(oneAccount.data.account.listings[0].id, listing.id);

  const missing = await request(baseUrl, "/api/admin/listings/9999999", { token: admin.token });
  assert.equal(missing.status, 404);
  const badId = await request(baseUrl, "/api/admin/accounts/abc", { token: admin.token });
  assert.equal(badId.status, 400);
});

test("FR-34/BR-13: unpublish requires a reason, hides the listing and lets the owner read the reason", async () => {
  const listing = await createListing(owner, "Unpublish");
  const { data: { conversation } } = await request(baseUrl, "/api/conversations", {
    method: "POST",
    token: seeker.token,
    body: { listingId: listing.id },
  });
  await request(baseUrl, `/api/conversations/${conversation.id}/messages`, {
    method: "POST",
    token: seeker.token,
    body: { body: "Question before unpublish" },
  });

  const missingReason = await request(baseUrl, `/api/admin/listings/${listing.id}/unpublish`, {
    method: "POST",
    token: admin.token,
    body: { reason: "   " },
  });
  assert.equal(missingReason.status, 400);
  assert.equal(missingReason.data.error.details[0].field, "reason");

  const notAdmin = await request(baseUrl, `/api/admin/listings/${listing.id}/unpublish`, {
    method: "POST",
    token: owner.token,
    body: { reason: "Attempt by owner" },
  });
  assert.equal(notAdmin.status, 403);

  const reason = "Incorrect information in the description";
  const result = await request(baseUrl, `/api/admin/listings/${listing.id}/unpublish`, {
    method: "POST",
    token: admin.token,
    body: { reason },
  });
  assert.equal(result.status, 200);
  assert.equal(result.data.listing.publicationStatus, "archived");
  assert.equal(result.data.action.actionType, "unpublish");
  assert.equal(result.data.action.reason, reason);
  assert.equal(result.data.action.listing.id, listing.id);
  assert.ok(result.data.action.createdAt);

  const publicList = await request(baseUrl, "/api/listings");
  assert.equal(publicList.data.listings.some((item) => item.id === listing.id), false);

  const publicDetail = await request(baseUrl, `/api/listings/${listing.id}`);
  assert.equal(publicDetail.status, 404);

  const ownerDetail = await request(baseUrl, `/api/listings/${listing.id}`, { token: owner.token });
  assert.equal(ownerDetail.status, 200);
  assert.equal(ownerDetail.data.listing.publicationStatus, "archived");
  assert.equal(ownerDetail.data.listing.moderationActions[0].reason, reason);
  assert.ok(ownerDetail.data.listing.moderationActions[0].createdAt);

  const myActions = await request(baseUrl, "/api/me/moderation-actions", { token: owner.token });
  assert.equal(myActions.status, 200);
  assert.ok(myActions.data.moderationActions.some((action) => action.reason === reason));

  // FR-30: existing conversation stays readable after the listing is unpublished.
  const existing = await request(baseUrl, `/api/conversations/${conversation.id}`, {
    token: seeker.token,
  });
  assert.equal(existing.status, 200);
  assert.equal(existing.data.messages[0].body, "Question before unpublish");

  const adminDetail = await request(baseUrl, `/api/admin/listings/${listing.id}`, { token: admin.token });
  assert.equal(adminDetail.data.moderationActions[0].actionType, "unpublish");
  assert.equal(adminDetail.data.moderationActions[0].reason, reason);
});

test("FR-34/BR-13/BR-14: suspend revokes sessions, hides listings and records a readable reason", async () => {
  const listing = await createListing(owner, "SuspendedOwner");
  const reason = "Repeated suspicious listings";

  const missingReason = await request(baseUrl, `/api/admin/accounts/${owner.id}/suspend`, {
    method: "POST",
    token: admin.token,
    body: {},
  });
  assert.equal(missingReason.status, 400);

  const selfSuspend = await request(baseUrl, `/api/admin/accounts/${admin.id}/suspend`, {
    method: "POST",
    token: admin.token,
    body: { reason },
  });
  assert.equal(selfSuspend.status, 403);

  const result = await request(baseUrl, `/api/admin/accounts/${owner.id}/suspend`, {
    method: "POST",
    token: admin.token,
    body: { reason },
  });
  assert.equal(result.status, 200);
  assert.equal(result.data.account.accountStatus, "suspended");
  assert.equal(result.data.action.actionType, "suspend");
  assert.equal(result.data.action.reason, reason);
  assert.ok(result.data.action.createdAt);

  // BR-14: existing tokens stop working and login is refused.
  const revoked = await request(baseUrl, "/api/owner/listings", { token: owner.token });
  assert.equal(revoked.status, 401);
  assert.equal(revoked.data.error.code, "unauthorized");

  const login = await request(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: owner.email, password: "securePassword123" },
  });
  assert.equal(login.status, 403);

  // BR-14: listings of the suspended owner are hidden from the public but visible to admin.
  const publicList = await request(baseUrl, "/api/listings");
  assert.equal(publicList.data.listings.some((item) => item.id === listing.id), false);
  const publicDetail = await request(baseUrl, `/api/listings/${listing.id}`);
  assert.equal(publicDetail.status, 404);

  const adminList = await request(baseUrl, "/api/admin/listings", { token: admin.token });
  assert.equal(adminList.data.listings.some((item) => item.id === listing.id), true);
  const adminAccount = await request(baseUrl, `/api/admin/accounts/${owner.id}`, { token: admin.token });
  assert.equal(adminAccount.data.account.accountStatus, "suspended");
  assert.ok(adminAccount.data.moderationActions.some((action) => action.reason === reason));

  // A fresh session still lets the affected user read the recorded reason (BR-13).
  const { rows: activeStatus } = await pool.query("SELECT id FROM account_statuses WHERE code = 'active'");
  await pool.query("UPDATE users SET account_status_id = $1 WHERE id = $2", [activeStatus[0].id, owner.id]);
  const freshLogin = await request(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: owner.email, password: "securePassword123" },
  });
  assert.equal(freshLogin.status, 200);
  const ownerActions = await request(baseUrl, "/api/me/moderation-actions", {
    token: freshLogin.data.token,
  });
  assert.ok(ownerActions.data.moderationActions.some((action) => action.reason === reason));
});
