-- Up Migration

-- Neighborhood names are case-insensitively unique so owners cannot create
-- duplicate "Goma" / "goma" entries when typing a neighborhood on a listing.
CREATE UNIQUE INDEX neighborhoods_name_lower_idx ON neighborhoods (lower(name));

CREATE INDEX listings_public_idx
  ON listings (publication_status_id, availability_status_id, property_type_id, neighborhood_id);
CREATE INDEX listings_owner_idx ON listings (owner_id);
CREATE INDEX listing_photos_listing_idx ON listing_photos (listing_id, position);
CREATE INDEX conversations_listing_idx ON conversations (listing_id);
CREATE INDEX messages_conversation_idx ON messages (conversation_id, created_at);
CREATE INDEX messages_unread_idx ON messages (conversation_id) WHERE read_at IS NULL;

-- Down Migration

DROP INDEX messages_unread_idx;
DROP INDEX messages_conversation_idx;
DROP INDEX conversations_listing_idx;
DROP INDEX listing_photos_listing_idx;
DROP INDEX listings_owner_idx;
DROP INDEX listings_public_idx;
DROP INDEX neighborhoods_name_lower_idx;
