/**
 * Google Identity Services (GIS): "Google orqali kirish" tugmasi.
 * Skript faqat login sahifasi ochilganda va Client ID sozlangan bo'lsa yuklanadi.
 */

const GSI_SRC = "https://accounts.google.com/gsi/client";
const LOAD_TIMEOUT_MS = 15000;

let scriptPromise = null;

/** GIS skriptini bir marta yuklaydi va window.google.accounts.id ni qaytaradi. */
export function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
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
      if (window.google?.accounts?.id) resolve(window.google.accounts.id);
      else fail(new Error("Google skripti yuklanmadi"));
    };
    script.onerror = () => fail(new Error("Google skripti yuklanmadi"));
    document.head.appendChild(script);
  });
  return scriptPromise;
}

let initializedClientId = "";
let credentialListener = null;

/**
 * GIS ni bir marta sozlaydi. Google sahifada faqat bitta callback saqlaydi,
 * shuning uchun javob joriy tinglovchiga (oxirgi ochilgan login sahifasi) uzatiladi.
 */
export function initGoogleIdentity(gis, clientId, onCredential) {
  credentialListener = onCredential;
  if (initializedClientId === clientId) return;
  gis.initialize({
    client_id: clientId,
    callback: (response) => {
      if (response?.credential) credentialListener?.(response.credential);
    },
    ux_mode: "popup",
    auto_select: false,
    cancel_on_tap_outside: true,
    itp_support: true,
  });
  initializedClientId = clientId;
}

export function clearGoogleCredentialListener(listener) {
  if (credentialListener === listener) credentialListener = null;
}
