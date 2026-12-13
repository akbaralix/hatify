import { Router } from "express";
import {
  initTelegramSession,
  checkTelegramSession,
  loginWithTelegramWebApp,
  registerTelegramUser,
  getGoogleAuthConfig,
  loginWithGoogle,
  registerGoogleUser,
  getMe,
  logoutSession,
  updateProfile,
  checkUsernameAvailability,
  getUserProfileById,
} from "../controllers/authController.js";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/authMiddleware.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { extractRequestToken } from "../utils/tokenExtractor.js";

const router = Router();

// Login sessiyalarini ommaviy yaratib DB ni to'ldirishdan himoya
const loginInitLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30 });
const registerLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 20 });
const usernameCheckLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 60 });
// Brauzer ~2 soniyada bir tekshiradi; bu chegara oddiy foydalanishga yetarli
const loginCheckLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 90 });
const webAppLoginLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30 });
const googleLoginLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 30 });

// Ochiq yo'llar (Public)
router.post("/telegram/init", loginInitLimiter, initTelegramSession);
// POST: token va brauzer maxfiy kaliti URL va loglarga tushmasligi uchun tanada yuboriladi
router.post("/telegram/check", loginCheckLimiter, checkTelegramSession);
// Telegram Mini App ichida: Telegram imzolagan initData bilan avtomatik kirish
router.post("/telegram/webapp", webAppLoginLimiter, loginWithTelegramWebApp);
router.post("/telegram/register", registerLimiter, registerTelegramUser);
// Google: tugma uchun Client ID, Google ID token bilan kirish va yangi hisobni ro'yxatdan o'tkazish
router.get("/google/config", getGoogleAuthConfig);
router.post("/google", googleLoginLimiter, loginWithGoogle);
router.post("/google/register", registerLimiter, registerGoogleUser);
router.post("/logout", logoutSession);
router.get(
  "/check-username/:username",
  usernameCheckLimiter,
  optionalAuthMiddleware,
  checkUsernameAvailability,
);
router.get("/user/:idOrUsername", optionalAuthMiddleware, getUserProfileById);

// Himoyalangan yo'llar (JWT orqali)
/**
 * Token umuman yo'q bo'lsa (mehmon yoki tizimdan chiqqan foydalanuvchi) — bu xato emas:
 * 401 o'rniga oddiy "kirilmagan" javobi qaytadi, brauzer konsolida qizil xato chiqmaydi.
 * Token bor, lekin yaroqsiz bo'lsa — avvalgidek authMiddleware 401 qaytaradi va
 * frontend sessiyani tozalaydi.
 */
function requireTokenOrGuest(req, res, next) {
  if (extractRequestToken(req)) return authMiddleware(req, res, next);
  res.set("Cache-Control", "no-store");
  return res.json({ success: false, guest: true, user: null });
}

router.get("/me", requireTokenOrGuest, getMe);
router.put("/profile", authMiddleware, updateProfile);

export default router;
