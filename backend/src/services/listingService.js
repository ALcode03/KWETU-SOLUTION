import { config } from "../config/env.js";
import { pool, withTransaction } from "../db/pool.js";
import { HttpError } from "../errors.js";
import * as refRepo from "../repositories/referenceRepository.js";
import * as listingRepo from "../repositories/listingRepository.js";
import {
  mergeListingFieldsForUpdate,
  parseRemovePhotoIds,
  validateAvailability,
  validateListingFields,
  validateListingFilters,
} from "../validation/listing.js";
import { formatListing } from "./formatters.js";
import {
  deletePhotos,
  photoFilenameFromUrl,
  photoUploadHelpText,
  savePhotos,
  validatePhotoBuffers,
} from "./uploadService.js";

function canModifyListing(user, row) {
  return Boolean(user) && (user.roles.includes("admin") || Number(row.owner_id) === Number(user.id));
}

function parseListingId(raw, field = "id") {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, "validation_error", "Invalid listing ID.", [
      { field, message: "Listing ID must be a positive integer." },
    ]);
  }
  return id;
}

async function fetchFormattedListing(executor, id, extra = {}) {
  const row = await listingRepo.fetchListingRow(executor, id);
  if (!row) return null;
  const photos = await listingRepo.fetchPhotos(executor, [Number(id)]);
  return formatListing(row, photos.get(Number(id)) || [], extra);
}

async function getPropertyTypeOrThrow(client, fields) {
  const row = await refRepo.findPropertyType(client, fields);
  if (!row) {
    throw new HttpError(400, "validation_error", "Invalid property type.", [
      {
        field: "propertyType",
        message:
          "Choose a property type from the fixed list (Studio, One Room Apartment, Two Bedroom Apartment, Family House).",
      },
    ]);
  }
  return row;
}

async function getOwnedListingOrThrow(client, id, user) {
  const row = await listingRepo.fetchListingRow(client, id);
  if (!row) {
    throw new HttpError(404, "not_found", "Listing not found.");
  }
  if (!canModifyListing(user, row)) {
    throw new HttpError(403, "forbidden", "Only the owner or an administrator can modify this listing.");
  }
  return row;
}

export async function listNeighborhoods() {
  const rows = await refRepo.listNeighborhoods(pool);
  return { neighborhoods: rows.map((row) => ({ id: Number(row.id), name: row.name })) };
}

export async function listPropertyTypes() {
  const rows = await refRepo.listPropertyTypes(pool);
  return { propertyTypes: rows.map((row) => ({ id: Number(row.id), name: row.name })) };
}

// FR-14/15/18, BR-06/BR-14: only published listings from active owners are public.
export async function listPublicListings(queryParams = {}) {
  const filters = validateListingFilters(queryParams);
  const rows = await listingRepo.listPublicListings(pool, filters);
  const photoMap = await listingRepo.fetchPhotos(pool, rows.map((row) => Number(row.id)));
  const listings = rows.map((row) => formatListing(row, photoMap.get(Number(row.id)) || []));
  return { listings, count: listings.length };
}

export async function getListingDetail(idRaw, user = null) {
  const id = parseListingId(idRaw);
  const row = await listingRepo.fetchListingRow(pool, id);

  if (!row) {
    throw new HttpError(404, "not_found", "Listing not found.");
  }

  const isPublic = row.publication_status_code === "published" && row.owner_account_status === "active";

  // Do not reveal existence of drafts/archived listings to non-owners (BR-11/NFR-05).
  if (!isPublic && !canModifyListing(user, row)) {
    throw new HttpError(404, "not_found", "Listing not found.");
  }

  const extra = {};
  if (user && canModifyListing(user, row)) {
    extra.moderationActions = await listingRepo.listListingModerationActions(pool, id);
  }

  const listing = await fetchFormattedListing(pool, id, extra);
  return { listing };
}

export async function listOwnerListings(user) {
  const rows = await listingRepo.listOwnerListings(pool, user.id);
  const photoMap = await listingRepo.fetchPhotos(pool, rows.map((row) => Number(row.id)));
  const listings = rows.map((row) =>
    formatListing(row, photoMap.get(Number(row.id)) || [], {
      unreadMessageCount: row.unread_message_count,
    }),
  );
  return { listings, count: listings.length };
}

export async function createListing(user, body, files = []) {
  const details = [];
  let fields;

  try {
    fields = validateListingFields(body);
  } catch (error) {
    details.push(...(error.details || [{ field: "form", message: error.message }]));
  }

  let errorCode = "validation_error";

  if (files.length === 0) {
    details.push({
      field: "photos",
      message: `Upload at least one photo (${photoUploadHelpText}).`,
    });
  } else {
    try {
      validatePhotoBuffers(files);
    } catch (error) {
      errorCode = error.publicCode || "upload_error";
      details.push(...(error.details || [{ field: "photos", message: error.message }]));
    }
  }

  if (details.length > 0) {
    throw new HttpError(400, errorCode, "Invalid listing details.", details);
  }

  let savedFiles = [];

  try {
    const listing = await withTransaction(async (client) => {
      const propertyType = await getPropertyTypeOrThrow(client, fields);
      const neighborhood = await refRepo.upsertNeighborhood(client, fields.neighborhood);
      const publishedStatusId = await refRepo.getStatusId(client, "publication_statuses", "published");
      const availableStatusId = await refRepo.getStatusId(client, "availability_statuses", "available");

      savedFiles = await savePhotos(files);

      const listingId = await listingRepo.insertListing(client, {
        ownerId: user.id,
        neighborhoodId: neighborhood.id,
        propertyTypeId: propertyType.id,
        publishedStatusId,
        availableStatusId,
        description: fields.description,
        dailyPriceUsd: fields.dailyPriceUsd,
        acceptsLongStay: fields.acceptsLongStay,
      });

      await listingRepo.insertListingPhotos(client, listingId, savedFiles, 0);
      return fetchFormattedListing(client, listingId);
    });

    // D-03 default: publish immediately; administrator can unpublish with a reason.
    return { listing };
  } catch (error) {
    await deletePhotos(savedFiles.map((file) => file.filename));
    throw error;
  }
}

export async function updateListing(user, idRaw, body = {}, files = []) {
  const id = parseListingId(idRaw);
  validatePhotoBuffers(files);
  const removePhotoIds = parseRemovePhotoIds(body?.removePhotoIds);

  let savedFiles = [];
  let deletedFilenames = [];

  try {
    const listing = await withTransaction(async (client) => {
      const existing = await getOwnedListingOrThrow(client, id, user);
      const photoRows = await listingRepo.listListingPhotos(client, id);

      const remainingPhotos = photoRows.filter((photo) => !removePhotoIds.includes(Number(photo.id)));

      if (remainingPhotos.length + files.length < 1) {
        throw new HttpError(400, "validation_error", "A listing must have at least one photo.", [
          { field: "photos", message: "Keep or upload at least one photo." },
        ]);
      }

      if (remainingPhotos.length + files.length > config.maxPhotosPerListing) {
        throw new HttpError(400, "validation_error", "Too many photos.", [
          { field: "photos", message: `A listing can have at most ${config.maxPhotosPerListing} photos.` },
        ]);
      }

      const merged = mergeListingFieldsForUpdate(body, existing);
      const fields = validateListingFields(merged);
      const propertyType = await getPropertyTypeOrThrow(client, fields);
      const neighborhood = await refRepo.upsertNeighborhood(client, fields.neighborhood);

      savedFiles = await savePhotos(files);

      await listingRepo.updateListingFields(client, id, {
        neighborhoodId: neighborhood.id,
        propertyTypeId: propertyType.id,
        description: fields.description,
        dailyPriceUsd: fields.dailyPriceUsd,
        acceptsLongStay: fields.acceptsLongStay,
      });

      if (removePhotoIds.length > 0) {
        const toRemove = photoRows.filter((photo) => removePhotoIds.includes(Number(photo.id)));
        deletedFilenames = toRemove
          .map((photo) => photoFilenameFromUrl(photo.image_url))
          .filter(Boolean);
        await listingRepo.deleteListingPhotosByIds(client, id, removePhotoIds);
      }

      const maxPosition = remainingPhotos.reduce(
        (max, photo) => Math.max(max, Number(photo.position)),
        0,
      );
      await listingRepo.insertListingPhotos(client, id, savedFiles, maxPosition);

      return fetchFormattedListing(client, id);
    });

    // Only delete old photo files after the transaction commits.
    await deletePhotos(deletedFilenames);
    return { listing };
  } catch (error) {
    await deletePhotos(savedFiles.map((file) => file.filename));
    throw error;
  }
}

export async function setAvailability(user, idRaw, availabilityValue) {
  const id = parseListingId(idRaw);
  const availability = validateAvailability(availabilityValue);

  const listing = await withTransaction(async (client) => {
    await getOwnedListingOrThrow(client, id, user);
    const statusId = await refRepo.getStatusId(client, "availability_statuses", availability);
    await listingRepo.updateListingStatusColumn(client, id, "availability_status_id", statusId);
    return fetchFormattedListing(client, id);
  });

  return { listing };
}

// BR-01: archive instead of hard-deleting so existing conversations stay readable.
export async function archiveListing(user, idRaw) {
  const id = parseListingId(idRaw);

  await withTransaction(async (client) => {
    await getOwnedListingOrThrow(client, id, user);
    const archivedStatusId = await refRepo.getStatusId(client, "publication_statuses", "archived");
    await listingRepo.updateListingStatusColumn(client, id, "publication_status_id", archivedStatusId);
  });
}
