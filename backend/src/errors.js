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
