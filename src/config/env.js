const rawApiUrl = (import.meta.env.VITE_API_URL || "")
  .trim()
  .replace(/\/+$/, "");

export const frontendEnv = Object.freeze({
  apiUrl: rawApiUrl,
});

/**
 * Socket avval to'g'ridan-to'g'ri WebSocket bilan ulanadi: standart "avval HTTP polling,
 * keyin upgrade" usuli har ulanishda qo'shimcha HTTP so'rovlar beradi va ko'p o'yinda
 * serverni band qiladi. WebSocket bloklangan tarmoqda avtomatik polling'ga o'tiladi.
 */
export const SOCKET_TRANSPORT_OPTIONS = Object.freeze({
  transports: ["websocket", "polling"],
  tryAllTransports: true,
});

export function getSocketUrl() {
  if (frontendEnv.apiUrl) {
    return frontendEnv.apiUrl;
  }
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return "";
}

/**
 * Server tomonidan beriladigan nisbiy "/api/..." manzillarni (masalan, slayd rasm proksisi)
 * frontend boshqa domenda joylashganda ham to'g'ri ishlashi uchun to'liq URL ga aylantiradi.
 */
export function resolveApiUrl(url) {
  if (typeof url !== "string" || !url) return url;
  if (frontendEnv.apiUrl && url.startsWith("/api/")) {
    return `${frontendEnv.apiUrl}${url}`;
  }
  return url;
}
