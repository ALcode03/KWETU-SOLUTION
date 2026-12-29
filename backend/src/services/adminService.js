import { pool, withTransaction } from "../db/pool.js";
import { HttpError } from "../errors.js";
import * as refRepo from "../repositories/referenceRepository.js";
import * as listingRepo from "../repositories/listingRepository.js";
import * as modRepo from "../repositories/moderationRepository.js";
import { revokeAllSessionsForUser } from "../repositories/sessionRepository.js";
import { parsePositiveId } from "../validation/common.js";
import { validateModerationReason } from "../validation/moderation.js";
import {
  formatAccount,
  formatAction,
  formatAdminListing,
} from "./formatters.js";

export async function listAllListings() {
  const rows = await modRepo.listAdminListingRows(pool);
  const listings = rows.map(formatAdminListing);
  return { listings, count: listings.length };
}

export async function getListingById(idRaw) {
  const id = parsePositiveId(idRaw, "id");
  const row = await modRepo.findAdminListingRow(pool, id);
  if (!row) {
    throw new HttpError(404, "not_found", "Listing not found.");
  }

  const photoRows = await listingRepo.listListingPhotos(pool, id);
  const listing = {
    ...formatAdminListing(row),
    photos: photoRows.map((photo) => ({
      id: Number(photo.id),
      url: photo.image_url,
      position: photo.position,
    })),
  };
  const actions = (await modRepo.findModerationActions(pool, { listingId: id })).map(formatAction);

  return { listing, moderationActions: actions };
}

export async function listAllAccounts() {
  const rows = await modRepo.findAccountRows(pool);
  const accounts = rows.map(formatAccount);
  return { accounts, count: accounts.length };
}

export async function getAccountById(idRaw) {
  const id = parsePositiveId(idRaw, "id");
  const rows = await modRepo.findAccountRows(pool, id);
  if (!rows[0]) {
    throw new HttpError(404, "not_found", "Account not found.");
  }

  const listingRows = await modRepo.listListingsByOwner(pool, id);
  const actions = (await modRepo.findModerationActions(pool, { targetUserId: id })).map(formatAction);

  return {
    account: {
      ...formatAccount(rows[0]),
      listings: listingRows.map(formatAdminListing),
    },
    moderationActions: actions,
  };
}

export async function unpublishListing(adminUser, idRaw, reasonInput) {
  const id = parsePositiveId(idRaw, "id");
  const reason = validateModerationReason(reasonInput);

  return withTransaction(async (client) => {
    const target = await modRepo.findListingOwner(client, id);
    if (!target) {
      throw new HttpError(404, "not_found", "Listing not found.");
    }

    const archivedId = await refRepo.getStatusId(client, "publication_statuses", "archived");
    const actionTypeId = await refRepo.getStatusId(client, "moderation_action_types", "unpublish");

    await listingRepo.updateListingStatusColumn(client, id, "publication_status_id", archivedId);

    // BR-13: every administrator action records the reason, actor, target and date.
    const actionId = await modRepo.insertModerationAction(client, {
      adminId: adminUser.id,
      targetUserId: target.owner_id,
      listingId: id,
      actionTypeId,
      reason,
    });

    const updatedRow = await modRepo.findAdminListingRow(client, id);
    const [action] = (await modRepo.findModerationActions(client, { actionId })).map(formatAction);

    return { listing: formatAdminListing(updatedRow), action };
  });
}

export async function suspendAccount(adminUser, idRaw, reasonInput) {
  const id = parsePositiveId(idRaw, "id");
  const reason = validateModerationReason(reasonInput);

  if (Number(adminUser.id) === id) {
    throw new HttpError(403, "forbidden", "An administrator cannot suspend their own account.");
  }

  return withTransaction(async (client) => {
    const target = await modRepo.findAccountStatusRow(client, id);
    if (!target) {
      throw new HttpError(404, "not_found", "Account not found.");
    }

    const suspendedId = await refRepo.getStatusId(client, "account_statuses", "suspended");
    const actionTypeId = await refRepo.getStatusId(client, "moderation_action_types", "suspend");

    await modRepo.updateUserAccountStatus(client, id, suspendedId);
    // BR-14: already-issued sessions must stop working immediately too.
    await revokeAllSessionsForUser(client, id);

    const actionId = await modRepo.insertModerationAction(client, {
      adminId: adminUser.id,
      targetUserId: id,
      listingId: null,
      actionTypeId,
      reason,
    });

    const accountRows = await modRepo.findAccountRows(client, id);
    const [action] = (await modRepo.findModerationActions(client, { actionId })).map(formatAction);

    return { account: formatAccount(accountRows[0]), action };
  });
}

export async function listMyModerationActions(userId) {
  const rows = await modRepo.findModerationActions(pool, { targetUserId: Number(userId) });
  const moderationActions = rows.map(formatAction);
  return { moderationActions, count: moderationActions.length };
}
