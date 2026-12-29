import { Router } from "express";
import { asyncHandler } from "../errors.js";
import { authenticate, optionalAuthenticate, requireRole } from "../middleware/auth.js";
import { uploadPhotos } from "../services/uploadService.js";
import * as listingController from "../controllers/listingController.js";

export const listingsRouter = Router();

// Reference data
listingsRouter.get("/neighborhoods", asyncHandler(listingController.listNeighborhoods));
listingsRouter.get("/property-types", asyncHandler(listingController.listPropertyTypes));

// Public browsing (FR-14/15/18/19)
listingsRouter.get("/listings", asyncHandler(listingController.listListings));
listingsRouter.get(
  "/listings/:id",
  optionalAuthenticate,
  asyncHandler(listingController.getListing),
);

// Owner dashboard
listingsRouter.get(
  "/owner/listings",
  authenticate,
  requireRole("owner"),
  asyncHandler(listingController.listOwnerListings),
);

// Create / edit / availability / archive
listingsRouter.post(
  "/listings",
  authenticate,
  requireRole("owner"),
  uploadPhotos,
  asyncHandler(listingController.createListing),
);

listingsRouter.put(
  "/listings/:id",
  authenticate,
  requireRole("owner", "admin"),
  uploadPhotos,
  asyncHandler(listingController.updateListing),
);

listingsRouter.patch(
  "/listings/:id/availability",
  authenticate,
  requireRole("owner", "admin"),
  asyncHandler(listingController.setAvailability),
);

listingsRouter.delete(
  "/listings/:id",
  authenticate,
  requireRole("owner", "admin"),
  asyncHandler(listingController.deleteListing),
);
