import * as authService from "../services/authService.js";

export async function register(req, res) {
  const result = await authService.register(req.body);
  res.status(201).json(result);
}

export async function login(req, res) {
  const result = await authService.login(req.body);
  res.json(result);
}

export async function logout(req, res) {
  await authService.logout(req.sessionToken);
  res.status(204).end();
}

export function me(req, res) {
  res.json({ user: req.user });
}
