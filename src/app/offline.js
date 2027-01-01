import { useSyncExternalStore } from "react";
import { getAuthToken, subscribeAuthToken } from "../utils/authSession.js";

const DATA_CACHE = "hatify-data"; // serviceWorker.js dagi nom bilan bir xil

/** Shriftlar sahifa bilan birga, service worker'dan oldin yuklangan: saqlanishi uchun yana bir so'raladi. */
function saveFonts() {
  const styles = [...document.querySelectorAll('link[rel="stylesheet"][href^="https://fonts.googleapis.com"]')];
  // Fayl manzillari faqat index.html dagi havolada `crossorigin` bo'lsa ko'rinadi
  const files = performance.getEntriesByType("resource").filter(({ name }) => name.startsWith("https://fonts.gstatic.com"));
  for (const url of [...styles.map(({ href }) => href), ...files.map(({ name }) => name)]) fetch(url).catch(() => {});
}

/**
 * Saytni internetsiz ochadigan service worker'ni yoqadi (faqat tayyor saytda, devda emas).
 * `refetch` — birinchi ochilishda ma'lumotlar service worker'dan oldin kelgan: u tayyor bo'lgach
 * bir marta qayta olinadi, aks holda internetsiz birinchi ko'rilgan sahifalar bo'sh chiqardi.
 */
export function initOffline({ refetch }) {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  if (!navigator.serviceWorker.controller) {
    const onReady = () => {
      refetch();
      saveFonts();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onReady, { once: true });
  }
  const register = () => navigator.serviceWorker.register("/sw.js").catch(() => {});
  // Birinchi ochilishni sekinlashtirmaslik uchun sahifa yuklanib bo'lgach
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });

  // Hisobdan chiqilganda saqlangan shaxsiy ma'lumotlar o'chiriladi
  subscribeAuthToken(() => {
    if (!getAuthToken()) window.caches?.delete(DATA_CACHE).catch(() => {});
  });
}

const subscribeOnline = (listener) => {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
};

export const useIsOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
