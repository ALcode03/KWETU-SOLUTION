import { Router } from "express";
import { asyncHandler } from "../errors.js";
import { authenticate } from "../middleware/auth.js";
import * as messageController from "../controllers/messageController.js";

export const messagesRouter = Router();

// Guard only /conversations paths (never a bare router.use() mounted at /api,
// which would swallow 404s for unrelated unknown endpoints).
messagesRouter.use("/conversations", authenticate);

messagesRouter.post("/conversations", asyncHandler(messageController.startConversation));
messagesRouter.get("/conversations", asyncHandler(messageController.listConversations));
messagesRouter.get("/conversations/:id", asyncHandler(messageController.getConversation));
messagesRouter.post("/conversations/:id/messages", asyncHandler(messageController.sendMessage));
