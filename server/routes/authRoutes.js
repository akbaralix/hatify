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
import { createRateLimiter, userOrIpKey } from "../middleware/rateLimit.js";
import { requireDb } from "../middleware/requireDb.js";
import { extractRequestToken } from "../utils/tokenExtractor.js";
import { MINUTE_MS } from "../config/constants.js";

const router = Router();

/** Kirish tasdiqlanishini kutayotgan brauzer shu yo'lni qayta-qayta so'raydi. */
export const LOGIN_CHECK_PATH = "/telegram/check";

/**
 * Kirish limitlari IP bo'yicha, maktabda esa butun sinf (ba'zan bir nechta sinf) bitta IP ortida
 * turadi. Shuning uchun ular bir vaqtda kirayotgan bir necha sinfga yetadi; sessiyani taxmin qilib
 * bo'lmaydi (160 bitli token + brauzer kaliti), limit faqat bazani to'ldirishdan saqlaydi.
 */
const LOGINS_PER_IP = { windowMs: 10 * MINUTE_MS, max: 300 };
const loginInitLimiter = createRateLimiter(LOGINS_PER_IP);
const registerLimiter = createRateLimiter(LOGINS_PER_IP);
const webAppLoginLimiter = createRateLimiter(LOGINS_PER_IP);
const googleLoginLimiter = createRateLimiter(LOGINS_PER_IP);
// Har bir kutayotgan brauzer daqiqasiga 12-25 marta tekshiradi (src/pages/login/pollDelay.js)
const loginCheckLimiter = createRateLimiter({ windowMs: MINUTE_MS, max: 3000 });
const usernameCheckLimiter = createRateLimiter({
  windowMs: MINUTE_MS,
  max: 60,
  keyFn: userOrIpKey,
});

/**
 * Token umuman yo'q bo'lsa (mehmon yoki tizimdan chiqqan foydalanuvchi) — bu xato emas:
 * 401 o'rniga oddiy "kirilmagan" javobi qaytadi, brauzer konsolida qizil xato chiqmaydi.
 * Token bor, lekin yaroqsiz bo'lsa — avvalgidek authMiddleware 401 qaytaradi va
 * frontend sessiyani tozalaydi.
 */
function answerGuest(req, res, next) {
  if (extractRequestToken(req)) return next();
  res.set("Cache-Control", "no-store");
  return res.json({ success: false, guest: true, user: null });
}

// Bazasiz ham ishlaydigan yo'llar
router.get("/google/config", getGoogleAuthConfig);
router.post("/logout", logoutSession);
router.get("/me", answerGuest, requireDb, authMiddleware, getMe);

router.use(requireDb);

// Ochiq yo'llar (Public)
router.post("/telegram/init", loginInitLimiter, initTelegramSession);
// POST: token va brauzer maxfiy kaliti URL va loglarga tushmasligi uchun tanada yuboriladi
router.post(LOGIN_CHECK_PATH, loginCheckLimiter, checkTelegramSession);
// Telegram Mini App ichida: Telegram imzolagan initData bilan avtomatik kirish
router.post("/telegram/webapp", webAppLoginLimiter, loginWithTelegramWebApp);
router.post("/telegram/register", registerLimiter, registerTelegramUser);
// Google: tugma uchun Client ID, Google ID token bilan kirish va yangi hisobni ro'yxatdan o'tkazish
router.post("/google", googleLoginLimiter, loginWithGoogle);
router.post("/google/register", registerLimiter, registerGoogleUser);
router.get(
  "/check-username/:username",
  optionalAuthMiddleware,
  usernameCheckLimiter,
  checkUsernameAvailability,
);
router.get("/user/:idOrUsername", optionalAuthMiddleware, getUserProfileById);

// Himoyalangan yo'llar (JWT orqali)
router.put("/profile", authMiddleware, updateProfile);

export default router;
