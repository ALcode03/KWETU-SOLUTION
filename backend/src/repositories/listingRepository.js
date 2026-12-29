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

export async function fetchPhotos(executor, listingIds) {
  if (!listingIds.length) return new Map();

  const { rows } = await executor.query(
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

export async function fetchListingRow(executor, id) {
  const { rows } = await executor.query(
    `SELECT ${LISTING_COLUMNS} ${LISTING_FROM} WHERE l.id = $1`,
    [id],
  );
  return rows[0] || null;
}

export async function listPublicListings(executor, { propertyType, availability, neighborhood, offer }) {
  const conditions = ["ps.code = 'published'", "aus.code = 'active'"];
  const params = [];

  if (propertyType !== undefined && propertyType !== "") {
    params.push(String(propertyType));
    const p = `$${params.length}`;
    conditions.push(/^\d+$/.test(String(propertyType)) ? `pt.id = ${p}` : `lower(pt.name) = lower(${p})`);
  }

  if (availability) {
    params.push(availability);
    conditions.push(`av.code = $${params.length}`);
  }

  if (neighborhood !== undefined && neighborhood !== "") {
    params.push(String(neighborhood));
    const p = `$${params.length}`;
    conditions.push(/^\d+$/.test(String(neighborhood)) ? `n.id = ${p}` : `lower(n.name) = lower(${p})`);
  }

  if (offer === "daily") {
    conditions.push("l.daily_price_usd IS NOT NULL");
  } else if (offer === "long_stay") {
    conditions.push("l.accepts_long_stay = true");
  }

  const { rows } = await executor.query(
    `SELECT ${LISTING_COLUMNS} ${LISTING_FROM}
      WHERE ${conditions.join(" AND ")}
      ORDER BY l.created_at DESC, l.id DESC`,
    params,
  );
  return rows;
}

export async function listOwnerListings(executor, ownerId) {
  const { rows } = await executor.query(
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
    [ownerId],
  );
  return rows;
}

export async function insertListing(
  executor,
  { ownerId, neighborhoodId, propertyTypeId, publishedStatusId, availableStatusId, description, dailyPriceUsd, acceptsLongStay },
) {
  const { rows } = await executor.query(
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
      availableStatusId,
      description,
      dailyPriceUsd,
      acceptsLongStay,
    ],
  );
  return Number(rows[0].id);
}

export async function updateListingFields(
  executor,
  id,
  { neighborhoodId, propertyTypeId, description, dailyPriceUsd, acceptsLongStay },
) {
  await executor.query(
    `UPDATE listings
        SET neighborhood_id = $1,
            property_type_id = $2,
            description = $3,
            daily_price_usd = $4,
            accepts_long_stay = $5,
            updated_at = now()
      WHERE id = $6`,
    [neighborhoodId, propertyTypeId, description, dailyPriceUsd, acceptsLongStay, id],
  );
}

export async function updateListingStatusColumn(executor, id, column, statusId) {
  // Column name is restricted to this literal union by callers; never user input.
  const allowedColumns = new Set(["availability_status_id", "publication_status_id"]);
  if (!allowedColumns.has(column)) {
    throw new Error(`Unsupported listing status column: ${column}`);
  }
  await executor.query(
    `UPDATE listings SET ${column} = $1, updated_at = now() WHERE id = $2`,
    [statusId, id],
  );
}

export async function insertListingPhotos(executor, listingId, savedFiles, startPosition = 0) {
  for (let i = 0; i < savedFiles.length; i += 1) {
    await executor.query(
      "INSERT INTO listing_photos (listing_id, image_url, position) VALUES ($1, $2, $3)",
      [listingId, savedFiles[i].url, startPosition + i + 1],
    );
  }
}

export async function listListingPhotos(executor, listingId) {
  const { rows } = await executor.query(
    "SELECT id, image_url, position FROM listing_photos WHERE listing_id = $1 ORDER BY position, id",
    [listingId],
  );
  return rows;
}

export async function deleteListingPhotosByIds(executor, listingId, photoIds) {
  if (!photoIds.length) return;
  await executor.query(
    "DELETE FROM listing_photos WHERE listing_id = $1 AND id = ANY($2::bigint[])",
    [listingId, photoIds],
  );
}

export async function listListingModerationActions(executor, listingId) {
  const { rows } = await executor.query(
    `SELECT ma.reason, ma.created_at, mat.code AS action_type,
            admin.display_name AS admin_display_name
       FROM moderation_actions ma
       JOIN moderation_action_types mat ON mat.id = ma.action_type_id
       JOIN users admin ON admin.id = ma.admin_id
      WHERE ma.listing_id = $1
      ORDER BY ma.created_at DESC, ma.id DESC`,
    [listingId],
  );
  return rows.map((action) => ({
    actionType: action.action_type,
    reason: action.reason,
    createdAt: action.created_at,
    adminDisplayName: action.admin_display_name,
  }));
}
