import { resolveSession } from "../auth.js";
import { asyncHandler, HttpError } from "../errors.js";

function extractToken(req) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  return scheme === "Bearer" && token ? token : null;
}

export const authenticate = asyncHandler(async (req, res, next) => {
  const token = extractToken(req);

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
