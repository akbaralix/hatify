/**
 * Sayt telefonga ilova qilib o'rnatilganda (APK yoki "Ilovani o'rnatish") brauzer odatlari o'chiriladi.
 * Matn belgilash va surish bilan bog'liq qismi index.css'da, shu shart bilan.
 */
const APP_QUERY = "(display-mode: standalone) and (pointer: coarse)";
const EDITABLE = "input, textarea, [contenteditable]:not([contenteditable='false'])";

/** Shuncha vaqt fonda turgan ilova qaytganda yangi versiya bor-yo'qligini tekshiradi. */
const UPDATE_CHECK_AFTER_MS = 10 * 60 * 1000;
// Qayta yuklansa hech narsa yo'qolmaydigan sahifalar
const RELOAD_SAFE_PATHS = new Set(["/", "/oyinlar", "/ommaviy", "/reytinglar", "/profil"]);

export const isInstalledApp = () => window.matchMedia(APP_QUERY).matches;

const isEditable = (target) => target instanceof Element && Boolean(target.closest(EDITABLE));

const entryScriptOf = (doc) => doc.querySelector('script[type="module"][src]')?.getAttribute("src");

/** Yozib turgan yoki oyna ochiq bo'lsa sahifa qayta yuklanmaydi. */
const canReload = () =>
  RELOAD_SAFE_PATHS.has(window.location.pathname) &&
  !isEditable(document.activeElement) &&
  !document.querySelector(".modal-overlay-container");

async function reloadIfUpdated() {
  if (!canReload()) return;
  try {
    const res = await fetch("/index.html", { cache: "no-store" });
    if (!res.ok) return;
    const latest = entryScriptOf(new DOMParser().parseFromString(await res.text(), "text/html"));
    if (latest && latest !== entryScriptOf(document) && canReload()) window.location.reload();
  } catch {
    // internet yo'q — keyingi safar tekshiriladi
  }
}

export function initInstalledApp() {
  // Bosib turganda chiqadigan havola/rasm menyusi va havolani sudrash
  for (const type of ["contextmenu", "dragstart"]) {
    document.addEventListener(type, (event) => {
      if (isInstalledApp() && !isEditable(event.target)) event.preventDefault();
    });
  }

  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      hiddenAt = Date.now();
    } else if (isInstalledApp() && hiddenAt && Date.now() - hiddenAt > UPDATE_CHECK_AFTER_MS) {
      reloadIfUpdated();
    }
  });
}
