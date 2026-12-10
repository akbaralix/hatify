import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { createRateLimiter, userOrIpKey } from "../middleware/rateLimit.js";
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
import { generateAiQuiz, generateAiSlides } from "../controllers/aiController.js";

const router = express.Router();

// AI so'rovlari pullik — suiiste'moldan himoya (foydalanuvchi boshiga 10 daqiqada 15 ta)
const aiLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 15,
  keyFn: userOrIpKey,
  message: "AI so'rovlari limiti tugadi. Iltimos, bir necha daqiqadan so'ng qayta urinib ko'ring.",
});

// AI yordamida test / True-False va slayd generatsiya (himoyalangan)
router.post("/ai/generate", authMiddleware, aiLimiter, generateAiQuiz);
router.post("/ai/slides", authMiddleware, aiLimiter, generateAiSlides);

// Ommaviy viktorinalar (/:id dan oldin bo'lishi shart)
router.get("/public", getPublicQuizGames);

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
router.get("/join/:pin", joinByPin);
router.get("/session/:sessionId/results", getSessionResults);

export default router;
