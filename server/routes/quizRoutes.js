import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import {
  createQuizGame,
  getMyQuizGames,
  getPublicQuizGames,
  getQuizGameById,
  updateQuizGame,
  toggleQuizVisibility,
  deleteQuizGame,
  generateAiQuiz,
  generateAiSlides,
  createGameSession,
  joinByPin,
  getSessionResults,
  endGameSession,
} from "../controllers/quizController.js";

const router = express.Router();

// AI yordamida test / True-False va slayd generatsiya (himoyalangan)
router.post("/ai/generate", authMiddleware, generateAiQuiz);
router.post("/ai/slides", authMiddleware, generateAiSlides);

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
router.post("/session/:sessionId/end", authMiddleware, endGameSession);
router.get("/join/:pin", joinByPin);
router.get("/session/:sessionId/results", getSessionResults);

export default router;
