import { Router } from "express";
import { asyncHandler } from "../errors.js";
import { authenticate } from "../middleware/auth.js";
import { loginRateLimiter, registerRateLimiter } from "../middleware/rateLimit.js";
import * as authController from "../controllers/authController.js";

export const authRouter = Router();

authRouter.post(
  "/register",
  registerRateLimiter,
  asyncHandler(authController.register),
);

authRouter.post(
  "/login",
  loginRateLimiter,
  asyncHandler(authController.login),
);

authRouter.post("/logout", authenticate, asyncHandler(authController.logout));
authRouter.get("/me", authenticate, authController.me);
