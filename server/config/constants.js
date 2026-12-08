/** Butun server bo'ylab umumiy domen konstantalari (bitta manbada saqlanadi). */

export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** JWT saqlanadigan httpOnly cookie nomi (auth controller va token o'quvchi uchun umumiy). */
export const AUTH_COOKIE_NAME = "hatify_token";

/** Foydalanuvchi ta'lim maskani turlari (User sxemasi, ro'yxatdan o'tish va statistika). */
export const STUDY_PLACES = Object.freeze(["institut", "maktab", "ustoz"]);

/** Hali yakunlanmagan jonli o'yin sessiyasi holatlari. */
export const ACTIVE_SESSION_STATUSES = Object.freeze([
  "waiting",
  "active",
  "question",
  "answer",
]);

export const QUIZ_GAME_MODES = Object.freeze(["quiz", "true_false", "mixed"]);
