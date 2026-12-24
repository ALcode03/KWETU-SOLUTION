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

export function validateNeighborhood(value) {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";

  if (name.length < 1 || name.length > 100) {
    throw fieldError("neighborhood", "Neighborhood must be between 1 and 100 characters.");
  }

  return name;
}

export function validateDescription(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  if (typeof value !== "string") {
    throw fieldError("description", "Description must be text.");
  }

  const description = value.trim();

  if (description.length > 2000) {
    throw fieldError("description", "Description must be 2000 characters or fewer.");
  }

  return description || null;
}

export function validateDailyPrice(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const raw = typeof value === "number" ? value : typeof value === "string" ? value.trim() : NaN;

  if (typeof raw !== "number" && (typeof raw !== "string" || !/^\d+(\.\d{1,2})?$/.test(raw))) {
    throw fieldError("dailyPriceUsd", "Daily price must be a positive number with at most 2 decimals.");
  }

  const price = Number(raw);

  if (!Number.isFinite(price) || price <= 0 || price > 99999999.99) {
    throw fieldError("dailyPriceUsd", "Daily price must be greater than 0.");
  }

  return price;
}

export function validateAcceptsLongStay(value) {
  if (value === undefined || value === null || value === "") {
    return false;
  }

  if (typeof value === "boolean") return value;
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;

  throw fieldError("acceptsLongStay", "Long stay must be true or false.");
}

export function validateAvailability(value) {
  if (value !== "available" && value !== "taken") {
    throw fieldError("availability", "Availability must be 'available' or 'taken'.");
  }

  return value;
}

// BR-02 + BR-03: all listing field errors are returned together (FR-08).
export function validateListingFields(body, { requireNeighborhoodAndType = true } = {}) {
  const details = [];
  let neighborhood = null;
  let propertyTypeId = null;
  let propertyTypeName = null;
  let dailyPriceUsd = null;
  let acceptsLongStay = false;
  let description = null;

  for (const [key, validator, assign] of [
    ["neighborhood", validateNeighborhood, (v) => { neighborhood = v; }],
    ["dailyPriceUsd", validateDailyPrice, (v) => { dailyPriceUsd = v; }],
    ["acceptsLongStay", validateAcceptsLongStay, (v) => { acceptsLongStay = v; }],
    ["description", validateDescription, (v) => { description = v; }],
  ]) {
    try {
      assign(validator(body?.[key]));
    } catch (error) {
      details.push(...(error.details || [{ field: key, message: error.message }]));
    }
  }

  const rawTypeId = body?.propertyTypeId;
  const rawTypeName = body?.propertyType;

  if (rawTypeId !== undefined && rawTypeId !== null && rawTypeId !== "") {
    const id = Number(rawTypeId);
    if (Number.isInteger(id) && id > 0) {
      propertyTypeId = id;
    } else {
      details.push({ field: "propertyTypeId", message: "Property type ID must be a positive integer." });
    }
  }

  if (typeof rawTypeName === "string" && rawTypeName.trim()) {
    propertyTypeName = rawTypeName.trim();
  }

  if (requireNeighborhoodAndType) {
    if (!neighborhood) {
      details.push({ field: "neighborhood", message: "Neighborhood is required." });
    }
    if (!propertyTypeId && !propertyTypeName) {
      details.push({
        field: "propertyType",
        message: "Choose a property type from the fixed list.",
      });
    }
  }

  // BR-03: at least one offer is required.
  if (dailyPriceUsd === null && !acceptsLongStay) {
    details.push({
      field: "offer",
      message: "Provide a daily price, offer long stay, or both.",
    });
  }

  if (details.length > 0) {
    throw new HttpError(400, "validation_error", "Invalid listing details.", details);
  }

  return { neighborhood, propertyTypeId, propertyTypeName, dailyPriceUsd, acceptsLongStay, description };
}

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

// BR-13: every administrator action records a reason and a date.
export function validateModerationReason(value) {
  const reason = typeof value === "string" ? value.trim() : "";

  if (reason.length < 5 || reason.length > 1000) {
    throw fieldError("reason", "A reason between 5 and 1000 characters is required.");
  }

  return reason;
}
