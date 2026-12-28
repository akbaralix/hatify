/**
 * Tugallanmagan kirish holati. Sahifa yangilansa yoki telefon brauzeri Telegram'ga o'tganda tabni
 * xotiradan chiqarsa ham kirish boshidan boshlanmaydi. Faqat shu tab uchun (sessionStorage).
 *
 * - waiting: botda tasdiqlanishi kutilayotgan kirish { token, secret, botUrl }
 * - registration: tasdiqlangan yangi hisob { owner, provider, token, secret, firstName, lastName }
 * - draft: ro'yxatdan o'tishda yozilganlar; faqat o'sha hisob (owner) uchun qayta ochiladi
 */
const WAITING_KEY = "hatify_login_waiting";
const REGISTRATION_KEY = "hatify_registration";
const DRAFT_KEY = "hatify_registration_draft";

// Server muddatlaridan (10 va 30 daqiqa) biroz oldinroq eskiradi
const WAITING_MAX_AGE_MS = 9 * 60 * 1000;
const REGISTRATION_MAX_AGE_MS = 29 * 60 * 1000;

function write(key, value) {
  try {
    if (value) window.sessionStorage.setItem(key, JSON.stringify(value));
    else window.sessionStorage.removeItem(key);
  } catch {
    // sessionStorage yopiq bo'lishi mumkin — holat faqat xotirada qoladi
  }
}

function read(key) {
  try {
    return JSON.parse(window.sessionStorage.getItem(key)) || null;
  } catch {
    return null;
  }
}

const isFresh = (entry, maxAgeMs) =>
  Boolean(entry?.token && entry.secret) && Date.now() - (entry.savedAt || 0) < maxAgeMs;

export const saveWaiting = (waiting) => write(WAITING_KEY, waiting && { ...waiting, savedAt: Date.now() });

export function readWaiting() {
  const waiting = read(WAITING_KEY);
  return isFresh(waiting, WAITING_MAX_AGE_MS) ? waiting : null;
}

/** Serverning "yangi foydalanuvchi" javobidan ro'yxatdan o'tish holatini yasaydi va saqlaydi. */
export function startRegistration(provider, { token, secret, person = {} }) {
  const registration = {
    owner: `${provider}:${person.telegramId || person.email || ""}`,
    provider,
    token,
    secret,
    firstName: person.firstName || "",
    lastName: person.lastName || "",
    savedAt: Date.now(),
  };
  write(WAITING_KEY, null);
  write(REGISTRATION_KEY, registration);
  return registration;
}

export function readRegistration() {
  const registration = read(REGISTRATION_KEY);
  return isFresh(registration, REGISTRATION_MAX_AGE_MS) ? registration : null;
}

/** Muddat tugadi: hisob qayta tasdiqlanadi, yozilganlar (draft) esa qoladi. */
export const expireRegistration = () => write(REGISTRATION_KEY, null);

export const saveDraft = (owner, draft) => write(DRAFT_KEY, { owner, draft });

export function readDraft(owner) {
  const saved = read(DRAFT_KEY);
  return saved?.owner === owner ? saved.draft : null;
}

/** Kirish yakunlandi yoki bekor qilindi. */
export function clearPendingLogin() {
  for (const key of [WAITING_KEY, REGISTRATION_KEY, DRAFT_KEY]) write(key, null);
}
