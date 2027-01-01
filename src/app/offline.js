import { useSyncExternalStore } from "react";
import { getAuthToken, subscribeAuthToken } from "../utils/authSession.js";

const DATA_CACHE = "hatify-data"; // serviceWorker.js dagi nom bilan bir xil

/** Saytni internetsiz ochadigan service worker'ni yoqadi (faqat tayyor saytda, devda emas). */
export function initOffline() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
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
