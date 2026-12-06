const rawApiUrl = (import.meta.env.VITE_API_URL || "")
  .trim()
  .replace(/\/+$/, "");

export const frontendEnv = Object.freeze({
  apiUrl: rawApiUrl,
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
