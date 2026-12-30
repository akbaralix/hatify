import { env } from "./env.js";

/** Pro obuna: narxi va muddati. Sayt ham, bot ham shu yerdan oladi. */
export const PRO_PRICE_UZS = 15000; // hozirgi, chegirmadagi narx
export const PRO_FULL_PRICE_UZS = 25000; // asosiy narx (ustidan chizib ko'rsatiladi)
export const PRO_PERIOD_DAYS = 30;

/**
 * Tarif limitlari. aiQuiz — AI bilan savol tuzish (kuniga), tutor — AI Tutor darslari (oyiga),
 * quizzes — hisobda saqlanadigan viktorinalar (o'chirilsa joy bo'shaydi), slides — AI taqdimotlar (bepul: hisob uchun jami, Pro: oyiga), maxSlides — bitta taqdimotdagi eng ko'p slayd.
 */
export const PLAN_LIMITS = Object.freeze({
  free: Object.freeze({ quizzes: 10, aiQuiz: 3, tutor: env.plans.freeTutorLessons, slides: 10, maxSlides: 12 }),
  pro: Object.freeze({ quizzes: 50, aiQuiz: 10, tutor: env.plans.proTutorLessons, slides: 50, maxSlides: 20 }),
});

/** 15000 → "15 000" */
export const formatSum = (value) => String(value).replace(/\B(?=(\d{3})+$)/g, " ");
