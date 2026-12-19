/**
 * Telegram Mini App (Web App) bilan ishlash uchun yordamchilar.
 *
 * telegram-web-app.js skripti faqat sayt Telegram ichida ochilganda
 * yuklanadi (index.html dagi kichik yuklovchi), oddiy brauzer foydalanuvchilari
 * ortiqcha tashqi so'rov qilmaydi.
 */

import { getAuthToken } from "../utils/authSession.js";

/** Sayt Telegram Mini App ichida ochilganmi (skript yuklanishidan oldin ham ishlaydi). */
export function isTelegramEnvironment() {
  if (typeof window === "undefined") return false;
  try {
    if (window.location.hash.includes("tgWebApp")) return true;
    if (window.sessionStorage?.getItem("__telegram__initParams")) return true;
  } catch {
    // sessionStorage yopiq bo'lishi mumkin
  }
  return Boolean(window.TelegramWebviewProxy);
}

/** Telegram ichida ochilgan bo'lsa WebApp obyektini, aks holda null. */
export function getTelegramWebApp() {
  const webApp = window.Telegram?.WebApp;
  // Skript oddiy brauzerda ham WebApp obyektini yaratadi — initData bo'sh bo'ladi.
  if (!webApp || !webApp.initData) return null;
  return webApp;
}

let readyPromise = null;

/** telegram-web-app.js yuklanishini kutadi va WebApp obyektini qaytaradi. */
export function whenTelegramWebApp() {
  if (readyPromise) return readyPromise;
  readyPromise = new Promise((resolve) => {
    if (!isTelegramEnvironment()) return resolve(null);
    const existing = getTelegramWebApp();
    if (existing) return resolve(existing);

    const script = document.getElementById("telegram-web-app-sdk");
    if (!script) return resolve(null);
    script.addEventListener("load", () => resolve(getTelegramWebApp()), { once: true });
    script.addEventListener("error", () => resolve(null), { once: true });
  });
  return readyPromise;
}

/* ------------------------------------------------------------------ */
/* Mini App'da avtomatik kirish kutilmoqdami                           */
/* ------------------------------------------------------------------ */

// null — hali hisoblanmagan. Telegram ichida, token yo'q holatda ochilsa, server
// javobi kelguncha "kutilmoqda" bo'ladi: landing bir lahza ko'rinib, keyin akkauntga
// sakrab o'tmasligi uchun shu vaqtda yuklanish ekrani ko'rsatiladi.
let authPending = null;
const authPendingListeners = new Set();

export function getTelegramAuthPending() {
  if (authPending === null) authPending = isTelegramEnvironment() && !getAuthToken();
  return authPending;
}

export function setTelegramAuthPending(value) {
  const next = Boolean(value);
  if (getTelegramAuthPending() === next) return;
  authPending = next;
  authPendingListeners.forEach((listener) => listener());
}

export function subscribeTelegramAuthPending(listener) {
  authPendingListeners.add(listener);
  return () => authPendingListeners.delete(listener);
}

/** BackButton va boshqa API'lar shu versiyadan boshlab mavjud. */
export function supportsVersion(webApp, version) {
  try {
    return webApp.isVersionAtLeast(version);
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Orqaga tugmasi uchun "chiqishni tasdiqlash" (jonli o'yin sahifalari) */
/* ------------------------------------------------------------------ */

let backGuard = null;
const guardListeners = new Set();

/**
 * Faol bo'lsa, Telegram'dagi orqaga tugmasi darhol qaytmaydi — avval
 * tasdiqlash oynasi chiqadi. { message, onConfirm? } — onConfirm berilmasa
 * odatdagidek bitta sahifa orqaga qaytiladi. Tozalash funksiyasini qaytaradi.
 */
export function setTelegramBackGuard(guard) {
  backGuard = guard;
  guardListeners.forEach((listener) => listener(backGuard));
  return () => {
    if (backGuard !== guard) return;
    backGuard = null;
    guardListeners.forEach((listener) => listener(backGuard));
  };
}

export function getTelegramBackGuard() {
  return backGuard;
}

export function subscribeTelegramBackGuard(listener) {
  guardListeners.add(listener);
  return () => guardListeners.delete(listener);
}
