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
// Brauzer ~2 soniyada bir tekshiradi; bu chegara oddiy foydalanishga yetarli
const loginCheckLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 90 });

// Ochiq yo'llar (Public)
router.post("/telegram/init", loginInitLimiter, initTelegramSession);
// POST: token va brauzer maxfiy kaliti URL va loglarga tushmasligi uchun tanada yuboriladi
router.post("/telegram/check", loginCheckLimiter, checkTelegramSession);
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
