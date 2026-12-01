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
