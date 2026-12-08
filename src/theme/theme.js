import { useSyncExternalStore } from "react";
import { prefersReducedMotion } from "../utils/motion.js";

/**
 * Hatify mavzu (light / dark) tizimi.
 *
 * - "system"  — qurilma sozlamasiga qarab avtomatik (standart)
 * - "light"   — har doim yorug'
 * - "dark"    — har doim qorong'i (Telegram Night uslubida)
 *
 * Tanlov localStorage'da saqlanadi va boshqa tablar bilan sinxronlanadi.
 * Sahifa ochilganda "miltillash" bo'lmasligi uchun index.html dagi kichik
 * skript data-theme atributini React yuklanishidan oldin o'rnatadi.
 */

export const THEME_STORAGE_KEY = "hatify_theme";
export const THEME_PREFERENCES = ["system", "light", "dark"];

const META_THEME_COLORS = { light: "#ffffff", dark: "#212121" };
const DARK_QUERY = "(prefers-color-scheme: dark)";

const listeners = new Set();
let mediaQuery = null;

function getMediaQuery() {
  if (typeof window === "undefined" || !window.matchMedia) return null;
  if (!mediaQuery) mediaQuery = window.matchMedia(DARK_QUERY);
  return mediaQuery;
}

function readPreference() {
  try {
    const saved = window.localStorage?.getItem(THEME_STORAGE_KEY);
    return THEME_PREFERENCES.includes(saved) ? saved : "system";
  } catch {
    return "system";
  }
}

function resolveTheme(preference) {
  if (preference === "light" || preference === "dark") return preference;
  return getMediaQuery()?.matches ? "dark" : "light";
}

let state = (() => {
  if (typeof window === "undefined") {
    return { preference: "system", theme: "light" };
  }
  const preference = readPreference();
  return { preference, theme: resolveTheme(preference) };
})();

function applyToDocument(theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (root.dataset.theme !== theme) root.dataset.theme = theme;
  root.style.colorScheme = theme;

  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  meta.content = META_THEME_COLORS[theme];
}

function update(preference) {
  const theme = resolveTheme(preference);
  if (state.preference === preference && state.theme === theme) {
    applyToDocument(theme);
    return;
  }
  state = { preference, theme };
  applyToDocument(theme);
  listeners.forEach((listener) => listener());
}

const THEME_TRANSITION_MS = 300;
let transitionTimer = null;

/** Foydalanuvchi almashtirganda ranglar keskin emas, yumshoq o'tadi. */
function withThemeTransition(fn) {
  const root = document.documentElement;
  if (!prefersReducedMotion()) {
    root.classList.add("theme-transition");
    clearTimeout(transitionTimer);
    transitionTimer = setTimeout(
      () => root.classList.remove("theme-transition"),
      THEME_TRANSITION_MS,
    );
  }
  fn();
}

export function setThemePreference(preference) {
  withThemeTransition(() => applyPreference(preference));
}

function applyPreference(preference) {
  const next = THEME_PREFERENCES.includes(preference) ? preference : "system";
  try {
    if (next === "system") window.localStorage?.removeItem(THEME_STORAGE_KEY);
    else window.localStorage?.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // storage mavjud bo'lmasa tanlov faqat shu sessiyada amal qiladi
  }
  update(next);
}

/** system → light → dark → system ketma-ketligida almashtiradi. */
export function cycleThemePreference() {
  const idx = THEME_PREFERENCES.indexOf(state.preference);
  setThemePreference(THEME_PREFERENCES[(idx + 1) % THEME_PREFERENCES.length]);
}

let initialized = false;

/** Ilova ishga tushganda bir marta chaqiriladi. */
export function initTheme() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  applyToDocument(state.theme);

  // Qurilma mavzusi o'zgarsa ("system" rejimida) darhol moslashamiz
  const mq = getMediaQuery();
  const onSystemChange = () => {
    if (state.preference === "system") update("system");
  };
  if (mq?.addEventListener) mq.addEventListener("change", onSystemChange);
  else mq?.addListener?.(onSystemChange);

  // Boshqa tabda o'zgartirilsa — shu tab ham moslashadi
  window.addEventListener("storage", (e) => {
    if (e.key === THEME_STORAGE_KEY || e.key === null) update(readPreference());
  });
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => state;
const getServerSnapshot = () => state;

/** { preference, theme, isDark, setPreference, cycle } */
export function useTheme() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return {
    preference: snapshot.preference,
    theme: snapshot.theme,
    isDark: snapshot.theme === "dark",
    setPreference: setThemePreference,
    cycle: cycleThemePreference,
  };
}
