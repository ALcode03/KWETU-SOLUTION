import { HttpError } from "./errors.js";

function fieldError(field, message) {
  return new HttpError(400, "validation_error", "Invalid input.", [{ field, message }]);
}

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

export function validatePassword(value) {
  if (typeof value !== "string" || value.length < 8 || value.length > 128) {
    throw fieldError("password", "Password must be between 8 and 128 characters.");
  }

  return value;
}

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
