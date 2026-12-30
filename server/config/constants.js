/** Butun server bo'ylab umumiy domen konstantalari (bitta manbada saqlanadi). */

export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** JWT saqlanadigan httpOnly cookie nomi (auth controller va token o'quvchi uchun umumiy). */
export const AUTH_COOKIE_NAME = "hatify_token";

/** Foydalanuvchi ta'lim maskani turlari (User sxemasi, ro'yxatdan o'tish va statistika). */
export const STUDY_PLACES = Object.freeze(["institut", "maktab", "ustoz"]);

const numbered = (count, unit) => Object.freeze(Array.from({ length: count }, (_, i) => `${i + 1}-${unit}`));

/** Har bir rol uchun sinf, kurs yoki (ustozda) dars beradigan joy — src/utils/studyOptions.js bilan bir xil. */
export const STUDY_COURSES = Object.freeze({
  maktab: numbered(11, "sinf"),
  institut: numbered(6, "kurs"),
  ustoz: Object.freeze(["Maktab", "Institut", "Maktab va institut"]),
});

/** Hali yakunlanmagan jonli o'yin sessiyasi holatlari. */
export const ACTIVE_SESSION_STATUSES = Object.freeze([
  "waiting",
  "active",
  "question",
  "answer",
]);

export const QUIZ_GAME_MODES = Object.freeze(["quiz", "true_false", "mixed"]);

/**
 * Jonli o'yinda yuborish mumkin bo'lgan reaksiyalar. Frontend (LiveReactions.jsx dagi
 * REACTION_EMOJIS) bilan bir xil bo'lishi kerak: ro'yxatdan tashqari qiymat (ixtiyoriy
 * matn) hostning katta ekraniga chiqmasligi uchun server uni rad etadi.
 */
export const ALLOWED_REACTIONS = Object.freeze(
  new Set(["❤️", "🔥", "👍", "👏", "😂", "🎉", "😮", "🚀", "👀"]),
);
