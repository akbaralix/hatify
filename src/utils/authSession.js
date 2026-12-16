import { parseStoredJson, removeStorageKeys } from "./storageMigration.js";

const AUTH_TOKEN_KEY = "hatify_auth_token";
const AUTH_USER_KEY = "hatify_user";
const LEGACY_TOKEN_KEY = "token";
const LEGACY_PROFILE_KEY = "hatify_user_profile";

const tokenListeners = new Set();
const userListeners = new Set();

function getStorage(type = "localStorage") {
  if (typeof window === "undefined") return null;
  try {
    return window[type] || null;
  } catch {
    return null;
  }
}

/**
 * JWT ning payload qismini (imzoni tekshirmasdan) o'qiydi — faqat UI uchun.
 * Format noto'g'ri bo'lsa xato tashlaydi.
 */
function decodeJwtPayload(token) {
  const base64 = (token.split(".")[1] || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(
    base64.length + ((4 - (base64.length % 4)) % 4),
    "=",
  );
  return JSON.parse(atob(padded));
}

function isTokenExpired(token) {
  if (!token || typeof token !== "string") return true;
  if (token.split(".").length !== 3) return false;
  try {
    const payload = decodeJwtPayload(token);
    return typeof payload?.exp === "number" && payload.exp * 1000 <= Date.now();
  } catch {
    return false;
  }
}

function clearPersistedTokens() {
  const local = getStorage("localStorage");
  const session = getStorage("sessionStorage");
  for (const storage of [local, session]) {
    try {
      storage?.removeItem(AUTH_TOKEN_KEY);
      storage?.removeItem(LEGACY_TOKEN_KEY);
    } catch {
      // Cheklangan kontekstlarda storage xatolarini e'tiborsiz qoldiramiz
    }
  }
}

function readPersistedToken() {
  const local = getStorage("localStorage");
  const session = getStorage("sessionStorage");
  try {
    // sessionStorage nusxasi faqat localStorage umuman bo'lmagan muhitda ishlatiladi.
    // Aks holda boshqa tabda chiqilganda (localStorage tozalangan) bu tabning
    // sessionStorage'idagi eski token localStorage'ga qayta yozilib, chiqish bekor bo'lardi.
    const raw =
      (local
        ? local.getItem(AUTH_TOKEN_KEY)
        : session?.getItem(AUTH_TOKEN_KEY)) ||
      local?.getItem(LEGACY_TOKEN_KEY) ||
      session?.getItem(LEGACY_TOKEN_KEY);

    const clean = typeof raw === "string" && raw.trim() ? raw.trim() : null;
    if (!clean) return null;

    if (isTokenExpired(clean)) {
      clearPersistedTokens();
      return null;
    }

    // Eski kalitlardan yangi kalitga ko'chirish
    if (!local?.getItem(AUTH_TOKEN_KEY)) {
      local?.setItem(AUTH_TOKEN_KEY, clean);
    }
    local?.removeItem(LEGACY_TOKEN_KEY);
    session?.removeItem(LEGACY_TOKEN_KEY);
    return clean;
  } catch {
    return null;
  }
}

function writePersistedToken(token) {
  if (!token) {
    clearPersistedTokens();
    return;
  }
  try {
    getStorage("localStorage")?.setItem(AUTH_TOKEN_KEY, token);
    getStorage("sessionStorage")?.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // Cheklangan kontekstlarda storage xatolarini e'tiborsiz qoldiramiz
  }
}

let inMemoryToken = readPersistedToken();

function notify(listeners, value) {
  for (const listener of listeners) {
    try {
      listener(value);
    } catch {
      // Obunachi xatolari boshqalarga ta'sir qilmasin
    }
  }
}

/* ----------------------------- Foydalanuvchi keshi ----------------------------- */

// useSyncExternalStore barqaror snapshot talab qiladi: xom JSON o'zgarmasa, o'sha obyekt qaytariladi
let cachedUserRaw;
let cachedUser = null;

function readUserSnapshot() {
  const local = getStorage("localStorage");
  let raw = null;
  try {
    raw = local?.getItem(AUTH_USER_KEY) ?? null;
    if (raw === null) {
      const legacy = local?.getItem(LEGACY_PROFILE_KEY);
      if (legacy) {
        local?.setItem(AUTH_USER_KEY, legacy);
        local?.removeItem(LEGACY_PROFILE_KEY);
        raw = legacy;
      }
    }
  } catch {
    raw = null;
  }

  if (raw !== cachedUserRaw) {
    cachedUserRaw = raw;
    const parsed = parseStoredJson(raw);
    cachedUser = parsed && typeof parsed === "object" ? parsed : null;
  }
  return cachedUser;
}

function emitUserChange() {
  notify(userListeners, readUserSnapshot());
}

if (typeof window !== "undefined") {
  // Boshqa tablarda login/logout bo'lsa sinxronlash
  window.addEventListener("storage", (event) => {
    if (event.key === AUTH_TOKEN_KEY || event.key === null) {
      // Boshqa tabda chiqildi — shu tabning sessionStorage nusxasi ham o'chiriladi
      if (event.key === null || event.newValue === null) {
        try {
          getStorage("sessionStorage")?.removeItem(AUTH_TOKEN_KEY);
        } catch {
          // storage yopiq bo'lsa e'tiborsiz
        }
      }
      const next = readPersistedToken();
      if (next !== inMemoryToken) {
        inMemoryToken = next;
        notify(tokenListeners, inMemoryToken);
      }
    }
    if (event.key === AUTH_USER_KEY || event.key === null) {
      emitUserChange();
    }
  });
}

/* ---------------------------------- Ochiq API ---------------------------------- */

export function getAuthToken() {
  if (!inMemoryToken) {
    inMemoryToken = readPersistedToken();
  }
  return inMemoryToken;
}

export function setAuthSession(token, user) {
  const clean = typeof token === "string" && token.trim() ? token.trim() : null;
  inMemoryToken = clean;
  writePersistedToken(clean);
  if (user) {
    try {
      getStorage("localStorage")?.setItem(AUTH_USER_KEY, JSON.stringify(user));
      getStorage("localStorage")?.removeItem(LEGACY_PROFILE_KEY);
    } catch {
      // Storage to'lgan yoki cheklangan bo'lishi mumkin
    }
  }
  notify(tokenListeners, inMemoryToken);
  emitUserChange();
}

export function clearAuthSession() {
  inMemoryToken = null;
  writePersistedToken(null);
  removeStorageKeys([AUTH_USER_KEY, LEGACY_PROFILE_KEY]);
  notify(tokenListeners, null);
  emitUserChange();
}

/** Saqlangan foydalanuvchining nusxasi (keshni tasodifan o'zgartirib yubormaslik uchun). */
export function getStoredAuthUser(fallback = null) {
  const user = readUserSnapshot();
  return user ? { ...user } : fallback;
}

/** React useSyncExternalStore uchun barqaror (keshlangan) snapshot. */
export function getAuthUserSnapshot() {
  return readUserSnapshot();
}

/**
 * Saqlangan foydalanuvchi ma'lumotlarini qisman yangilaydi.
 * `updater` joriy foydalanuvchini oladi va yangi obyekt qaytaradi.
 */
export function updateStoredAuthUserFields(updater) {
  if (typeof updater !== "function") return;
  try {
    const current = readUserSnapshot();
    if (!current) return;
    const nextUser = updater({ ...current });
    if (nextUser) {
      getStorage("localStorage")?.setItem(
        AUTH_USER_KEY,
        JSON.stringify(nextUser),
      );
    }
  } catch {
    // Storage xatolarini e'tiborsiz qoldiramiz
  }
  emitUserChange();
}

/** Joriy foydalanuvchi ID si: avval tokendan, bo'lmasa saqlangan profildan. */
export function getCurrentUserId() {
  try {
    const token = getAuthToken();
    if (token && token.includes(".")) {
      const payload = decodeJwtPayload(token);
      const uid = payload?.userId;
      if (uid) return String(uid);
    }
    const u = getStoredAuthUser(null);
    if (u && (u._id || u.id)) return String(u._id || u.id);
  } catch {
    // Buzilgan token yoki storage — foydalanuvchi aniqlanmadi
  }
  return null;
}

export function subscribeAuthToken(listener) {
  tokenListeners.add(listener);
  return () => tokenListeners.delete(listener);
}

export function subscribeAuthUser(listener) {
  userListeners.add(listener);
  return () => userListeners.delete(listener);
}
