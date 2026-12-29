import { config } from "../config/env.js";
import { HttpError } from "../errors.js";
import { formatMegabytes } from "../utils/fileSignature.js";
import { logger } from "../utils/logger.js";

export function notFoundHandler(req, res, next) {
  next(new HttpError(404, "not_found", "Endpoint not found."));
}

function sendError(res, status, code, message, details) {
  return res.status(status).json({
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
  });
}

function handleMulterError(error, res) {
  let status = 400;
  let message;

  switch (error.code) {
    case "LIMIT_FILE_SIZE":
      status = 413;
      message = `Each photo must be ${formatMegabytes(config.maxPhotoBytes)} or smaller.`;
      break;
    case "LIMIT_FILE_COUNT":
    case "LIMIT_FIELD_COUNT":
    case "LIMIT_TOO_MANY_FIELDS":
      message = `Too many files or fields were uploaded (maximum ${config.maxPhotosPerListing} photos per listing).`;
      break;
    case "LIMIT_UNEXPECTED_FILE":
      message = `Unexpected file field. Upload photos in the "photos" field (maximum ${config.maxPhotosPerListing} files).`;
      break;
    default:
      message = "Photo upload failed. Please choose JPEG, PNG, or WebP photos.";
  }

  return sendError(res, status, "upload_error", message, [{ field: "photos", message }]);
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof HttpError) {
    return sendError(res, error.status, error.publicCode, error.message, error.details);
  }

  if (error?.name === "MulterError") {
    return handleMulterError(error, res);
  }

  // Malformed JSON or oversized JSON bodies must return 4xx, never 500.
  if (error?.type === "entity.parse.failed") {
    return sendError(res, 400, "invalid_json", "Request body must be valid JSON.");
  }
  if (error?.type === "entity.too.large" || error?.status === 413) {
    return sendError(res, 413, "payload_too_large", "Request body is too large.");
  }
  if (typeof error?.type === "string" && error.status >= 400 && error.status < 500) {
    return sendError(res, error.status, "bad_request", "The request body could not be read.");
  }

  // PostgreSQL SQLSTATE codes mapped to clean API errors (no SQL text leaked).
  if (error?.code === "23505") {
    return sendError(res, 409, "conflict", "A record with these details already exists.");
  }
  if (error?.code === "23503") {
    return sendError(res, 409, "conflict", "This action conflicts with related records.");
  }
  if (error?.code === "23502" || error?.code === "23514" || error?.code === "22P02") {
    return sendError(res, 400, "validation_error", "Invalid data provided.");
  }
  if (["ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT", "08001", "08006", "57P01"].includes(error?.code)) {
    logger.error("Database connectivity error", { requestId: req.id, error });
    return sendError(res, 503, "database_unavailable", "Database temporarily unavailable. Please try again.");
  }

  logger.error("Unhandled request error", {
    requestId: req.id,
    method: req.method,
    path: String(req.originalUrl || "").split("?")[0],
    error,
  });

  return sendError(res, 500, "internal_error", "Internal server error.");
}
