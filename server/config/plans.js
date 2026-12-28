import { env } from "./env.js";

/** Pro obuna: narxi va muddati. Sayt ham, bot ham shu yerdan oladi. */
export const PRO_PRICE_UZS = 15000;
export const PRO_PERIOD_DAYS = 30;

/**
 * Tarif limitlari. aiQuiz — AI bilan savol tuzish (kuniga), tutor — AI Tutor darslari (oyiga),
 * maxSlides — bitta taqdimotdagi eng ko'p slayd.
 */
export const PLAN_LIMITS = Object.freeze({
  free: Object.freeze({ aiQuiz: 3, tutor: env.plans.freeTutorLessons, maxSlides: 12 }),
  pro: Object.freeze({ aiQuiz: 50, tutor: env.plans.proTutorLessons, maxSlides: 20 }),
});

/** 15000 → "15 000" */
export const formatSum = (value) => String(value).replace(/\B(?=(\d{3})+$)/g, " ");
