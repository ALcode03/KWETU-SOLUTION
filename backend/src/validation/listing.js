import { HttpError } from "../errors.js";
import { fieldError, parsePositiveId } from "./common.js";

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

export function validateListingFilters(query = {}) {
  const { propertyType, availability, neighborhood, offer } = query;

  if (propertyType !== undefined && propertyType !== "" && String(propertyType).length > 100) {
    throw fieldError("propertyType", "Property type filter must be at most 100 characters.");
  }

  const result = {
    propertyType: propertyType !== undefined && propertyType !== "" ? String(propertyType) : undefined,
    availability: availability !== undefined && availability !== "" ? validateAvailability(availability) : undefined,
    neighborhood:
      neighborhood !== undefined && neighborhood !== "" ? validateNeighborhood(String(neighborhood)) : undefined,
    offer: undefined,
  };

  if (offer !== undefined && offer !== "") {
    if (offer !== "daily" && offer !== "long_stay") {
      throw new HttpError(400, "validation_error", "Invalid offer filter.", [
        { field: "offer", message: "Offer must be 'daily' or 'long_stay'." },
      ]);
    }
    result.offer = offer;
  }

  return result;
}

export function parseRemovePhotoIds(raw) {
  if (raw === undefined || raw === null || raw === "") return [];

  let values = raw;
  if (typeof raw === "string") {
    try {
      values = JSON.parse(raw);
    } catch {
      values = raw.split(",");
    }
  }

  if (!Array.isArray(values)) {
    throw new HttpError(400, "validation_error", "Invalid photo removal list.", [
      { field: "removePhotoIds", message: "Provide an array of photo IDs." },
    ]);
  }

  return values.map((value) => parsePositiveId(value, "removePhotoIds", "Photo ID"));
}

export function mergeListingFieldsForUpdate(body, existing) {
  const pick = (key, fallback) => (Object.hasOwn(body || {}, key) ? body[key] : fallback);

  const merged = {
    neighborhood: pick("neighborhood", existing.neighborhood_name),
    dailyPriceUsd: pick("dailyPriceUsd", existing.daily_price_usd),
    acceptsLongStay: pick("acceptsLongStay", existing.accepts_long_stay),
    description: pick("description", existing.description),
  };

  if (Object.hasOwn(body || {}, "propertyTypeId") && body.propertyTypeId !== "" && body.propertyTypeId !== null) {
    merged.propertyTypeId = body.propertyTypeId;
  } else {
    merged.propertyType = pick("propertyType", existing.property_type_name);
  }

  return merged;
}
