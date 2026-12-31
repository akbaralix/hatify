import crypto from "node:crypto";
import { clampQuestionPoints, clampTimeLimitSec } from "./quizRules.js";
import { clampInt } from "./validators.js";

/**
 * O'yinga chiqadigan savollar. `drawCount` bor viktorinada (masalan, davlatlar bayroqlari)
 * har safar tasodifiy shuncha savol olinadi, qolganlarida — hammasi o'z tartibida.
 * `settings` — boshlovchi tanlagan { questionCount, timeLimit, points }; faqat shunday viktorinaga ta'sir qiladi.
 */
export function drawQuestions({ questions, drawCount }, settings) {
  const pool = Array.isArray(questions) ? [...questions] : [];
  if (!(drawCount > 0)) return pool;
  const { questionCount, timeLimit, points } = settings || {};
  const count = Math.min(clampInt(questionCount ?? undefined, 5, 25, drawCount), pool.length);
  for (let i = 0; i < count; i += 1) {
    const j = crypto.randomInt(i, pool.length);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count).map((question) => ({
    ...question,
    ...(timeLimit ? { timeLimit: clampTimeLimitSec(timeLimit) } : {}),
    ...(points ? { points: clampQuestionPoints(points) } : {}),
  }));
}

/** Oldingi o'yinda tanlangan sozlamalar ("Yana o'ynash" ularni qayta so'ramaydi). */
export function drawSettingsOf(snapshot) {
  const [first] = snapshot?.questions || [];
  return first
    ? { questionCount: snapshot.questions.length, timeLimit: first.timeLimit, points: first.points }
    : undefined;
}

/**
 * Jonli o'yin boshlanganda viktorinaning nusxasi sessiyaga saqlanadi.
 * Shunda o'yin davomida viktorina tahrirlansa yoki o'chirilsa ham
 * savollar, to'g'ri javoblar va savollar soni o'zgarmaydi.
 */
export function buildQuizSnapshot(quiz, settings) {
  if (!quiz) return null;
  const obj = typeof quiz.toObject === "function" ? quiz.toObject() : quiz;
  return JSON.parse(
    JSON.stringify({
      _id: obj._id,
      title: obj.title || "",
      host: obj.host,
      questions: drawQuestions(obj, settings),
    }),
  );
}

export function hasQuizSnapshot(snapshot) {
  return Boolean(
    snapshot && Array.isArray(snapshot.questions) && snapshot.questions.length > 0,
  );
}
