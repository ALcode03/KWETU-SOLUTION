import { resolveSession } from "../services/authService.js";
import { asyncHandler, HttpError } from "../errors.js";

export function extractBearerToken(req) {
  const header = req.headers.authorization || "";
  if (typeof header !== "string") return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

export const authenticate = asyncHandler(async (req, res, next) => {
  const token = extractBearerToken(req);

  if (!token) {
    throw new HttpError(401, "unauthorized", "Authentication required.");
  }

  const user = await resolveSession(token);

  if (!user) {
    throw new HttpError(401, "unauthorized", "Session is invalid or expired.");
  }

  if (user.accountStatus !== "active") {
    throw new HttpError(403, "account_suspended", "Account is not active.");
  }

  req.user = user;
  req.sessionToken = token;
  next();
});

// Populates req.user when a valid Bearer token is supplied (for public pages that
// also show extra information to owners/admins), without rejecting anonymous users.
export const optionalAuthenticate = asyncHandler(async (req, res, next) => {
  const token = extractBearerToken(req);
  if (!token) return next();

  const user = await resolveSession(token);
  if (user && user.accountStatus === "active") {
    req.user = user;
    req.sessionToken = token;
  }
  next();
});

export function requireRole(...allowed) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new HttpError(401, "unauthorized", "Authentication required."));
    }

    if (!req.user.roles.some((role) => allowed.includes(role))) {
      return next(new HttpError(403, "forbidden", "Insufficient permissions."));
    }

    next();
  };
}
