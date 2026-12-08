import { clampInt } from "./validators.js";

// Savol vaqti va balli uchun yagona chegaralar (REST validatsiya va jonli o'yin bir xil qoidaga amal qiladi)
const TIME_LIMIT_SEC = { min: 5, max: 120, fallback: 20 };
const POINTS = { min: 50, max: 1000, fallback: 100 };

export function clampTimeLimitSec(value) {
  return clampInt(value, TIME_LIMIT_SEC.min, TIME_LIMIT_SEC.max, TIME_LIMIT_SEC.fallback);
}

export function clampQuestionPoints(value) {
  return clampInt(value, POINTS.min, POINTS.max, POINTS.fallback);
}

/** Savollar turiga qarab viktorina rejimini aniqlaydi: hammasi true_false / aralash / oddiy quiz. */
export function deriveGameMode(questions = []) {
  const isTrueFalse = (q) => q.type === "true_false";
  if (questions.every(isTrueFalse)) return "true_false";
  if (questions.some(isTrueFalse)) return "mixed";
  return "quiz";
}
