/**
 * Viktorina muharriri uchun saqlanmagan qoralama (localStorage).
 * Sahifa yangilansa, tab yopilsa yoki brauzer qulasa ham o'qituvchi yozganlari yo'qolmaydi.
 * Kalit foydalanuvchi va viktorina bo'yicha: bitta kompyuterda bir nechta ustoz ishlasa ham aralashmaydi.
 */

const DRAFT_PREFIX = "hatify_quiz_draft";
const DRAFT_VERSION = 1;
/** Bundan eski qoralamalar e'tiborga olinmaydi va o'chiriladi. */
export const DRAFT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

function defaultStorage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function draftKey(userId, quizId) {
  return `${DRAFT_PREFIX}:${userId || "anon"}:${quizId || "new"}`;
}

/** Muharrir holatining taqqoslanadigan ko'rinishi (o'zgarish bor-yo'qligini aniqlash uchun). */
export function serializeBuilderState({ title, description, isPublic, questions }) {
  return JSON.stringify({ title, description, isPublic, questions });
}

/** Qoralamani o'qiydi. Yo'q, buzilgan yoki eskirgan bo'lsa null (eskirgani o'chiriladi). */
export function loadDraft(key, { storage = defaultStorage(), now = Date.now() } = {}) {
  if (!storage) return null;
  let raw;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const draft = JSON.parse(raw);
    const valid =
      draft &&
      draft.v === DRAFT_VERSION &&
      typeof draft.savedAt === "number" &&
      now - draft.savedAt <= DRAFT_MAX_AGE_MS &&
      typeof draft.title === "string" &&
      typeof draft.description === "string" &&
      Array.isArray(draft.questions) &&
      draft.questions.length > 0;
    if (valid) return draft;
  } catch {
    /* buzilgan qoralama — pastda o'chiriladi */
  }
  clearDraft(key, { storage });
  return null;
}

/** Qoralamani yozadi. Joy tugasa (QuotaExceeded) jimgina false qaytaradi. */
export function saveDraft(key, state, { storage = defaultStorage(), now = Date.now() } = {}) {
  if (!storage) return false;
  try {
    storage.setItem(
      key,
      JSON.stringify({
        v: DRAFT_VERSION,
        savedAt: now,
        title: state.title,
        description: state.description,
        isPublic: state.isPublic,
        questions: state.questions,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(key, { storage = defaultStorage() } = {}) {
  try {
    storage?.removeItem(key);
  } catch {
    /* e'tiborsiz */
  }
}

/** Qoralama boshlang'ich holatdan farq qiladimi (aks holda tiklashni taklif qilishga arzimaydi). */
export function draftDiffersFrom(draft, baselineSerialized) {
  return Boolean(draft) && serializeBuilderState(draft) !== baselineSerialized;
}
