import { Router } from "express";
import { asyncHandler } from "../errors.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import * as adminController from "../controllers/adminController.js";

export const adminRouter = Router();

adminRouter.get(
  "/me/moderation-actions",
  authenticate,
  asyncHandler(adminController.listMyModerationActions),
);

// Every /api/admin/* endpoint requires an authenticated administrator (NFR-05).
adminRouter.use("/admin", authenticate, requireRole("admin"));

adminRouter.get("/admin/listings", asyncHandler(adminController.listListings));
adminRouter.get("/admin/listings/:id", asyncHandler(adminController.getListing));
adminRouter.post("/admin/listings/:id/unpublish", asyncHandler(adminController.unpublishListing));
adminRouter.get("/admin/accounts", asyncHandler(adminController.listAccounts));
adminRouter.get("/admin/accounts/:id", asyncHandler(adminController.getAccount));
adminRouter.post("/admin/accounts/:id/suspend", asyncHandler(adminController.suspendAccount));
