// Listing persistence layer.
// SECURITY (SQL injection prevention): every SQL query passed to executor.query is a
// fixed, static string with zero JavaScript template interpolation. All user-influenced
// values are supplied exclusively through the params array ($1, $2, ...). Optional
// filters use typed NULL-parameter predicates instead of building WHERE strings.
// Status column updates choose between two complete pre-written SQL strings.

const SQL_FETCH_LISTING = `
  SELECT l.id, l.owner_id, l.description, l.daily_price_usd, l.accepts_long_stay,
         l.created_at, l.updated_at,
         n.name AS neighborhood_name,
         pt.name AS property_type_name,
         ps.code AS publication_status_code,
         av.code AS availability_status_code,
         u.display_name AS owner_display_name,
         aus.code AS owner_account_status
    FROM listings l
    JOIN neighborhoods n ON n.id = l.neighborhood_id
    JOIN property_types pt ON pt.id = l.property_type_id
    JOIN publication_statuses ps ON ps.id = l.publication_status_id
    JOIN availability_statuses av ON av.id = l.availability_status_id
    JOIN users u ON u.id = l.owner_id
    JOIN account_statuses aus ON aus.id = u.account_status_id
   WHERE l.id = $1
`;

const SQL_LIST_PUBLIC_LISTINGS = `
  SELECT l.id, l.owner_id, l.description, l.daily_price_usd, l.accepts_long_stay,
         l.created_at, l.updated_at,
         n.name AS neighborhood_name,
         pt.name AS property_type_name,
         ps.code AS publication_status_code,
         av.code AS availability_status_code,
         u.display_name AS owner_display_name,
         aus.code AS owner_account_status
    FROM listings l
    JOIN neighborhoods n ON n.id = l.neighborhood_id
    JOIN property_types pt ON pt.id = l.property_type_id
    JOIN publication_statuses ps ON ps.id = l.publication_status_id
    JOIN availability_statuses av ON av.id = l.availability_status_id
    JOIN users u ON u.id = l.owner_id
    JOIN account_statuses aus ON aus.id = u.account_status_id
   WHERE ps.code = 'published'
     AND aus.code = 'active'
     AND ($1::bigint IS NULL OR pt.id = $1)
     AND ($2::text IS NULL OR lower(pt.name) = lower($2))
     AND ($3::text IS NULL OR av.code = $3)
     AND ($4::bigint IS NULL OR n.id = $4)
     AND ($5::text IS NULL OR lower(n.name) = lower($5))
     AND ($6::text IS NULL
          OR ($6 = 'daily' AND l.daily_price_usd IS NOT NULL)
          OR ($6 = 'long_stay' AND l.accepts_long_stay = true))
   ORDER BY l.created_at DESC, l.id DESC
`;

const SQL_LIST_OWNER_LISTINGS = `
  SELECT l.id, l.owner_id, l.description, l.daily_price_usd, l.accepts_long_stay,
         l.created_at, l.updated_at,
         n.name AS neighborhood_name,
         pt.name AS property_type_name,
         ps.code AS publication_status_code,
         av.code AS availability_status_code,
         u.display_name AS owner_display_name,
         aus.code AS owner_account_status,
         (SELECT count(*)::int
            FROM messages m
            JOIN conversations c ON c.id = m.conversation_id
           WHERE c.listing_id = l.id
             AND m.sender_id <> l.owner_id
             AND m.read_at IS NULL) AS unread_message_count
    FROM listings l
    JOIN neighborhoods n ON n.id = l.neighborhood_id
    JOIN property_types pt ON pt.id = l.property_type_id
    JOIN publication_statuses ps ON ps.id = l.publication_status_id
    JOIN availability_statuses av ON av.id = l.availability_status_id
    JOIN users u ON u.id = l.owner_id
    JOIN account_statuses aus ON aus.id = u.account_status_id
   WHERE l.owner_id = $1
   ORDER BY l.updated_at DESC, l.id DESC
`;

const SQL_UPDATE_AVAILABILITY =
  "UPDATE listings SET availability_status_id = $1, updated_at = now() WHERE id = $2";

const SQL_UPDATE_PUBLICATION =
  "UPDATE listings SET publication_status_id = $1, updated_at = now() WHERE id = $2";

const STATUS_UPDATE_QUERIES = Object.freeze({
  availability_status_id: SQL_UPDATE_AVAILABILITY,
  publication_status_id: SQL_UPDATE_PUBLICATION,
});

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
  const { rows } = await executor.query(SQL_FETCH_LISTING, [id]);
  return rows[0] || null;
}

// Only treat short digit strings as bigint IDs so absurdly large digit strings can
// never overflow PostgreSQL bigint casts.
function isSafeIdString(value) {
  if (!/^\d{1,15}$/.test(value)) return false;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 && n <= 2_147_483_647;
}

export async function listPublicListings(executor, { propertyType, availability, neighborhood, offer }) {
  // Convert optional text/ID filters into typed values — never into SQL text.
  const propertyTypeRaw = propertyType === undefined || propertyType === "" ? null : String(propertyType);
  const propertyTypeIsId = propertyTypeRaw !== null && isSafeIdString(propertyTypeRaw);
  const propertyTypeId = propertyTypeIsId ? Number(propertyTypeRaw) : null;
  const propertyTypeName = propertyTypeRaw !== null && !propertyTypeIsId ? propertyTypeRaw : null;

  const neighborhoodRaw =
    neighborhood === undefined || neighborhood === "" ? null : String(neighborhood);
  const neighborhoodIsId = neighborhoodRaw !== null && isSafeIdString(neighborhoodRaw);
  const neighborhoodId = neighborhoodIsId ? Number(neighborhoodRaw) : null;
  const neighborhoodName = neighborhoodRaw !== null && !neighborhoodIsId ? neighborhoodRaw : null;

  const availabilityCode = availability ? String(availability) : null;
  const offerCode = offer === "daily" || offer === "long_stay" ? offer : null;

  const { rows } = await executor.query(SQL_LIST_PUBLIC_LISTINGS, [
    propertyTypeId,
    propertyTypeName,
    availabilityCode,
    neighborhoodId,
    neighborhoodName,
    offerCode,
  ]);
  return rows;
}

export async function listOwnerListings(executor, ownerId) {
  const { rows } = await executor.query(SQL_LIST_OWNER_LISTINGS, [ownerId]);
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
  const sql = STATUS_UPDATE_QUERIES[column];
  if (!sql) {
    throw new Error("Unsupported listing status column.");
  }
  await executor.query(sql, [statusId, id]);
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
