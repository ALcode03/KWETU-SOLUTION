// Pure response formatting (presentation kept separate from data — NFR-10).

export function formatPriceLabel(dailyPriceUsd) {
  if (dailyPriceUsd === null) return "Long stay: ask the owner";
  const amount = Number(dailyPriceUsd).toFixed(2).replace(/\.00$/, "");
  return `from $${amount}`;
}

export function formatListing(row, photos = [], extra = {}) {
  const dailyPriceUsd = row.daily_price_usd === null ? null : Number(row.daily_price_usd);

  return {
    id: Number(row.id),
    neighborhood: row.neighborhood_name,
    propertyType: row.property_type_name,
    description: row.description,
    dailyPriceUsd,
    acceptsLongStay: row.accepts_long_stay,
    priceLabel: formatPriceLabel(dailyPriceUsd), // BR-05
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

export function formatConversation(row, userId) {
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

export function formatMessage(row) {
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

export function formatAdminListing(row) {
  const dailyPriceUsd = row.daily_price_usd === null ? null : Number(row.daily_price_usd);

  return {
    id: Number(row.id),
    neighborhood: row.neighborhood_name,
    propertyType: row.property_type_name,
    description: row.description,
    dailyPriceUsd,
    acceptsLongStay: row.accepts_long_stay,
    priceLabel: formatPriceLabel(dailyPriceUsd),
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

export function formatAccount(row) {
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

export function formatAction(row) {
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
