import { Router } from "express";
import {
  initTelegramSession,
  checkTelegramSession,
  registerTelegramUser,
  getMe,
  logoutSession,
  updateProfile,
  checkUsernameAvailability,
  getUserProfileById,
} from "../controllers/authController.js";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/authMiddleware.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const router = Router();

// Login sessiyalarini ommaviy yaratib DB ni to'ldirishdan himoya
const loginInitLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30 });
const registerLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 20 });
const usernameCheckLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 60 });

// Ochiq yo'llar (Public)
router.post("/telegram/init", loginInitLimiter, initTelegramSession);
router.get("/telegram/check/:token", checkTelegramSession);
router.post("/telegram/register", registerLimiter, registerTelegramUser);
router.post("/logout", logoutSession);
router.get(
  "/check-username/:username",
  usernameCheckLimiter,
  optionalAuthMiddleware,
  checkUsernameAvailability,
);
router.get("/user/:idOrUsername", optionalAuthMiddleware, getUserProfileById);

// Himoyalangan yo'llar (JWT orqali)
router.get("/me", authMiddleware, getMe);
router.put("/profile", authMiddleware, updateProfile);

export default router;
