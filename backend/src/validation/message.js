import { fieldError } from "./common.js";

export function validateMessageBody(value) {
  if (typeof value !== "string") {
    throw fieldError("body", "Message must be text.");
  }

  const body = value.trim();

  if (body.length < 1 || body.length > 2000) {
    throw fieldError("body", "Message must be between 1 and 2000 characters.");
  }

  return body;
}

export function validateClientMessageId(value) {
  if (value === undefined || value === null || value === "") return null;

  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw fieldError("clientMessageId", "clientMessageId must be a UUID.");
  }

  return value.toLowerCase();
}
