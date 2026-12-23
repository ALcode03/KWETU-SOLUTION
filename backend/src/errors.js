export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.publicCode = code;
    this.details = details;
  }
}

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof HttpError) {
    return res.status(error.status).json({
      error: {
        code: error.publicCode,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
      },
    });
  }

  // Multer upload errors (FR-09: report upload failures clearly).
  if (error.name === "MulterError") {
    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? "Each photo must be 5 MB or smaller."
        : error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE"
          ? "Too many photos were uploaded."
          : "Photo upload failed.";

    return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
      error: {
        code: "upload_error",
        message,
        details: [{ field: "photos", message }],
      },
    });
  }

  // PostgreSQL unique constraint violation.
  if (error.code === "23505") {
    return res.status(409).json({
      error: {
        code: "conflict",
        message: "A record with these details already exists.",
      },
    });
  }

  console.error("Unhandled error:", error);
  return res.status(500).json({
    error: {
      code: "internal_error",
      message: "Internal server error.",
    },
  });
}
