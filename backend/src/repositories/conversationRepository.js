// Conversation persistence layer.
// SECURITY: every SQL string below is a fixed static literal with zero template
// interpolation. Values are bound exclusively through $1, $2, ... parameters.

const SQL_FIND_CONVERSATION_FOR_USER = `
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
   WHERE c.id = $2
`;

const SQL_LIST_CONVERSATIONS_FOR_USER = `
  SELECT * FROM (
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
     WHERE c.seeker_id = $1 OR l.owner_id = $1
  ) AS conv
  ORDER BY COALESCE(last_message_at, created_at) DESC, id DESC
`;

const SQL_IS_PARTICIPANT = `
  SELECT c.id
    FROM conversations c
    JOIN listings l ON l.id = c.listing_id
   WHERE c.id = $1 AND (c.seeker_id = $2 OR l.owner_id = $2)
`;

const SQL_IS_PARTICIPANT_FOR_UPDATE = `
  SELECT c.id
    FROM conversations c
    JOIN listings l ON l.id = c.listing_id
   WHERE c.id = $1 AND (c.seeker_id = $2 OR l.owner_id = $2)
   FOR UPDATE OF c
`;

export async function findListingForConversation(executor, listingId) {
  const { rows } = await executor.query(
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
  return rows[0] || null;
}

export async function insertConversationIfAbsent(executor, listingId, seekerId) {
  const { rows } = await executor.query(
    `INSERT INTO conversations (listing_id, seeker_id)
     VALUES ($1, $2)
     ON CONFLICT (listing_id, seeker_id) DO NOTHING
     RETURNING id`,
    [listingId, seekerId],
  );
  return rows[0] ? Number(rows[0].id) : null;
}

export async function findConversationId(executor, listingId, seekerId) {
  const { rows } = await executor.query(
    "SELECT id FROM conversations WHERE listing_id = $1 AND seeker_id = $2",
    [listingId, seekerId],
  );
  return rows[0] ? Number(rows[0].id) : null;
}

export async function findConversationRowForUser(executor, id, userId) {
  const { rows } = await executor.query(SQL_FIND_CONVERSATION_FOR_USER, [userId, id]);
  return rows[0] || null;
}

export async function listConversationRowsForUser(executor, userId) {
  const { rows } = await executor.query(SQL_LIST_CONVERSATIONS_FOR_USER, [userId]);
  return rows;
}

export async function isParticipant(executor, conversationId, userId, { lock = false } = {}) {
  const sql = lock ? SQL_IS_PARTICIPANT_FOR_UPDATE : SQL_IS_PARTICIPANT;
  const { rows } = await executor.query(sql, [conversationId, userId]);
  return Boolean(rows[0]);
}

export async function markIncomingMessagesRead(executor, conversationId, userId) {
  await executor.query(
    `UPDATE messages
        SET read_at = now()
      WHERE conversation_id = $1
        AND sender_id <> $2
        AND read_at IS NULL`,
    [conversationId, userId],
  );
}

export async function listMessages(executor, conversationId) {
  const { rows } = await executor.query(
    `SELECT id, conversation_id, sender_id, body, client_message_id, read_at, created_at
       FROM messages
      WHERE conversation_id = $1
      ORDER BY created_at ASC, id ASC`,
    [conversationId],
  );
  return rows;
}

export async function findMessageByClientId(executor, conversationId, clientMessageId) {
  const { rows } = await executor.query(
    `SELECT id, conversation_id, sender_id, body, client_message_id, read_at, created_at
       FROM messages
      WHERE conversation_id = $1 AND client_message_id = $2`,
    [conversationId, clientMessageId],
  );
  return rows[0] || null;
}

export async function insertMessage(executor, { conversationId, senderId, body, clientMessageId }) {
  const { rows } = await executor.query(
    `INSERT INTO messages (conversation_id, sender_id, body, client_message_id)
     VALUES ($1, $2, $3, $4)
     RETURNING id, conversation_id, sender_id, body, client_message_id, read_at, created_at`,
    [conversationId, senderId, body, clientMessageId],
  );
  return rows[0];
}

export async function touchConversation(executor, conversationId) {
  await executor.query("UPDATE conversations SET updated_at = now() WHERE id = $1", [conversationId]);
}
