const ADMIN_LISTING_SELECT = `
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
`;

const MODERATION_ACTION_SELECT = `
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
`;

const ACCOUNT_SELECT = `
  SELECT u.id, u.display_name, u.email, st.code AS account_status,
         u.created_at, u.updated_at,
         COALESCE(array_agg(r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles,
         (SELECT count(*)::int FROM listings l WHERE l.owner_id = u.id) AS listing_count
    FROM users u
    JOIN account_statuses st ON st.id = u.account_status_id
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    LEFT JOIN roles r ON r.id = ur.role_id
`;

// Maps a structured filter to a fixed SQL clause (never caller-supplied SQL text).
function buildModerationFilter(filter = {}) {
  const entries = Object.entries(filter).filter(([, value]) => value !== undefined && value !== null);
  if (entries.length === 0) return { where: "TRUE", params: [] };

  const clauses = [];
  const params = [];
  for (const [key, value] of entries) {
    params.push(value);
    const p = `$${params.length}`;
    if (key === "listingId") clauses.push(`ma.listing_id = ${p}`);
    else if (key === "targetUserId") clauses.push(`ma.target_user_id = ${p}`);
    else if (key === "actionId") clauses.push(`ma.id = ${p}`);
    else throw new Error(`Unsupported moderation filter key: ${key}`);
  }
  return { where: clauses.join(" AND "), params };
}

export async function listAdminListingRows(executor) {
  const { rows } = await executor.query(`${ADMIN_LISTING_SELECT} ORDER BY l.updated_at DESC, l.id DESC`);
  return rows;
}

export async function findAdminListingRow(executor, id) {
  const { rows } = await executor.query(`${ADMIN_LISTING_SELECT} WHERE l.id = $1`, [id]);
  return rows[0] || null;
}

export async function findAccountRows(executor, id = null) {
  const where = id === null ? "" : " WHERE u.id = $1";
  const { rows } = await executor.query(
    `${ACCOUNT_SELECT}${where} GROUP BY u.id, st.code ORDER BY u.created_at DESC, u.id DESC`,
    id === null ? [] : [id],
  );
  return rows;
}

export async function listListingsByOwner(executor, ownerId) {
  const { rows } = await executor.query(
    `${ADMIN_LISTING_SELECT} WHERE l.owner_id = $1 ORDER BY l.updated_at DESC, l.id DESC`,
    [ownerId],
  );
  return rows;
}

export async function findModerationActions(executor, filter = {}) {
  const { where, params } = buildModerationFilter(filter);
  const { rows } = await executor.query(
    `${MODERATION_ACTION_SELECT} WHERE ${where} ORDER BY ma.created_at DESC, ma.id DESC`,
    params,
  );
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
