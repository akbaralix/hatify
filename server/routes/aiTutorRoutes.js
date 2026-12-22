import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { createRateLimiter, userOrIpKey } from "../middleware/rateLimit.js";
import { createConcurrencyGate } from "../middleware/concurrencyGate.js";
import { MAX_UPLOAD_BYTES } from "../services/aiTutor/materialIntake.js";
import {
  analyzeSession,
  completeSession,
  createLiveToken,
  createSession,
  deleteSession,
  getMaterialFile,
  getMaterialImage,
  getSession,
  getTranscript,
  listSessions,
  precheckUpload,
  removeMaterial,
  restartSession,
  saveMessages,
  submitAnswer,
  updateSession,
  uploadMaterial,
} from "../controllers/aiTutorController.js";

/**
 * Hatify AI Tutor marshrutlari (/api/ai-tutor). Hammasi himoyalangan: foydalanuvchi faqat
 * o'z darslari bilan ishlaydi. Pullik AI amallarining har biri alohida limitga ega.
 */
const router = express.Router();
const TEN_MIN = 10 * 60 * 1000;

const limiter = (max, message, windowMs = TEN_MIN) =>
  createRateLimiter({ windowMs, max, keyFn: userOrIpKey, message });

const createLimiter = limiter(30, "Juda ko'p dars yaratildi. Birozdan so'ng qayta urinib ko'ring.");
const uploadLimiter = limiter(40, "Juda ko'p fayl yuklandi. Birozdan so'ng qayta urinib ko'ring.");
const analyzeLimiter = limiter(
  8,
  "Tahlillar limiti tugadi. Bir soatdan so'ng qayta urinib ko'ring.",
  60 * 60 * 1000,
);
const liveLimiter = limiter(30, "Ovozli darsga ulanishlar juda ko'p. Birozdan so'ng qayta urinib ko'ring.");
const answerLimiter = limiter(60, "Baholash so'rovlari juda ko'p. Birozdan so'ng qayta urinib ko'ring.");
const completeLimiter = limiter(15, "Juda ko'p so'rov yuborildi. Birozdan so'ng qayta urinib ko'ring.");
const messageLimiter = limiter(400, "Juda ko'p so'rov yuborildi. Birozdan so'ng qayta urinib ko'ring.");

// Fayl tahlili (ZIP ochish, slayd o'qish) xotira talab qiladi — bir vaqtdagi yuklashlar chegarasi
const uploadGate = createConcurrencyGate({
  max: 4,
  message: "Server hozir boshqa fayllarni qayta ishlamoqda. Bir necha soniyadan so'ng qayta urinib ko'ring.",
});
const rawUpload = express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES + 64 * 1024 });

router.use(authMiddleware);

router.get("/sessions", listSessions);
router.post("/sessions", createLimiter, createSession);
router.get("/sessions/:id", getSession);
router.patch("/sessions/:id", updateSession);
router.delete("/sessions/:id", deleteSession);
router.get("/sessions/:id/messages", getTranscript);

router.post(
  "/sessions/:id/materials",
  uploadLimiter,
  precheckUpload,
  uploadGate,
  rawUpload,
  uploadMaterial,
);
router.delete("/sessions/:id/materials/:mid", removeMaterial);
router.get("/sessions/:id/materials/:mid/images/:imgId", getMaterialImage);
router.get("/sessions/:id/materials/:mid/file", getMaterialFile);

router.post("/sessions/:id/analyze", analyzeLimiter, analyzeSession);
router.post("/sessions/:id/live-token", liveLimiter, createLiveToken);
router.post("/sessions/:id/messages", messageLimiter, saveMessages);
router.post("/sessions/:id/answers", answerLimiter, submitAnswer);
router.post("/sessions/:id/complete", completeLimiter, completeSession);
router.post("/sessions/:id/restart", completeLimiter, restartSession);

export default router;
