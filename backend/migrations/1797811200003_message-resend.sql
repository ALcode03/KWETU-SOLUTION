-- Up Migration

-- Lets clients retry a failed send with the same UUID without creating duplicates (NFR-09).
ALTER TABLE messages ADD COLUMN client_message_id UUID;

CREATE UNIQUE INDEX messages_client_message_id_idx
  ON messages (conversation_id, client_message_id)
 WHERE client_message_id IS NOT NULL;

-- Down Migration

DROP INDEX messages_client_message_id_idx;
ALTER TABLE messages DROP COLUMN client_message_id;
