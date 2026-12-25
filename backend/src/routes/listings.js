import { Router } from "express";
import { config } from "../config.js";
import { getClient, query } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { resolveSession } from "../auth.js";
import {
  deletePhotos,
  photoFilenameFromUrl,
  savePhotos,
  uploadPhotos,
  validatePhotoBuffers,
} from "../uploads.js";
import {
  validateAvailability,
  validateListingFields,
} from "../validation.js";

export const listingsRouter = Router();

const LISTING_COLUMNS = `
  l.id, l.owner_id, l.description, l.daily_price_usd, l.accepts_long_stay,
  l.created_at, l.updated_at,
  n.name AS neighborhood_name,
  pt.name AS property_type_name,
  ps.code AS publication_status_code,
  av.code AS availability_status_code,
  u.display_name AS owner_display_name,
  aus.code AS owner_account_status
`;

const LISTING_FROM = `
  FROM listings l
  JOIN neighborhoods n ON n.id = l.neighborhood_id
  JOIN property_types pt ON pt.id = l.property_type_id
  JOIN publication_statuses ps ON ps.id = l.publication_status_id
  JOIN availability_statuses av ON av.id = l.availability_status_id
  JOIN users u ON u.id = l.owner_id
  JOIN account_statuses aus ON aus.id = u.account_status_id
`;

function formatPriceLabel(dailyPriceUsd) {
  if (dailyPriceUsd === null) return "Long stay: ask the owner";
  const amount = Number(dailyPriceUsd).toFixed(2).replace(/\.00$/, "");
  return `from $${amount}`;
}

function formatListing(row, photos = [], extra = {}) {
  const dailyPriceUsd = row.daily_price_usd === null ? null : Number(row.daily_price_usd);

  return {
    id: Number(row.id),
    neighborhood: row.neighborhood_name,
    propertyType: row.property_type_name,
    description: row.description,
    dailyPriceUsd,
    acceptsLongStay: row.accepts_long_stay,
    // BR-05: card price label.
    priceLabel: formatPriceLabel(dailyPriceUsd),
    publicationStatus: row.publication_status_code,
    availability: row.availability_status_code,
    photos: photos.map((photo) => ({
      id: Number(photo.id),
      url: photo.image_url,
      position: photo.position,
    })),
    ...(row.owner_display_name !== undefined
      ? { owner: { displayName: row.owner_display_name } }
      : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...extra,
  };
}

async function fetchPhotos(execute, listingIds) {
  if (listingIds.length === 0) return new Map();

  const { rows } = await execute(
    `SELECT id, listing_id, image_url, position
       FROM listing_photos
      WHERE listing_id = ANY($1::bigint[])
      ORDER BY listing_id, position, id`,
    [listingIds],
  );

  const byListing = new Map();
  for (const row of rows) {
    const id = Number(row.listing_id);
    if (!byListing.has(id)) byListing.set(id, []);
    byListing.get(id).push(row);
  }
  return byListing;
}

async function fetchListingRow(execute, id) {
  const { rows } = await execute(
    `SELECT ${LISTING_COLUMNS} ${LISTING_FROM} WHERE l.id = $1`,
    [id],
  );
  return rows[0] || null;
}

async function fetchFormattedListing(execute, id, extra = {}) {
  const row = await fetchListingRow(execute, id);
  if (!row) return null;
  const photos = await fetchPhotos(execute, [id]);
  return formatListing(row, photos.get(Number(id)) || [], extra);
}

async function getStatusId(client, table, code) {
  const { rows } = await client.query(`SELECT id FROM ${table} WHERE code = $1`, [code]);
  if (!rows[0]) throw new Error(`Missing '${code}' seed in ${table}.`);
  return rows[0].id;
}

async function getPropertyType(client, { propertyTypeId, propertyTypeName }) {
  let row;

  if (propertyTypeId) {
    const result = await client.query("SELECT id, name FROM property_types WHERE id = $1", [
      propertyTypeId,
    ]);
    row = result.rows[0];
  } else if (propertyTypeName) {
    // BR-02: property type must come from the fixed seeded list.
    const result = await client.query(
      "SELECT id, name FROM property_types WHERE lower(name) = lower($1)",
      [propertyTypeName],
    );
    row = result.rows[0];
  }

  if (!row) {
    throw new HttpError(400, "validation_error", "Invalid property type.", [
      {
        field: "propertyType",
        message: "Choose a property type from the fixed list (Studio, One Room Apartment, Two Bedroom Apartment, Family House).",
      },
    ]);
  }

  return row;
}

async function upsertNeighborhood(client, name) {
  await client.query(
    `INSERT INTO neighborhoods (name) VALUES ($1)
     ON CONFLICT (lower(name)) DO NOTHING`,
    [name],
  );
  const { rows } = await client.query(
    "SELECT id, name FROM neighborhoods WHERE lower(name) = lower($1)",
    [name],
  );
  return rows[0];
}

function canModifyListing(user, row) {
  return (
    user.roles.includes("admin") ||
    Number(row.owner_id) === Number(user.id)
  );
}

async function getOwnedListingOrThrow(client, id, user) {
  const row = await fetchListingRow(client.query.bind(client), id);

  if (!row) {
    throw new HttpError(404, "not_found", "Listing not found.");
  }

  if (!canModifyListing(user, row)) {
    throw new HttpError(403, "forbidden", "Only the owner or an administrator can modify this listing.");
  }

  return row;
}

async function optionalUser(req) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  return scheme === "Bearer" && token ? resolveSession(token) : null;
}

function parseId(raw, field = "id") {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, "validation_error", "Invalid listing ID.", [
      { field, message: "Listing ID must be a positive integer." },
    ]);
  }
  return id;
}

function parseRemovePhotoIds(raw) {
  if (raw === undefined || raw === null || raw === "") return [];

  let values = raw;
  if (typeof raw === "string") {
    try {
      values = JSON.parse(raw);
    } catch {
      values = raw.split(",");
    }
  }

  if (!Array.isArray(values)) {
    throw new HttpError(400, "validation_error", "Invalid photo removal list.", [
      { field: "removePhotoIds", message: "Provide an array of photo IDs." },
    ]);
  }

  return values.map((value) => parseId(value, "removePhotoIds"));
}

// ------------------------------- Reference data -------------------------------

listingsRouter.get("/neighborhoods", asyncHandler(async (req, res) => {
  const { rows } = await query("SELECT id, name FROM neighborhoods ORDER BY name");
  res.json({ neighborhoods: rows.map((row) => ({ id: Number(row.id), name: row.name })) });
}));

listingsRouter.get("/property-types", asyncHandler(async (req, res) => {
  const { rows } = await query("SELECT id, name FROM property_types ORDER BY id");
  res.json({ propertyTypes: rows.map((row) => ({ id: Number(row.id), name: row.name })) });
}));

// ---------------------------- Public browsing (FR-14/15/18/19) ----------------

listingsRouter.get("/listings", asyncHandler(async (req, res) => {
  const conditions = ["ps.code = 'published'", "aus.code = 'active'"];
  const params = [];

  const { propertyType, availability, neighborhood, offer } = req.query;

  if (propertyType !== undefined && propertyType !== "") {
    params.push(String(propertyType));
    const p = `$${params.length}`;
    conditions.push(/^\d+$/.test(String(propertyType)) ? `pt.id = ${p}` : `lower(pt.name) = lower(${p})`);
  }

  if (availability !== undefined && availability !== "") {
    const value = validateAvailability(availability);
    params.push(value);
    conditions.push(`av.code = $${params.length}`);
  }

  if (neighborhood !== undefined && neighborhood !== "") {
    params.push(String(neighborhood));
    const p = `$${params.length}`;
    conditions.push(/^\d+$/.test(String(neighborhood)) ? `n.id = ${p}` : `lower(n.name) = lower(${p})`);
  }

  if (offer !== undefined && offer !== "") {
    if (offer === "daily") {
      conditions.push("l.daily_price_usd IS NOT NULL");
    } else if (offer === "long_stay") {
      conditions.push("l.accepts_long_stay = true");
    } else {
      throw new HttpError(400, "validation_error", "Invalid offer filter.", [
        { field: "offer", message: "Offer must be 'daily' or 'long_stay'." },
      ]);
    }
  }

  const { rows } = await query(
    `SELECT ${LISTING_COLUMNS} ${LISTING_FROM}
      WHERE ${conditions.join(" AND ")}
      ORDER BY l.created_at DESC, l.id DESC`,
    params,
  );

  const photoMap = await fetchPhotos(query, rows.map((row) => Number(row.id)));
  const listings = rows.map((row) => formatListing(row, photoMap.get(Number(row.id)) || []));

  res.json({ listings, count: listings.length });
}));

listingsRouter.get("/listings/:id", asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const row = await fetchListingRow(query, id);

  if (!row) {
    throw new HttpError(404, "not_found", "Listing not found.");
  }

  const isPublic = row.publication_status_code === "published" && row.owner_account_status === "active";
  const user = await optionalUser(req);

  if (!isPublic && (!user || !canModifyListing(user, row))) {
    throw new HttpError(404, "not_found", "Listing not found.");
  }

  // BR-13 / US24: the owner (and administrators) can read why a listing was unpublished.
  const extra = {};
  if (user && canModifyListing(user, row)) {
    const { rows: actionRows } = await query(
      `SELECT ma.reason, ma.created_at, mat.code AS action_type,
              admin.display_name AS admin_display_name
         FROM moderation_actions ma
         JOIN moderation_action_types mat ON mat.id = ma.action_type_id
         JOIN users admin ON admin.id = ma.admin_id
        WHERE ma.listing_id = $1
        ORDER BY ma.created_at DESC, ma.id DESC`,
      [id],
    );
    extra.moderationActions = actionRows.map((action) => ({
      actionType: action.action_type,
      reason: action.reason,
      createdAt: action.created_at,
      adminDisplayName: action.admin_display_name,
    }));
  }

  const listing = await fetchFormattedListing(query, id, extra);
  res.json({ listing });
}));

// -------------------------- Owner listings (FR-10/11/13) ----------------------

listingsRouter.get(
  "/owner/listings",
  authenticate,
  requireRole("owner"),
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `SELECT ${LISTING_COLUMNS},
              (SELECT count(*)::int
                 FROM messages m
                 JOIN conversations c ON c.id = m.conversation_id
                WHERE c.listing_id = l.id
                  AND m.sender_id <> l.owner_id
                  AND m.read_at IS NULL) AS unread_message_count
        ${LISTING_FROM}
        WHERE l.owner_id = $1
        ORDER BY l.updated_at DESC, l.id DESC`,
      [req.user.id],
    );

    const photoMap = await fetchPhotos(query, rows.map((row) => Number(row.id)));
    const listings = rows.map((row) =>
      formatListing(row, photoMap.get(Number(row.id)) || [], {
        unreadMessageCount: row.unread_message_count,
      }),
    );

    res.json({ listings, count: listings.length });
  }),
);

// --------------------------- Create listing (FR-07/08/09) --------------------

listingsRouter.post(
  "/listings",
  authenticate,
  requireRole("owner"),
  uploadPhotos,
  asyncHandler(async (req, res) => {
    const files = req.files || [];
    let fields;
    const details = [];

    try {
      fields = validateListingFields(req.body);
    } catch (error) {
      details.push(...(error.details || [{ field: "form", message: error.message }]));
    }

    let errorCode = "validation_error";

    if (files.length === 0) {
      details.push({
        field: "photos",
        message: "Upload at least one photo (JPEG, PNG, WebP; max 5 MB each).",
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

    const client = await getClient();
    let savedFiles = [];

    try {
      await client.query("BEGIN");

      const propertyType = await getPropertyType(client, fields);
      const neighborhood = await upsertNeighborhood(client, fields.neighborhood);
      const publishedStatusId = await getStatusId(client, "publication_statuses", "published");
      const availableStatusId = await getStatusId(client, "availability_statuses", "available");

      savedFiles = await savePhotos(files);

      const { rows } = await client.query(
        `INSERT INTO listings
           (owner_id, neighborhood_id, property_type_id, publication_status_id,
            availability_status_id, description, daily_price_usd, accepts_long_stay)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          req.user.id,
          neighborhood.id,
          propertyType.id,
          publishedStatusId,
          availableStatusId,
          fields.description,
          fields.dailyPriceUsd,
          fields.acceptsLongStay,
        ],
      );

      const listingId = Number(rows[0].id);

      for (let i = 0; i < savedFiles.length; i += 1) {
        await client.query(
          "INSERT INTO listing_photos (listing_id, image_url, position) VALUES ($1, $2, $3)",
          [listingId, savedFiles[i].url, i + 1],
        );
      }

      const listing = await fetchFormattedListing(client.query.bind(client), listingId);
      await client.query("COMMIT");

      res.status(201).json({ listing });
    } catch (error) {
      await client.query("ROLLBACK");
      await deletePhotos(savedFiles.map((file) => file.filename));
      throw error;
    } finally {
      client.release();
    }
  }),
);

// ----------------------------- Edit listing (FR-10) --------------------------

listingsRouter.put(
  "/listings/:id",
  authenticate,
  requireRole("owner", "admin"),
  uploadPhotos,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const files = req.files || [];
    validatePhotoBuffers(files);
    const removePhotoIds = parseRemovePhotoIds(req.body?.removePhotoIds);

    const client = await getClient();
    let savedFiles = [];
    let deletedFilenames = [];

    try {
      await client.query("BEGIN");

      const existing = await getOwnedListingOrThrow(client, id, req.user);
      const { rows: photoRows } = await client.query(
        "SELECT id, image_url, position FROM listing_photos WHERE listing_id = $1 ORDER BY position, id",
        [id],
      );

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

      // Merge provided fields onto current values so partial edits remain valid (BR-02/BR-03).
      // Object.hasOwn preserves explicit null values (e.g. clearing dailyPriceUsd).
      const body = req.body || {};
      const pick = (key, fallback) =>
        Object.hasOwn(body, key) ? body[key] : fallback;

      const merged = {
        neighborhood: pick("neighborhood", existing.neighborhood_name),
        dailyPriceUsd: pick("dailyPriceUsd", existing.daily_price_usd),
        acceptsLongStay: pick("acceptsLongStay", existing.accepts_long_stay),
        description: pick("description", existing.description),
      };

      if (Object.hasOwn(body, "propertyTypeId") && body.propertyTypeId !== "" && body.propertyTypeId !== null) {
        merged.propertyTypeId = body.propertyTypeId;
      } else {
        merged.propertyType = pick("propertyType", existing.property_type_name);
      }

      const fields = validateListingFields(merged);
      const propertyType = await getPropertyType(client, fields);
      const neighborhood = await upsertNeighborhood(client, fields.neighborhood);

      savedFiles = await savePhotos(files);

      await client.query(
        `UPDATE listings
            SET neighborhood_id = $1,
                property_type_id = $2,
                description = $3,
                daily_price_usd = $4,
                accepts_long_stay = $5,
                updated_at = now()
          WHERE id = $6`,
        [
          neighborhood.id,
          propertyType.id,
          fields.description,
          fields.dailyPriceUsd,
          fields.acceptsLongStay,
          id,
        ],
      );

      if (removePhotoIds.length > 0) {
        const toRemove = photoRows.filter((photo) => removePhotoIds.includes(Number(photo.id)));
        deletedFilenames = toRemove
          .map((photo) => photoFilenameFromUrl(photo.image_url))
          .filter(Boolean);

        await client.query(
          "DELETE FROM listing_photos WHERE listing_id = $1 AND id = ANY($2::bigint[])",
          [id, removePhotoIds],
        );
      }

      let position = remainingPhotos.reduce((max, photo) => Math.max(max, Number(photo.position)), 0);
      for (const file of savedFiles) {
        position += 1;
        await client.query(
          "INSERT INTO listing_photos (listing_id, image_url, position) VALUES ($1, $2, $3)",
          [id, file.url, position],
        );
      }

      const listing = await fetchFormattedListing(client.query.bind(client), id);
      await client.query("COMMIT");
      await deletePhotos(deletedFilenames);

      res.json({ listing });
    } catch (error) {
      await client.query("ROLLBACK");
      await deletePhotos(savedFiles.map((file) => file.filename));
      throw error;
    } finally {
      client.release();
    }
  }),
);

// --------------------------- Mark taken/available (FR-11) --------------------

listingsRouter.patch(
  "/listings/:id/availability",
  authenticate,
  requireRole("owner", "admin"),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const availability = validateAvailability(req.body?.availability);

    const client = await getClient();

    try {
      await client.query("BEGIN");
      await getOwnedListingOrThrow(client, id, req.user);

      const statusId = await getStatusId(client, "availability_statuses", availability);
      await client.query(
        "UPDATE listings SET availability_status_id = $1, updated_at = now() WHERE id = $2",
        [statusId, id],
      );

      const listing = await fetchFormattedListing(client.query.bind(client), id);
      await client.query("COMMIT");

      res.json({ listing });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

// ------------------------------ Remove/archive listing -----------------------

listingsRouter.delete(
  "/listings/:id",
  authenticate,
  requireRole("owner", "admin"),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const client = await getClient();

    try {
      await client.query("BEGIN");
      await getOwnedListingOrThrow(client, id, req.user);

      // Archive rather than hard-delete so existing conversations and messages stay readable.
      const archivedStatusId = await getStatusId(client, "publication_statuses", "archived");
      await client.query(
        "UPDATE listings SET publication_status_id = $1, updated_at = now() WHERE id = $2",
        [archivedStatusId, id],
      );
      await client.query("COMMIT");

      res.status(204).end();
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);
