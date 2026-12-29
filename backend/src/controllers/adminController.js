import * as adminService from "../services/adminService.js";

export async function listListings(req, res) {
  res.json(await adminService.listAllListings());
}

export async function getListing(req, res) {
  res.json(await adminService.getListingById(req.params.id));
}

export async function listAccounts(req, res) {
  res.json(await adminService.listAllAccounts());
}

export async function getAccount(req, res) {
  res.json(await adminService.getAccountById(req.params.id));
}

export async function unpublishListing(req, res) {
  res.json(await adminService.unpublishListing(req.user, req.params.id, req.body?.reason));
}

export async function suspendAccount(req, res) {
  res.json(await adminService.suspendAccount(req.user, req.params.id, req.body?.reason));
}

export async function listMyModerationActions(req, res) {
  res.json(await adminService.listMyModerationActions(req.user.id));
}
