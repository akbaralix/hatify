/**
 * Jonli o'yinchi sessiyasini qayta tiklash ("Davom etish").
 *
 * O'yinchi o'yin o'rtasida chiqib ketsa (Telegram mini ilovasini yopsa, tabni
 * yopsa yoki orqaga qaytsa), serverda u o'yindan o'chmaydi — playerId va maxfiy
 * playerToken orqali o'sha joyiga qaytishi mumkin. sessionStorage Telegram
 * yopilganda o'chib ketadi, shuning uchun nusxa localStorage'da ham saqlanadi.
 * Haqiqiy holatni server hal qiladi: o'yin tugagan yoki topilmasa, LivePlayer
 * saqlangan ma'lumotni o'zi tozalaydi.
 */
import { useSyncExternalStore } from "react";

export const LIVE_PLAYER_STORAGE_KEY = "hatify_live_player";
// Jonli o'yin bundan uzoq davom etmaydi — eski yozuv "Davom etish" taklif qilmasin
const RESUME_TTL_MS = 3 * 60 * 60 * 1000;

const listeners = new Set();
const notify = () => listeners.forEach((listener) => listener());

function isResumable(data) {
  return Boolean(
    data &&
      data.sessionId &&
      data.playerId &&
      data.playerToken &&
      data.pin &&
      Number.isFinite(data.savedAt) &&
      Date.now() - data.savedAt < RESUME_TTL_MS,
  );
}

let cachedRaw;
let cachedValue = null;

/** Davom ettirish mumkin bo'lgan o'yinchi sessiyasi yoki null. */
export function readResumableLivePlayer() {
  let raw = null;
  try {
    raw = window.localStorage?.getItem(LIVE_PLAYER_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
  // useSyncExternalStore uchun: o'zgarmagan bo'lsa bir xil obyekt qaytadi
  if (raw === cachedRaw) return cachedValue;
  cachedRaw = raw;
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    cachedValue = isResumable(parsed) ? parsed : null;
  } catch {
    cachedValue = null;
  }
  return cachedValue;
}

export function saveResumableLivePlayer(data) {
  try {
    window.localStorage?.setItem(
      LIVE_PLAYER_STORAGE_KEY,
      JSON.stringify({ ...data, savedAt: Date.now() }),
    );
  } catch {
    // storage yopiq bo'lsa faqat shu tab ichida tiklanadi
  }
  notify();
}

export function clearResumableLivePlayer() {
  try {
    window.localStorage?.removeItem(LIVE_PLAYER_STORAGE_KEY);
  } catch {
    // storage yopiq bo'lsa tozalash shart emas
  }
  notify();
}

function subscribe(listener) {
  listeners.add(listener);
  const onStorage = (e) => {
    if (e.key === LIVE_PLAYER_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Bosh sahifadagi "Davom etish" banneri uchun. */
export function useResumableLivePlayer() {
  return useSyncExternalStore(subscribe, readResumableLivePlayer, () => null);
}
