import { Router } from "express";
import { pool } from "../db.js";
import {
  createSession,
  hashPassword,
  revokeSession,
  verifyPassword,
  verifyPasswordConstantTime,
} from "../auth.js";
import { asyncHandler, HttpError } from "../errors.js";
import { authenticate } from "../middleware/auth.js";
import { validateRegistrationInput } from "../validation.js";

export const authRouter = Router();

authRouter.post(
  "/register",
  asyncHandler(async (req, res) => {
    const { displayName, email, password } = validateRegistrationInput(req.body);
    const passwordHash = await hashPassword(password);

    const client = await pool.connect();
    let createdUser;

    try {
      await client.query("BEGIN");

      const statusResult = await client.query(
        "SELECT id FROM account_statuses WHERE code = 'active'",
      );
      const activeStatusId = statusResult.rows[0]?.id;

      if (!activeStatusId) {
        throw new Error("Missing 'active' account status seed.");
      }

      const userResult = await client.query(
        `INSERT INTO users (display_name, email, password_hash, account_status_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING
         RETURNING id, display_name, email`,
        [displayName, email, passwordHash, activeStatusId],
      );

      if (userResult.rows.length === 0) {
        throw new HttpError(409, "email_in_use", "An account with this email already exists.");
      }

      createdUser = userResult.rows[0];

      // A-04: one account can act as both seeker and owner.
      await client.query(
        `INSERT INTO user_roles (user_id, role_id)
         SELECT $1, id FROM roles WHERE name IN ('seeker', 'owner')`,
        [createdUser.id],
      );

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    const roles = ["seeker", "owner"];
    const token = await createSession({ id: createdUser.id, roles });

    res.status(201).json({
      user: {
        id: Number(createdUser.id),
        displayName: createdUser.display_name,
        email: createdUser.email,
        roles,
      },
      token,
    });
  }),
);

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!email || !password) {
      throw new HttpError(400, "validation_error", "Email and password are required.", [
        ...(!email ? [{ field: "email", message: "Email is required." }] : []),
        ...(!password ? [{ field: "password", message: "Password is required." }] : []),
      ]);
    }

    const { rows } = await pool.query(
      `SELECT u.id, u.display_name, u.email, u.password_hash,
              st.code AS account_status,
              COALESCE(array_agg(r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles
         FROM users u
         LEFT JOIN account_statuses st ON st.id = u.account_status_id
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
        WHERE u.email = $1
        GROUP BY u.id, st.code`,
      [email],
    );

    const user = rows[0];
    const validPassword = await verifyPasswordConstantTime(password, user?.password_hash);

    // US02: do not reveal whether the email or the password was wrong.
    if (!user || !validPassword) {
      throw new HttpError(401, "invalid_credentials", "Invalid email or password.");
    }

    // BR-14: suspended accounts cannot log in.
    if (user.account_status !== "active") {
      throw new HttpError(403, "account_suspended", "This account is suspended.");
    }

    const token = await createSession(user);

    res.json({
      token,
      user: {
        id: Number(user.id),
        displayName: user.display_name,
        email: user.email,
        roles: user.roles,
      },
    });
  }),
);

authRouter.post(
  "/logout",
  authenticate,
  asyncHandler(async (req, res) => {
    await revokeSession(req.sessionToken);
    res.status(204).end();
  }),
);

authRouter.get("/me", authenticate, (req, res) => {
  res.json({ user: req.user });
});
