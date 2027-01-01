import crypto from "node:crypto";
import { clampQuestionPoints, clampTimeLimitSec } from "./quizRules.js";
import { clampInt } from "./validators.js";

/**
 * "black → qora" va "qora → black" savollarining izohi bir xil. Biri ikkinchisining javobini aytib
 * qo'ymasligi uchun takror izohlilar oxiriga suriladi: ular faqat boshqa savol qolmasa tushadi.
 */
function distinctFactsFirst(pool) {
  const seen = new Set();
  const repeats = [];
  const distinct = pool.filter((question) => {
    const isNew = !seen.has(question.explanation);
    seen.add(question.explanation);
    if (!isNew) repeats.push(question);
    return isNew;
  });
  return [...distinct, ...repeats];
}

/**
 * O'yinga chiqadigan savollar. `drawCount` bor viktorinada (Hatify to'plami)
 * har safar tasodifiy shuncha savol olinadi, qolganlarida — hammasi o'z tartibida.
 * `settings` — boshlovchi tanlagan { questionCount, timeLimit, points }; faqat shunday viktorinaga ta'sir qiladi.
 */
export function drawQuestions({ questions, drawCount, library }, settings) {
  const pool = Array.isArray(questions) ? [...questions] : [];
  if (!(drawCount > 0)) return pool;
  const { questionCount, timeLimit, points } = settings || {};
  const count = Math.min(clampInt(questionCount ?? undefined, 5, 25, drawCount), pool.length);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const ordered = library?.paired ? distinctFactsFirst(pool) : pool;
  return ordered.slice(0, count).map((question) => ({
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
