import * as conversationService from "../services/conversationService.js";

export async function startConversation(req, res) {
  const result = await conversationService.startOrReopenConversation(req.user.id, req.body);
  res.status(result.isNew ? 201 : 200).json({ conversation: result.conversation });
}

export async function listConversations(req, res) {
  res.json(await conversationService.listInbox(req.user.id));
}

export async function getConversation(req, res) {
  res.json(await conversationService.getConversation(req.user.id, req.params.id));
}

export async function sendMessage(req, res) {
  const result = await conversationService.sendMessage(req.user.id, req.params.id, req.body);
  res.status(result.replayed ? 200 : 201).json({
    message: result.message,
    conversation: result.conversation,
    replayed: result.replayed,
  });
}
