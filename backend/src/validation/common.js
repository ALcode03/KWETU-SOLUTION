import { HttpError } from "../errors.js";

export function fieldError(field, message) {
  return new HttpError(400, "validation_error", "Invalid input.", [{ field, message }]);
}

export function parsePositiveId(raw, field = "id", label = field) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, "validation_error", "Invalid identifier.", [
      { field, message: `${label} must be a positive integer.` },
    ]);
  }
  return id;
}
