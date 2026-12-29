import { fieldError } from "./common.js";

// BR-13: every administrator action records a reason and a date.
export function validateModerationReason(value) {
  const reason = typeof value === "string" ? value.trim() : "";

  if (reason.length < 5 || reason.length > 1000) {
    throw fieldError("reason", "A reason between 5 and 1000 characters is required.");
  }

  return reason;
}
