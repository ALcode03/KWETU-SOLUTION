import { HttpError } from "../errors.js";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  getPasswordPolicyErrors,
} from "../utils/password.js";
import { fieldError } from "./common.js";

export function validateDisplayName(value) {
  const name = typeof value === "string" ? value.trim() : "";

  if (name.length < 1 || name.length > 100) {
    throw fieldError("displayName", "Display name must be between 1 and 100 characters.");
  }

  return name;
}

export function validateEmail(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";

  if (!email || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw fieldError("email", "Enter a valid email address.");
  }

  return email;
}

// Registration password rule: 8–128 characters AND at least one capital letter (A-Z).
export function validatePassword(value) {
  const errors = getPasswordPolicyErrors(value);
  if (errors.length > 0) {
    throw fieldError("password", errors[0]);
  }
  return value;
}

export { PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH };

// Collect every field error at once so the user does not have to resubmit repeatedly (FR-08).
export function validateRegistrationInput(body) {
  const details = [];
  let displayName;
  let email;
  let password;

  for (const [key, validator, assign] of [
    ["displayName", validateDisplayName, (v) => { displayName = v; }],
    ["email", validateEmail, (v) => { email = v; }],
    ["password", validatePassword, (v) => { password = v; }],
  ]) {
    try {
      assign(validator(body?.[key]));
    } catch (error) {
      details.push(...(error.details || [{ field: key, message: error.message }]));
    }
  }

  if (details.length > 0) {
    throw new HttpError(400, "validation_error", "Invalid input.", details);
  }

  return { displayName, email, password };
}

// Login only checks presence — complexity rules apply to new passwords, never to
// logging in with an already-issued password hash.
export function validateLoginInput(body) {
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";

  if (!email || !password) {
    throw new HttpError(400, "validation_error", "Email and password are required.", [
      ...(!email ? [{ field: "email", message: "Email is required." }] : []),
      ...(!password ? [{ field: "password", message: "Password is required." }] : []),
    ]);
  }

  return { email, password };
}
