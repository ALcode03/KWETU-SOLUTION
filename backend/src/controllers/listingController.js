import * as listingService from "../services/listingService.js";

export async function listNeighborhoods(req, res) {
  res.json(await listingService.listNeighborhoods());
}

export async function listPropertyTypes(req, res) {
  res.json(await listingService.listPropertyTypes());
}

export async function listListings(req, res) {
  res.json(await listingService.listPublicListings(req.query));
}

export async function getListing(req, res) {
  res.json(await listingService.getListingDetail(req.params.id, req.user || null));
}

export async function listOwnerListings(req, res) {
  res.json(await listingService.listOwnerListings(req.user));
}

export async function createListing(req, res) {
  const result = await listingService.createListing(req.user, req.body, req.files || []);
  res.status(201).json(result);
}

export async function updateListing(req, res) {
  const result = await listingService.updateListing(req.user, req.params.id, req.body, req.files || []);
  res.json(result);
}

export async function setAvailability(req, res) {
  const result = await listingService.setAvailability(req.user, req.params.id, req.body?.availability);
  res.json(result);
}

export async function deleteListing(req, res) {
  await listingService.archiveListing(req.user, req.params.id);
  res.status(204).end();
}
