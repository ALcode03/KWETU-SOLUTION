import { Router } from "express";
import { getClient, query } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { validateModerationReason } from "../validation.js";

export const adminRouter = Router();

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

function parsePositiveId(raw, field = "id") {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, "validation_error", "Invalid identifier.", [
      { field, message: `${field} must be a positive integer.` },
    ]);
  }
  return id;
}

function formatAdminListing(row) {
  const dailyPriceUsd = row.daily_price_usd === null ? null : Number(row.daily_price_usd);

  return {
    id: Number(row.id),
    neighborhood: row.neighborhood_name,
    propertyType: row.property_type_name,
    description: row.description,
    dailyPriceUsd,
    acceptsLongStay: row.accepts_long_stay,
    priceLabel:
      dailyPriceUsd === null
        ? "Long stay: ask the owner"
        : `from $${dailyPriceUsd.toFixed(2).replace(/\.00$/, "")}`,
    publicationStatus: row.publication_status_code,
    availability: row.availability_status_code,
    primaryPhotoUrl: row.primary_photo_url,
    photoCount: row.photo_count,
    owner: {
      id: Number(row.owner_id),
      displayName: row.owner_display_name,
      email: row.owner_email,
      accountStatus: row.owner_account_status,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatAccount(row) {
  return {
    id: Number(row.id),
    displayName: row.display_name,
    email: row.email,
    accountStatus: row.account_status,
    roles: row.roles,
    listingCount: row.listing_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatAction(row) {
  return {
    id: Number(row.id),
    actionType: row.action_type,
    reason: row.reason,
    createdAt: row.created_at,
    admin: { id: Number(row.admin_id), displayName: row.admin_display_name },
    targetUser: { id: Number(row.target_user_id), displayName: row.target_display_name },
    listing: row.listing_id
      ? { id: Number(row.listing_id), neighborhood: row.listing_neighborhood }
      : null,
  };
}

async function fetchModerationActions(execute, where, params) {
  const { rows } = await execute(
    `${MODERATION_ACTION_SELECT} WHERE ${where} ORDER BY ma.created_at DESC, ma.id DESC`,
    params,
  );
  return rows.map(formatAction);
}

async function fetchStatusId(execute, table, code) {
  const { rows } = await execute(`SELECT id FROM ${table} WHERE code = $1`, [code]);
  if (!rows[0]) throw new Error(`Missing '${code}' seed in ${table}.`);
  return rows[0].id;
}

// ----------------------- Admin: see all listings (FR-33) ----------------------

adminRouter.get(
  "/admin/listings",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const { rows } = await query(`${ADMIN_LISTING_SELECT} ORDER BY l.updated_at DESC, l.id DESC`);
    const listings = rows.map(formatAdminListing);
    res.json({ listings, count: listings.length });
  }),
);

adminRouter.get(
  "/admin/listings/:id",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const id = parsePositiveId(req.params.id);
    const { rows } = await query(`${ADMIN_LISTING_SELECT} WHERE l.id = $1`, [id]);
    if (!rows[0]) {
      throw new HttpError(404, "not_found", "Listing not found.");
    }

    const { rows: photoRows } = await query(
      "SELECT id, image_url, position FROM listing_photos WHERE listing_id = $1 ORDER BY position, id",
      [id],
    );
    const listing = {
      ...formatAdminListing(rows[0]),
      photos: photoRows.map((photo) => ({
        id: Number(photo.id),
        url: photo.image_url,
        position: photo.position,
      })),
    };
    const moderationActions = await fetchModerationActions(query, "ma.listing_id = $1", [id]);
    res.json({ listing, moderationActions });
  }),
);

// ----------------------- Admin: see all accounts (FR-33) ---------------------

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

adminRouter.get(
  "/admin/accounts",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `${ACCOUNT_SELECT} GROUP BY u.id, st.code ORDER BY u.created_at DESC, u.id DESC`,
    );
    const accounts = rows.map(formatAccount);
    res.json({ accounts, count: accounts.length });
  }),
);

adminRouter.get(
  "/admin/accounts/:id",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const id = parsePositiveId(req.params.id);
    const { rows } = await query(`${ACCOUNT_SELECT} WHERE u.id = $1 GROUP BY u.id, st.code`, [id]);
    if (!rows[0]) {
      throw new HttpError(404, "not_found", "Account not found.");
    }

    const { rows: listingRows } = await query(
      `${ADMIN_LISTING_SELECT} WHERE l.owner_id = $1 ORDER BY l.updated_at DESC, l.id DESC`,
      [id],
    );
    const moderationActions = await fetchModerationActions(query, "ma.target_user_id = $1", [id]);

    res.json({
      account: {
        ...formatAccount(rows[0]),
        listings: listingRows.map(formatAdminListing),
      },
      moderationActions,
    });
  }),
);

// --------------------- Admin: unpublish listing (FR-34) ----------------------

adminRouter.post(
  "/admin/listings/:id/unpublish",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const id = parsePositiveId(req.params.id);
    const reason = validateModerationReason(req.body?.reason);
    const client = await getClient();

    try {
      await client.query("BEGIN");

      const { rows: listingRows } = await client.query(
        "SELECT id, owner_id FROM listings WHERE id = $1",
        [id],
      );
      if (!listingRows[0]) {
        throw new HttpError(404, "not_found", "Listing not found.");
      }

      const archivedId = await fetchStatusId(client.query.bind(client), "publication_statuses", "archived");
      const actionTypeId = await fetchStatusId(client.query.bind(client), "moderation_action_types", "unpublish");

      await client.query(
        "UPDATE listings SET publication_status_id = $1, updated_at = now() WHERE id = $2",
        [archivedId, id],
      );
      const { rows: actionRows } = await client.query(
        `INSERT INTO moderation_actions (admin_id, target_user_id, listing_id, action_type_id, reason)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [req.user.id, listingRows[0].owner_id, id, actionTypeId, reason],
      );

      const { rows: formattedRows } = await client.query(`${ADMIN_LISTING_SELECT} WHERE l.id = $1`, [id]);
      const actions = await fetchModerationActions(client.query.bind(client), "ma.id = $1", [
        actionRows[0].id,
      ]);
      await client.query("COMMIT");

      res.json({ listing: formatAdminListing(formattedRows[0]), action: actions[0] });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

// --------------------- Admin: suspend account (FR-34) ------------------------

adminRouter.post(
  "/admin/accounts/:id/suspend",
  authenticate,
  requireRole("admin"),
  asyncHandler(async (req, res) => {
    const id = parsePositiveId(req.params.id);
    const reason = validateModerationReason(req.body?.reason);

    if (Number(req.user.id) === id) {
      throw new HttpError(403, "forbidden", "An administrator cannot suspend their own account.");
    }

    const client = await getClient();

    try {
      await client.query("BEGIN");

      const { rows: userRows } = await client.query(
        `SELECT u.id, u.display_name, u.email, st.code AS account_status,
                u.created_at, u.updated_at
           FROM users u
           JOIN account_statuses st ON st.id = u.account_status_id
          WHERE u.id = $1`,
        [id],
      );
      if (!userRows[0]) {
        throw new HttpError(404, "not_found", "Account not found.");
      }

      const suspendedId = await fetchStatusId(client.query.bind(client), "account_statuses", "suspended");
      const actionTypeId = await fetchStatusId(client.query.bind(client), "moderation_action_types", "suspend");

      await client.query(
        "UPDATE users SET account_status_id = $1, updated_at = now() WHERE id = $2",
        [suspendedId, id],
      );
      // BR-14: an already-issued session must stop working immediately too.
      await client.query(
        "UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
        [id],
      );
      const { rows: actionRows } = await client.query(
        `INSERT INTO moderation_actions (admin_id, target_user_id, listing_id, action_type_id, reason)
         VALUES ($1, $2, NULL, $3, $4)
         RETURNING id`,
        [req.user.id, id, actionTypeId, reason],
      );

      const { rows: accountRows } = await client.query(
        `${ACCOUNT_SELECT} WHERE u.id = $1 GROUP BY u.id, st.code`,
        [id],
      );
      const actions = await fetchModerationActions(client.query.bind(client), "ma.id = $1", [
        actionRows[0].id,
      ]);
      await client.query("COMMIT");

      res.json({ account: formatAccount(accountRows[0]), action: actions[0] });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

// ---------------- Affected user reads reasons (BR-13, US24) -------------------

adminRouter.get(
  "/me/moderation-actions",
  authenticate,
  asyncHandler(async (req, res) => {
    const actions = await fetchModerationActions(query, "ma.target_user_id = $1", [req.user.id]);
    res.json({ moderationActions: actions, count: actions.length });
  }),
);
