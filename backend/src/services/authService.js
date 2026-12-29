import { randomUUID } from "node:crypto";
import { config } from "../config/env.js";
import { pool, withTransaction } from "../db/pool.js";
import { HttpError } from "../errors.js";
import { hashPassword, verifyPasswordConstantTime } from "../utils/password.js";
import { signSessionToken, verifySessionToken } from "../utils/jwt.js";
import {
  createUserWithRoles,
  findUserByActiveSession,
  findUserByEmailWithAuth,
} from "../repositories/userRepository.js";
import { insertSession, revokeSessionByTokenId } from "../repositories/sessionRepository.js";
import { validateLoginInput, validateRegistrationInput } from "../validation/auth.js";

async function createSessionForUser(user) {
  const tokenId = randomUUID();
  const expiresAt = new Date(Date.now() + config.sessionTtlSeconds * 1000);

  await insertSession(pool, { userId: user.id, tokenId, expiresAt });

  return signSessionToken({
    userId: user.id,
    tokenId,
    roles: user.roles,
  });
}

export async function register(input) {
  const { displayName, email, password } = validateRegistrationInput(input);
  const passwordHash = await hashPassword(password);

  let user;
  try {
    user = await withTransaction((client) =>
      createUserWithRoles(client, {
        displayName,
        email,
        passwordHash,
        roles: ["seeker", "owner"], // A-04
      }),
    );
  } catch (error) {
    if (error.code === "23505") {
      throw new HttpError(409, "email_in_use", "An account with this email already exists.");
    }
    throw error;
  }

  if (!user) {
    throw new HttpError(409, "email_in_use", "An account with this email already exists.");
  }

  const token = await createSessionForUser(user);
  return { user, token };
}

export async function login(input) {
  const { email, password } = validateLoginInput(input);
  const row = await findUserByEmailWithAuth(pool, email);
  const validPassword = await verifyPasswordConstantTime(password, row?.password_hash);

  // US02: identical response for unknown email and wrong password (no user enumeration).
  if (!row || !validPassword) {
    throw new HttpError(401, "invalid_credentials", "Invalid email or password.");
  }

  // BR-14: suspended accounts cannot log in.
  if (row.account_status !== "active") {
    throw new HttpError(403, "account_suspended", "This account is suspended.");
  }

  const user = {
    id: Number(row.id),
    displayName: row.display_name,
    email: row.email,
    roles: row.roles,
  };

  const token = await createSessionForUser(user);
  return { token, user };
}

export async function revokeSession(token) {
  const payload = verifySessionToken(token);
  if (payload?.sid) {
    await revokeSessionByTokenId(pool, payload.sid);
  }
}

export async function logout(sessionToken) {
  await revokeSession(sessionToken);
}

export async function resolveSession(token) {
  const payload = verifySessionToken(token);
  if (!payload) return null;

  const userId = Number(payload.sub);
  if (!Number.isInteger(userId) || userId <= 0 || typeof payload.sid !== "string") return null;

  // Roles and account status are read fresh from the database on every request,
  // so role removal or account suspension takes effect immediately (NFR-05, BR-14).
  return findUserByActiveSession(pool, payload.sid, userId);
}
