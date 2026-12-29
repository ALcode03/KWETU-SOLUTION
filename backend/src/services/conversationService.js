import { pool, withTransaction } from "../db/pool.js";
import { HttpError } from "../errors.js";
import * as convRepo from "../repositories/conversationRepository.js";
import { parsePositiveId } from "../validation/common.js";
import { validateClientMessageId, validateMessageBody } from "../validation/message.js";
import { formatConversation, formatMessage } from "./formatters.js";

export async function startOrReopenConversation(userId, body = {}) {
  const listingId = parsePositiveId(body?.listingId, "listingId");
  const user = Number(userId);

  return withTransaction(async (client) => {
    const listing = await convRepo.findListingForConversation(client, listingId);

    if (!listing) {
      throw new HttpError(404, "not_found", "Listing not found.");
    }

    // BR-09: an owner cannot contact themselves about their own listing.
    if (Number(listing.owner_id) === user) {
      throw new HttpError(403, "forbidden", "You cannot start a conversation about your own listing.");
    }

    // BR-14 / BR-06 / FR-30: no new conversations on unpublished, archived, or
    // suspended-owner listings.
    if (listing.owner_account_status !== "active" || listing.publication_status !== "published") {
      throw new HttpError(
        409,
        "conversation_not_allowed",
        "This listing is not open for new conversations.",
        [{ field: "listingId", reason: "unavailable" }],
      );
    }

    // BR-07: taken listings stay visible but cannot start new conversations.
    if (listing.availability !== "available") {
      throw new HttpError(409, "conversation_not_allowed", "This listing is already taken.", [
        { field: "listingId", reason: "taken" },
      ]);
    }

    // BR-08 / FR-25: at most one conversation per seeker and listing (enforced in DB).
    const newId = await convRepo.insertConversationIfAbsent(client, listingId, user);
    const conversationId = newId || (await convRepo.findConversationId(client, listingId, user));
    const row = await convRepo.findConversationRowForUser(client, conversationId, user);

    return {
      isNew: Boolean(newId),
      conversation: formatConversation(row, user),
    };
  });
}

export async function listInbox(userId) {
  const user = Number(userId);
  const rows = await convRepo.listConversationRowsForUser(pool, user);
  const conversations = rows.map((row) => formatConversation(row, user));

  return {
    conversations,
    count: conversations.length,
    unreadConversationCount: conversations.filter((c) => c.unreadCount > 0).length,
  };
}

export async function getConversation(userId, idRaw) {
  const id = parsePositiveId(idRaw, "id");
  const user = Number(userId);

  return withTransaction(async (client) => {
    // NFR-05: non-participants get the same response as a missing conversation.
    if (!(await convRepo.isParticipant(client, id, user))) {
      throw new HttpError(404, "not_found", "Conversation not found.");
    }

    await convRepo.markIncomingMessagesRead(client, id, user);

    const row = await convRepo.findConversationRowForUser(client, id, user);
    const messages = (await convRepo.listMessages(client, id)).map(formatMessage);

    return { conversation: formatConversation(row, user), messages };
  });
}

export async function sendMessage(userId, idRaw, bodyInput = {}) {
  const conversationId = parsePositiveId(idRaw, "id");
  const body = validateMessageBody(bodyInput?.body);
  const clientMessageId = validateClientMessageId(bodyInput?.clientMessageId);
  const user = Number(userId);

  return withTransaction(async (client) => {
    // Lock the conversation row so concurrent sends in this thread serialize.
    if (!(await convRepo.isParticipant(client, conversationId, user, { lock: true }))) {
      throw new HttpError(404, "not_found", "Conversation not found.");
    }

    // NFR-09: resending a failed request with the same clientMessageId returns the
    // original accepted message instead of creating a duplicate.
    if (clientMessageId) {
      const existing = await convRepo.findMessageByClientId(client, conversationId, clientMessageId);

      if (existing) {
        const message = formatMessage(existing);
        if (Number(message.senderId) !== user || message.body !== body) {
          throw new HttpError(
            409,
            "conflict",
            "This clientMessageId was already used for a different message.",
          );
        }
        const convRow = await convRepo.findConversationRowForUser(client, conversationId, user);
        return {
          message,
          conversation: formatConversation(convRow, user),
          replayed: true,
        };
      }
    }

    const inserted = await convRepo.insertMessage(client, {
      conversationId,
      senderId: user,
      body,
      clientMessageId,
    });

    await convRepo.touchConversation(client, conversationId);
    const convRow = await convRepo.findConversationRowForUser(client, conversationId, user);

    return {
      message: formatMessage(inserted),
      conversation: formatConversation(convRow, user),
      replayed: false,
    };
  });
}
