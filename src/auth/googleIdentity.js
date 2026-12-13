/**
 * Google Identity Services (GIS): o'z dizaynimizdagi "Google orqali kirish" tugmasi uchun
 * OAuth popup (token client). Tugma bosilganda Google oynasi ochiladi va access token
 * qaytadi — server uni Google'da tekshiradi.
 */

const GSI_SRC = "https://accounts.google.com/gsi/client";
const LOAD_TIMEOUT_MS = 15000;
const SCOPES = "openid email profile";

let scriptPromise = null;

/** GIS skriptini bir marta yuklaydi va window.google.accounts.oauth2 ni qaytaradi. */
export function loadGoogleOAuth() {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GSI_SRC;
    script.async = true;
    script.defer = true;

    const timer = setTimeout(() => fail(new Error("Google skripti yuklanmadi")), LOAD_TIMEOUT_MS);
    function fail(err) {
      clearTimeout(timer);
      script.remove();
      scriptPromise = null; // keyingi safar qayta urinish mumkin bo'lsin
      reject(err);
    }

    script.onload = () => {
      clearTimeout(timer);
      if (window.google?.accounts?.oauth2) resolve(window.google.accounts.oauth2);
      else fail(new Error("Google skripti yuklanmadi"));
    };
    script.onerror = () => fail(new Error("Google skripti yuklanmadi"));
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Token client yaratadi. onToken(accessToken) — foydalanuvchi ruxsat berganda,
 * onError(type) — oyna yopilganda yoki ochilmaganda (popup_closed, popup_failed_to_open...).
 */
export function createGoogleTokenClient(oauth2, clientId, { onToken, onError }) {
  return oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPES,
    callback: (response) => {
      if (response?.access_token) onToken(response.access_token);
      else onError?.(response?.error || "unknown");
    },
    error_callback: (err) => onError?.(err?.type || "unknown"),
  });
}
