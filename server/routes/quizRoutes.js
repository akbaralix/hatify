import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { createRateLimiter, userOrIpKey } from "../middleware/rateLimit.js";
import { createConcurrencyGate } from "../middleware/concurrencyGate.js";
import {
  createQuizGame,
  getMyQuizGames,
  getPublicQuizGames,
  getQuizGameById,
  updateQuizGame,
  toggleQuizVisibility,
  deleteQuizGame,
  createGameSession,
  getActiveHostSession,
  joinByPin,
  getSessionResults,
  endGameSession,
} from "../controllers/quizController.js";
import {
  copyLibraryQuiz,
  getLibraryFilters,
  getLibraryQuizzes,
} from "../controllers/libraryController.js";
import { generateAiQuiz, generateAiSlides } from "../controllers/aiController.js";

const router = express.Router();

// AI so'rovlari pullik — suiiste'moldan himoya (foydalanuvchi boshiga 10 daqiqada 15 ta)
const aiLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 15,
  keyFn: userOrIpKey,
  message: "AI so'rovlari limiti tugadi. Iltimos, bir necha daqiqadan so'ng qayta urinib ko'ring.",
});

// PIN'ni ketma-ket terib faol o'yinlarni topishdan himoya: faqat noto'g'ri PIN'lar sanaladi,
// shuning uchun bitta IP ortidagi butun sinf (maktab NAT) to'g'ri PIN bilan bemalol kiradi
const joinPinLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 40,
  skipSuccessfulRequests: true,
  message: "Noto'g'ri PIN juda ko'p kiritildi. Birozdan so'ng qayta urinib ko'ring.",
});

// Bir vaqtdagi AI generatsiyalar chegarasi: har biri 12 MB gacha tana va ~10-60 s Gemini so'rovi.
// Cheklovsiz 50 ta parallel PDF so'rovi serverning butun xotirasini egallab, uni yiqitardi.
const aiConcurrencyGate = createConcurrencyGate({
  max: Number(process.env.AI_MAX_CONCURRENT) || 12,
  message: "AI hozir juda band. Bir necha soniyadan so'ng qayta urinib ko'ring.",
});

// server.js bu yo'l uchun umumiy 1 MB JSON o'quvchisini o'tkazib yuboradi
export const AI_QUIZ_GENERATE_PATH = "/api/quiz/ai/generate";
// Slayd PDF'i base64 ko'rinishida keladi (8 MB fayl ≈ 10.7 MB) — limit faqat
// tizimga kirgan va AI limiti tugamagan foydalanuvchi uchun qo'llanadi
const aiSourceJsonParser = express.json({ limit: "12mb" });

// AI yordamida test / True-False va slayd generatsiya (himoyalangan)
router.post(
  "/ai/generate",
  authMiddleware,
  // Band bo'lgani uchun rad etilgan so'rov foydalanuvchining AI limitidan yemasin
  aiConcurrencyGate,
  aiLimiter,
  aiSourceJsonParser,
  generateAiQuiz,
);
router.post("/ai/slides", authMiddleware, aiConcurrencyGate, aiLimiter, generateAiSlides);

// Ommaviy viktorinalar (/:id dan oldin bo'lishi shart)
router.get("/public", getPublicQuizGames);
// Hatify to'plami (tayyor viktorinalar)
router.get("/library", getLibraryQuizzes);
router.get("/library/filters", getLibraryFilters);
router.post("/:id/copy", authMiddleware, copyLibraryQuiz);

// Viktorina CRUD (himoyalangan)
router.post("/", authMiddleware, createQuizGame);

router.get("/my", authMiddleware, getMyQuizGames);
router.get("/:id", authMiddleware, getQuizGameById);
router.put("/:id", authMiddleware, updateQuizGame);
router.patch("/:id/visibility", authMiddleware, toggleQuizVisibility);
router.delete("/:id", authMiddleware, deleteQuizGame);

// Sessiya
router.post("/:quizId/session", authMiddleware, createGameSession);
router.get("/session/active", authMiddleware, getActiveHostSession);
router.post("/session/:sessionId/end", authMiddleware, endGameSession);
router.get("/join/:pin", joinPinLimiter, joinByPin);
router.get("/session/:sessionId/results", authMiddleware, getSessionResults);

export default router;
