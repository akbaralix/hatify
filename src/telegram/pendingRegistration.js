/**
 * Telegram Mini App'da hali ro'yxatdan o'tmagan foydalanuvchi uchun server
 * tasdiqlagan login sessiyasi. Foydalanuvchi qaysi sahifada bo'lsa, o'sha yerda
 * qoladi (landing, /live va h.k.); "Kirish"ni bosganda login sahifasi shu
 * ma'lumot bilan darhol ism-familiya bosqichidan boshlanadi.
 *
 * Faqat shu tab uchun (sessionStorage). Server sessiyasi 10 daqiqa yashaydi,
 * shuning uchun biroz oldinroq eskirgan deb hisoblanadi.
 */

const STORAGE_KEY = "hatify_tg_pending_registration";
const MAX_AGE_MS = 9 * 60 * 1000;

export function savePendingTelegramRegistration(registration) {
  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...registration, savedAt: Date.now() }),
    );
  } catch {
    // sessionStorage yopiq bo'lishi mumkin
  }
}

export function readPendingTelegramRegistration() {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data?.token || !data?.secret || Date.now() - (data.savedAt || 0) > MAX_AGE_MS) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export function clearPendingTelegramRegistration() {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // e'tiborsiz
  }
}
