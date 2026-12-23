import mongoose from "mongoose";
import { TUTOR_AUDIENCES } from "../../services/aiTutor/classroom.js";

/**
 * Hatify AI Tutor — bitta o'quv sessiyasi (dars).
 *
 * Hayot sikli: draft (fayllar yuklanmoqda) → analyzing (Gemini tahlili) → ready (dars rejasi
 * tayyor) → in_progress (ovozli dars) → completed (yakuniy hisobot). Tahlil xatosi — failed.
 *
 * Katta matnlar (hujjat mazmuni) AiTutorMaterial'da, suhbat yozuvi AiTutorMessage'da —
 * sessiya hujjati ro'yxatlar uchun yengil qoladi.
 */
export const TUTOR_LEVELS = Object.freeze(["beginner", "intermediate", "advanced"]);
export const TUTOR_LANGUAGES = Object.freeze(["uz", "ru", "en"]);
export const TUTOR_STATUSES = Object.freeze([
  "draft",
  "analyzing",
  "ready",
  "in_progress",
  "completed",
  "failed",
]);
export const TUTOR_PHASES = Object.freeze(["overview", "teaching", "exam", "finished"]);
export const TUTOR_VERDICTS = Object.freeze(["correct", "partial", "incorrect", "skipped"]);

const progressSchema = new mongoose.Schema(
  {
    phase: { type: String, enum: TUTOR_PHASES, default: "overview" },
    sectionIndex: { type: Number, default: 0 },
    completedSections: { type: [Number], default: [] },
    currentQuestionId: { type: String, default: "" },
    // Sinf rejimi: hozir savol-javobda qatnashayotgan talaba
    currentStudent: { type: String, default: "", maxlength: 60 },
    // Ma'ruza qismida ustoz qancha gapirgani (soniya) — kamida 6, ko'pi bilan 15 daqiqa
    lectureSeconds: { type: Number, default: 0, min: 0 },
    // Gemini Live seansini uzilishdan keyin davom ettirish uchun (taxminan 2 soat amal qiladi)
    resumeHandle: { type: String, default: "" },
    resumeHandleAt: { type: Date, default: null },
    lastActiveAt: { type: Date, default: null },
  },
  { _id: false },
);

const evaluationSchema = new mongoose.Schema(
  {
    questionId: { type: String, required: true },
    // Sinf rejimi: savolga javob bergan talaba (shaxsiy rejimda bo'sh)
    studentName: { type: String, default: "", maxlength: 60 },
    question: { type: String, default: "" },
    answerText: { type: String, default: "" },
    mode: { type: String, enum: ["voice", "text", "mixed"], default: "voice" },
    liveVerdict: { type: String, default: "" },
    liveSummary: { type: String, default: "" },
    // 0..10 mezonlar; examples — savol misol talab qilmasa null
    scores: {
      factual: { type: Number, default: 0 },
      understanding: { type: Number, default: 0 },
      completeness: { type: Number, default: 0 },
      examples: { type: Number, default: null },
      clarity: { type: Number, default: 0 },
    },
    score: { type: Number, default: 0 }, // 0..100
    verdict: { type: String, enum: TUTOR_VERDICTS, default: "skipped" },
    correctPoints: { type: [String], default: [] },
    missingPoints: { type: [String], default: [] },
    improvements: { type: [String], default: [] },
    betterExample: { type: String, default: "" },
    recommendation: { type: String, default: "" },
    feedback: { type: String, default: "" },
    evaluatedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const aiTutorSessionSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    level: { type: String, enum: TUTOR_LEVELS, default: "beginner" },
    language: { type: String, enum: TUTOR_LANGUAGES, default: "uz" },
    // individual — bitta o'quvchi; class — o'qituvchi darsda butun auditoriyaga yoqadi
    audience: { type: String, enum: TUTOR_AUDIENCES, default: "individual" },
    status: { type: String, enum: TUTOR_STATUSES, default: "draft" },
    // Tahlil bosqichi (UI dagi jarayon ko'rsatkichi uchun)
    stage: { type: String, default: "" },
    error: { type: String, default: "", maxlength: 400 },
    materialCount: { type: Number, default: 0 },
    analysisStartedAt: { type: Date, default: null },
    analyzedAt: { type: Date, default: null },
    // Normallashtirilgan dars rejasi (lessonAnalysis.normalizeLessonPlan natijasi)
    lesson: { type: mongoose.Schema.Types.Mixed, default: null },
    progress: { type: progressSchema, default: () => ({}) },
    evaluations: { type: [evaluationSchema], default: [] },
    report: { type: mongoose.Schema.Types.Mixed, default: null },
    liveTokensIssued: { type: Number, default: 0 },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// "Darslarim" ro'yxati: egasi bo'yicha eng so'nggi o'zgarganlari
aiTutorSessionSchema.index({ owner: 1, updatedAt: -1 });

export default mongoose.model("AiTutorSession", aiTutorSessionSchema);
