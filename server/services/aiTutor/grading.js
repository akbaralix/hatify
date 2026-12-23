/**
 * O'quvchining 5 ballik bahosi (2 / 3 / 4 / 5).
 *
 * Haqqoniylik qoidalari:
 * - Baho model tomonidan "o'ylab topilmaydi": u har bir savol uchun mezonlar bo'yicha qo'yilgan
 *   0-100 ballardan serverda shaffof formula bilan hisoblanadi.
 * - O'rtacha ball IMTIHONDAGI BARCHA savollarga bo'linadi: javob berilmagan savol 0 ball.
 *   Aks holda 5 savoldan bittasiga to'g'ri javob berib chiqib ketgan o'quvchi "5" olardi.
 * - Kamida GRADE_MIN_ANSWERED ta savolga javob berilmasa, baho qo'yilmaydi (bitta-ikkita javob
 *   bilimni haqqoniy ko'rsatmaydi).
 * - Chegaralar O'zbekistondagi reyting nizomidagi foizlar: 86-100 a'lo, 71-85 yaxshi,
 *   55-70 qoniqarli, 0-54 qoniqarsiz.
 */

export const GRADE_SCALE = Object.freeze([
  Object.freeze({ grade: 5, min: 86 }),
  Object.freeze({ grade: 4, min: 71 }),
  Object.freeze({ grade: 3, min: 55 }),
  Object.freeze({ grade: 2, min: 0 }),
]);

export const GRADE_MIN_ANSWERED = 3;

export function gradeForScore(score) {
  if (score === null || score === undefined || score === "") return null;
  const n = Number(score);
  if (!Number.isFinite(n)) return null;
  return GRADE_SCALE.find((step) => n >= step.min).grade;
}

/**
 * @param {number[]} questionScores  baholangan savollarning 0-100 ballari (javobsizlari 0)
 * @param {number} questionCount  imtihondagi savollar soni
 * @returns {{ grade: number|null, score: number|null, answered: number, total: number, required: number }}
 */
export function computeGrade(questionScores, questionCount) {
  const scores = (Array.isArray(questionScores) ? questionScores : [])
    .map(Number)
    .filter(Number.isFinite)
    .map((s) => Math.max(0, Math.min(100, s)));
  const answered = scores.length;
  const total = Math.max(Number(questionCount) || 0, answered);
  const required = Math.min(GRADE_MIN_ANSWERED, total);
  if (!total || !answered || answered < required) {
    return { grade: null, score: null, answered, total, required };
  }
  const score = Math.round(scores.reduce((a, b) => a + b, 0) / total);
  return { grade: gradeForScore(score), score, answered, total, required };
}

/** Saqlangan hisobotdan baho (eski hisobotlarda `grade` maydoni yo'q — savol ballaridan tiklanadi). */
export function gradeOfReport(report) {
  if (!report) return null;
  if (report.grade && typeof report.grade === "object") return report.grade;
  if (!Array.isArray(report.questions)) return null;
  return computeGrade(
    report.questions.map((q) => q?.score),
    report.questionCount,
  );
}
