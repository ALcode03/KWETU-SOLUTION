// Moderation persistence layer.
// SECURITY: every SQL string is a fixed static literal with zero template interpolation.
// All filter values are bound via PostgreSQL parameters ($1, $2, $3) — unknown filter
// keys are rejected rather than interpolated.

const SQL_LIST_ADMIN_LISTINGS = `
  SELECT l.id, l.owner_id, l.description, l.daily_price_usd, l.accepts_long_stay,
         l.created_at, l.updated_at,
         n.name AS neighborhood_name,
         pt.name AS property_type_name,
         ps.code AS publication_status_code,
         av.code AS availability_status_code,
         u.display_name AS owner_display_name,
         u.email AS owner_email,
         aus.code AS owner_account_status,
         (SELECT p.image_url
            FROM listing_photos p
           WHERE p.listing_id = l.id
           ORDER BY p.position, p.id
           LIMIT 1) AS primary_photo_url,
         (SELECT count(*)::int
            FROM listing_photos p
           WHERE p.listing_id = l.id) AS photo_count
    FROM listings l
    JOIN neighborhoods n ON n.id = l.neighborhood_id
    JOIN property_types pt ON pt.id = l.property_type_id
    JOIN publication_statuses ps ON ps.id = l.publication_status_id
    JOIN availability_statuses av ON av.id = l.availability_status_id
    JOIN users u ON u.id = l.owner_id
    JOIN account_statuses aus ON aus.id = u.account_status_id
   ORDER BY l.updated_at DESC, l.id DESC
`;

const SQL_FIND_ADMIN_LISTING = `
  SELECT l.id, l.owner_id, l.description, l.daily_price_usd, l.accepts_long_stay,
         l.created_at, l.updated_at,
         n.name AS neighborhood_name,
         pt.name AS property_type_name,
         ps.code AS publication_status_code,
         av.code AS availability_status_code,
         u.display_name AS owner_display_name,
         u.email AS owner_email,
         aus.code AS owner_account_status,
         (SELECT p.image_url
            FROM listing_photos p
           WHERE p.listing_id = l.id
           ORDER BY p.position, p.id
           LIMIT 1) AS primary_photo_url,
         (SELECT count(*)::int
            FROM listing_photos p
           WHERE p.listing_id = l.id) AS photo_count
    FROM listings l
    JOIN neighborhoods n ON n.id = l.neighborhood_id
    JOIN property_types pt ON pt.id = l.property_type_id
    JOIN publication_statuses ps ON ps.id = l.publication_status_id
    JOIN availability_statuses av ON av.id = l.availability_status_id
    JOIN users u ON u.id = l.owner_id
    JOIN account_statuses aus ON aus.id = u.account_status_id
   WHERE l.id = $1
`;

const SQL_LIST_LISTINGS_BY_OWNER = `
  SELECT l.id, l.owner_id, l.description, l.daily_price_usd, l.accepts_long_stay,
         l.created_at, l.updated_at,
         n.name AS neighborhood_name,
         pt.name AS property_type_name,
         ps.code AS publication_status_code,
         av.code AS availability_status_code,
         u.display_name AS owner_display_name,
         u.email AS owner_email,
         aus.code AS owner_account_status,
         (SELECT p.image_url
            FROM listing_photos p
           WHERE p.listing_id = l.id
           ORDER BY p.position, p.id
           LIMIT 1) AS primary_photo_url,
         (SELECT count(*)::int
            FROM listing_photos p
           WHERE p.listing_id = l.id) AS photo_count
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

const SQL_FIND_ACCOUNTS = `
  SELECT u.id, u.display_name, u.email, st.code AS account_status,
         u.created_at, u.updated_at,
         COALESCE(array_agg(r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles,
         (SELECT count(*)::int FROM listings l WHERE l.owner_id = u.id) AS listing_count
    FROM users u
    JOIN account_statuses st ON st.id = u.account_status_id
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON r.id = ur.role_id
   WHERE ($1::bigint IS NULL OR u.id = $1)
   GROUP BY u.id, st.code
   ORDER BY u.created_at DESC, u.id DESC
`;

const SQL_FIND_MODERATION_ACTIONS = `
  SELECT ma.id, ma.listing_id, ma.reason, ma.created_at,
         mat.code AS action_type,
         admin.id AS admin_id, admin.display_name AS admin_display_name,
         target.id AS target_user_id, target.display_name AS target_display_name,
         lneigh.name AS listing_neighborhood
    FROM moderation_actions ma
    JOIN moderation_action_types mat ON mat.id = ma.action_type_id
    JOIN users admin ON admin.id = ma.admin_id
    JOIN users target ON target.id = ma.target_user_id
    LEFT JOIN listings l ON l.id = ma.listing_id
    LEFT JOIN neighborhoods lneigh ON lneigh.id = l.neighborhood_id
   WHERE ($1::bigint IS NULL OR ma.listing_id = $1)
     AND ($2::bigint IS NULL OR ma.target_user_id = $2)
     AND ($3::bigint IS NULL OR ma.id = $3)
   ORDER BY ma.created_at DESC, ma.id DESC
`;

const ALLOWED_MODERATION_FILTERS = new Set(["listingId", "targetUserId", "actionId"]);

export async function listAdminListingRows(executor) {
  const { rows } = await executor.query(SQL_LIST_ADMIN_LISTINGS);
  return rows;
}

export async function findAdminListingRow(executor, id) {
  const { rows } = await executor.query(SQL_FIND_ADMIN_LISTING, [id]);
  return rows[0] || null;
}

export async function findAccountRows(executor, id = null) {
  const { rows } = await executor.query(SQL_FIND_ACCOUNTS, [id === null ? null : id]);
  return rows;
}

export async function listListingsByOwner(executor, ownerId) {
  const { rows } = await executor.query(SQL_LIST_LISTINGS_BY_OWNER, [ownerId]);
  return rows;
}

export async function findModerationActions(executor, filter = {}) {
  const values = { listingId: null, targetUserId: null, actionId: null };
  for (const [key, value] of Object.entries(filter || {})) {
    if (!ALLOWED_MODERATION_FILTERS.has(key)) {
      throw new Error("Unsupported moderation filter.");
    }
    if (value !== undefined && value !== null) values[key] = value;
  }

  const { rows } = await executor.query(SQL_FIND_MODERATION_ACTIONS, [
    values.listingId,
    values.targetUserId,
    values.actionId,
  ]);
  return rows;
}

export async function findListingOwner(executor, listingId) {
  const { rows } = await executor.query("SELECT id, owner_id FROM listings WHERE id = $1", [listingId]);
  return rows[0] || null;
}

export async function findAccountStatusRow(executor, userId) {
  const { rows } = await executor.query(
    `SELECT u.id, st.code AS account_status
       FROM users u
       JOIN account_statuses st ON st.id = u.account_status_id
      WHERE u.id = $1`,
    [userId],
  );
  return rows[0] || null;
}

export async function updateUserAccountStatus(executor, userId, statusId) {
  await executor.query(
    "UPDATE users SET account_status_id = $1, updated_at = now() WHERE id = $2",
    [statusId, userId],
  );
}

export async function insertModerationAction(
  executor,
  { adminId, targetUserId, listingId, actionTypeId, reason },
) {
  const { rows } = await executor.query(
    `INSERT INTO moderation_actions (admin_id, target_user_id, listing_id, action_type_id, reason)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [adminId, targetUserId, listingId, actionTypeId, reason],
  );
  return Number(rows[0].id);
}
