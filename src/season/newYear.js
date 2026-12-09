import { useSyncExternalStore } from "react";
import { prefersReducedMotion } from "../utils/motion.js";

/**
 * Yangi yil mavsumi: 1-dekabrdan 10-yanvargacha avtomatik yoqiladi va undan
 * keyin o'zi o'chadi (har yili kodga tegmasdan qayta ishlaydi).
 * Mavsum faolligida <html data-season="newyear"> qo'yiladi — barcha bezaklar
 * shu atributga yoki isNewYearSeason() ga bog'langan.
 */

const SEASON_START = { month: 11, day: 1 }; // 1-dekabr (oylar 0 dan)
const SEASON_END = { month: 0, day: 10 }; // 10-yanvar (shu kun ham kiradi)

export function isNewYearSeason(date = new Date()) {
  const m = date.getMonth();
  const d = date.getDate();
  if (m === SEASON_START.month) return d >= SEASON_START.day;
  if (m === SEASON_END.month) return d <= SEASON_END.day;
  return false;
}

/** Kutilayotgan (dekabrda) yoki endigina kirgan (yanvarda) yangi yil. */
export function getNewYearTarget(now = new Date()) {
  const year = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  return { year, date: new Date(year, 0, 1, 0, 0, 0) };
}

// Sahifa ochiq turgan paytda sana chegarasi kesib o'tilsa ham sezilmaydigan
// darajada kam ahamiyatli — shuning uchun bir marta hisoblanadi.
export const NEW_YEAR_ACTIVE = typeof window !== "undefined" && isNewYearSeason();

if (NEW_YEAR_ACTIVE && typeof document !== "undefined") {
  document.documentElement.dataset.season = "newyear";
}

/* ------------------------- Qor yog'ishi sozlamasi ------------------------- */

const SNOW_STORAGE_KEY = "hatify_snow";
const snowListeners = new Set();

function readSnowEnabled() {
  try {
    const saved = window.localStorage?.getItem(SNOW_STORAGE_KEY);
    if (saved === "on") return true;
    if (saved === "off") return false;
  } catch {
    // storage yopiq bo'lsa standart qiymat ishlatiladi
  }
  // Tizimda "harakatni kamaytirish" yoqilgan bo'lsa qor standart holatda o'chiq
  return !prefersReducedMotion();
}

let snowEnabled = typeof window !== "undefined" ? readSnowEnabled() : false;

export function setSnowEnabled(next) {
  snowEnabled = Boolean(next);
  try {
    window.localStorage?.setItem(SNOW_STORAGE_KEY, snowEnabled ? "on" : "off");
  } catch {
    // storage mavjud bo'lmasa tanlov faqat shu sessiyada saqlanadi
  }
  for (const listener of snowListeners) listener();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== SNOW_STORAGE_KEY && event.key !== null) return;
    snowEnabled = readSnowEnabled();
    for (const listener of snowListeners) listener();
  });
}

function subscribeSnow(listener) {
  snowListeners.add(listener);
  return () => snowListeners.delete(listener);
}

export function useSnowEnabled() {
  return useSyncExternalStore(
    subscribeSnow,
    () => snowEnabled,
    () => false,
  );
}

/* ------------------------- Bayramona konfetti ------------------------- */

/** 6 qirrali qor parchasi (to'ldirilgan ko'pburchak) — canvas-confetti shakli uchun. */
function buildSnowflakePath() {
  const points = [];
  const arms = 6;
  for (let i = 0; i < arms * 2; i += 1) {
    const angle = (Math.PI / arms) * i - Math.PI / 2;
    const radius = i % 2 === 0 ? 10 : 3.2;
    points.push(`${(radius * Math.cos(angle)).toFixed(2)} ${(radius * Math.sin(angle)).toFixed(2)}`);
  }
  return `M${points.join(" L")} Z`;
}

function buildStarPath() {
  const points = [];
  for (let i = 0; i < 10; i += 1) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const radius = i % 2 === 0 ? 10 : 4.2;
    points.push(`${(radius * Math.cos(angle)).toFixed(2)} ${(radius * Math.sin(angle)).toFixed(2)}`);
  }
  return `M${points.join(" L")} Z`;
}

let festiveShapesCache = null;

/**
 * Mavsumda konfetti o'rniga qor parchalari va yulduzchalar uchadi.
 * Mavsumdan tashqarida (yoki brauzer Path2D ni qo'llamasa) bo'sh obyekt qaytadi.
 */
export function getFestiveConfettiOptions(confetti) {
  if (!NEW_YEAR_ACTIVE || typeof confetti?.shapeFromPath !== "function") return {};
  if (!festiveShapesCache) {
    try {
      festiveShapesCache = [
        confetti.shapeFromPath({ path: buildSnowflakePath() }),
        confetti.shapeFromPath({ path: buildStarPath() }),
        "circle",
      ];
    } catch {
      return {};
    }
  }
  return {
    shapes: festiveShapesCache,
    colors: ["#ffffff", "#d6ecff", "#9fd3ff", "#ffd166", "#ff5a6a", "#4fd18b"],
    scalar: 1.35,
  };
}
