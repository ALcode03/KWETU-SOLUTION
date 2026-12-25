import { Router } from "express";
import { getClient, query } from "../db.js";
import { asyncHandler, HttpError } from "../errors.js";
import { authenticate } from "../middleware/auth.js";
import {
  validateClientMessageId,
  validateMessageBody,
} from "../validation.js";

export const messagesRouter = Router();

const CONVERSATION_SELECT = `
  SELECT c.id, c.listing_id, c.seeker_id, c.created_at, c.updated_at,
         l.owner_id, l.daily_price_usd, l.accepts_long_stay,
         av.code AS availability_status_code,
         ps.code AS publication_status_code,
         n.name AS neighborhood_name,
         pt.name AS property_type_name,
         seeker.display_name AS seeker_display_name,
         owner.display_name AS owner_display_name,
         (SELECT p.image_url
            FROM listing_photos p
           WHERE p.listing_id = l.id
           ORDER BY p.position, p.id
           LIMIT 1) AS primary_photo_url,
         (SELECT m.body
            FROM messages m
           WHERE m.conversation_id = c.id
           ORDER BY m.created_at DESC, m.id DESC
           LIMIT 1) AS last_message_body,
         (SELECT m.created_at
            FROM messages m
           WHERE m.conversation_id = c.id
           ORDER BY m.created_at DESC, m.id DESC
           LIMIT 1) AS last_message_at,
         (SELECT count(*)::int
            FROM messages m
           WHERE m.conversation_id = c.id
             AND m.sender_id <> $1
             AND m.read_at IS NULL) AS unread_count
    FROM conversations c
    JOIN listings l ON l.id = c.listing_id
    JOIN neighborhoods n ON n.id = l.neighborhood_id
    JOIN property_types pt ON pt.id = l.property_type_id
    JOIN availability_statuses av ON av.id = l.availability_status_id
    JOIN publication_statuses ps ON ps.id = l.publication_status_id
    JOIN users seeker ON seeker.id = c.seeker_id
    JOIN users owner ON owner.id = l.owner_id
`;

const CONVERSATION_ORDER = `
  ORDER BY COALESCE(last_message_at, created_at) DESC, id DESC
`;

function parsePositiveId(raw, field) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, "validation_error", "Invalid identifier.", [
      { field, message: `${field} must be a positive integer.` },
    ]);
  }
  return id;
}

function formatConversation(row, userId) {
  const seekerId = Number(row.seeker_id);
  const ownerId = Number(row.owner_id);
  const isOwner = Number(userId) === ownerId;
  const otherId = isOwner ? seekerId : ownerId;
  const otherDisplayName = isOwner ? row.seeker_display_name : row.owner_display_name;

  return {
    id: Number(row.id),
    role: isOwner ? "owner" : "seeker",
    listing: {
      id: Number(row.listing_id),
      neighborhood: row.neighborhood_name,
      propertyType: row.property_type_name,
      dailyPriceUsd: row.daily_price_usd === null ? null : Number(row.daily_price_usd),
      acceptsLongStay: row.accepts_long_stay,
      availability: row.availability_status_code,
      publicationStatus: row.publication_status_code,
      primaryPhotoUrl: row.primary_photo_url,
    },
    seeker: { id: seekerId, displayName: row.seeker_display_name },
    owner: { id: ownerId, displayName: row.owner_display_name },
    otherParticipant: { id: otherId, displayName: otherDisplayName },
    lastMessage:
      row.last_message_body === null
        ? null
        : { body: row.last_message_body, createdAt: row.last_message_at },
    unreadCount: row.unread_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatMessage(row) {
  return {
    id: Number(row.id),
    conversationId: Number(row.conversation_id),
    senderId: Number(row.sender_id),
    body: row.body,
    clientMessageId: row.client_message_id,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

async function fetchConversation(execute, id, userId) {
  const { rows } = await execute(
    `${CONVERSATION_SELECT} WHERE c.id = $2`,
    [userId, id],
  );
  return rows[0] ? formatConversation(rows[0], userId) : null;
}

async function fetchMessages(execute, id) {
  const { rows } = await execute(
    `SELECT id, conversation_id, sender_id, body, client_message_id, read_at, created_at
       FROM messages
      WHERE conversation_id = $1
      ORDER BY created_at ASC, id ASC`,
    [id],
  );
  return rows.map(formatMessage);
}

// -------------------------- Start / reopen conversation (FR-24/25/30) ---------

messagesRouter.post(
  "/conversations",
  authenticate,
  asyncHandler(async (req, res) => {
    const listingId = parsePositiveId(req.body?.listingId, "listingId");
    const userId = req.user.id;
    const client = await getClient();

    try {
      await client.query("BEGIN");

      const { rows: listingRows } = await client.query(
        `SELECT l.id, l.owner_id,
                ps.code AS publication_status,
                av.code AS availability,
                aus.code AS owner_account_status
           FROM listings l
           JOIN publication_statuses ps ON ps.id = l.publication_status_id
           JOIN availability_statuses av ON av.id = l.availability_status_id
           JOIN users u ON u.id = l.owner_id
           JOIN account_statuses aus ON aus.id = u.account_status_id
          WHERE l.id = $1`,
        [listingId],
      );
      const listing = listingRows[0];

      if (!listing) {
        throw new HttpError(404, "not_found", "Listing not found.");
      }

      // BR-09: an owner cannot contact themselves about their own listing.
      if (Number(listing.owner_id) === Number(userId)) {
        throw new HttpError(403, "forbidden", "You cannot start a conversation about your own listing.");
      }

      // BR-14 / BR-06 / BR-07 / FR-30: no new conversations on unpublished,
      // archived, taken or suspended-owner listings.
      if (
        listing.owner_account_status !== "active" ||
        listing.publication_status !== "published"
      ) {
        throw new HttpError(409, "conversation_not_allowed", "This listing is not open for new conversations.", [
          { field: "listingId", reason: "unavailable" },
        ]);
      }

      if (listing.availability !== "available") {
        throw new HttpError(409, "conversation_not_allowed", "This listing is already taken.", [
          { field: "listingId", reason: "taken" },
        ]);
      }

      // BR-08 / FR-25: one conversation per seeker and listing.
      const { rows: inserted } = await client.query(
        `INSERT INTO conversations (listing_id, seeker_id)
         VALUES ($1, $2)
         ON CONFLICT (listing_id, seeker_id) DO NOTHING
         RETURNING id`,
        [listingId, userId],
      );

      let conversationId = inserted[0]?.id;

      if (!conversationId) {
        const { rows: existing } = await client.query(
          "SELECT id FROM conversations WHERE listing_id = $1 AND seeker_id = $2",
          [listingId, userId],
        );
        conversationId = existing[0].id;
      }

      const conversation = await fetchConversation(
        client.query.bind(client),
        conversationId,
        userId,
      );
      await client.query("COMMIT");

      res.status(inserted[0] ? 201 : 200).json({ conversation });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

// ---------------------------- Conversation inbox (FR-27) ----------------------

messagesRouter.get(
  "/conversations",
  authenticate,
  asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const { rows } = await query(
      `SELECT * FROM (
         ${CONVERSATION_SELECT}
         WHERE c.seeker_id = $1 OR l.owner_id = $1
       ) AS conv
       ${CONVERSATION_ORDER}`,
      [userId],
    );

    const conversations = rows.map((row) => formatConversation(row, userId));
    res.json({
      conversations,
      count: conversations.length,
      unreadConversationCount: conversations.filter((c) => c.unreadCount > 0).length,
    });
  }),
);

// ------------------ Conversation details + mark as read (FR-26/27) ------------

messagesRouter.get(
  "/conversations/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const id = parsePositiveId(req.params.id, "id");
    const userId = req.user.id;
    const client = await getClient();

    try {
      await client.query("BEGIN");

      const { rows: participantRows } = await client.query(
        `SELECT c.id
           FROM conversations c
           JOIN listings l ON l.id = c.listing_id
          WHERE c.id = $1 AND (c.seeker_id = $2 OR l.owner_id = $2)`,
        [id, userId],
      );

      // NFR-05: non-participants get the same response as a missing conversation.
      if (!participantRows[0]) {
        throw new HttpError(404, "not_found", "Conversation not found.");
      }

      // US19: opening the conversation clears the unread indicator.
      await client.query(
        `UPDATE messages
            SET read_at = now()
          WHERE conversation_id = $1
            AND sender_id <> $2
            AND read_at IS NULL`,
        [id, userId],
      );

      const conversation = await fetchConversation(client.query.bind(client), id, userId);
      const messages = await fetchMessages(client.query.bind(client), id);
      await client.query("COMMIT");

      res.json({ conversation, messages });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);

// ---------------------- Send message with retry key (FR-26, NFR-09) -----------

messagesRouter.post(
  "/conversations/:id/messages",
  authenticate,
  asyncHandler(async (req, res) => {
    const conversationId = parsePositiveId(req.params.id, "id");
    const body = validateMessageBody(req.body?.body);
    const clientMessageId = validateClientMessageId(req.body?.clientMessageId);
    const userId = req.user.id;
    const client = await getClient();

    try {
      await client.query("BEGIN");

      const { rows: participantRows } = await client.query(
        `SELECT c.id
           FROM conversations c
           JOIN listings l ON l.id = c.listing_id
          WHERE c.id = $1 AND (c.seeker_id = $2 OR l.owner_id = $2)
          FOR UPDATE OF c`,
        [conversationId, userId],
      );

      if (!participantRows[0]) {
        throw new HttpError(404, "not_found", "Conversation not found.");
      }

      // NFR-09: resending a failed request with the same UUID returns the same
      // accepted message instead of creating a duplicate.
      if (clientMessageId) {
        const { rows: existing } = await client.query(
          `SELECT id, conversation_id, sender_id, body, client_message_id, read_at, created_at
             FROM messages
            WHERE conversation_id = $1 AND client_message_id = $2`,
          [conversationId, clientMessageId],
        );

        if (existing[0]) {
          const message = formatMessage(existing[0]);
          if (Number(message.senderId) !== Number(userId) || message.body !== body) {
            throw new HttpError(409, "conflict", "This clientMessageId was already used for a different message.");
          }
          const conversation = await fetchConversation(client.query.bind(client), conversationId, userId);
          await client.query("COMMIT");
          return res.status(200).json({ message, conversation, replayed: true });
        }
      }

      const { rows: inserted } = await client.query(
        `INSERT INTO messages (conversation_id, sender_id, body, client_message_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id, conversation_id, sender_id, body, client_message_id, read_at, created_at`,
        [conversationId, userId, body, clientMessageId],
      );

      await client.query("UPDATE conversations SET updated_at = now() WHERE id = $1", [conversationId]);
      const conversation = await fetchConversation(client.query.bind(client), conversationId, userId);
      await client.query("COMMIT");

      res.status(201).json({ message: formatMessage(inserted[0]), conversation, replayed: false });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }),
);
