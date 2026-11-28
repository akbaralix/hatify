const AUTH_TOKEN_KEY = "hatify_auth_token";
const listeners = new Set();

function isTokenExpired(token) {
  if (!token || typeof token !== "string") return true;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded));
    if (typeof payload?.exp === "number" && payload.exp * 1000 <= Date.now()) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function readPersistedToken() {
  if (typeof window === "undefined") return null;
  try {
    const raw =
      window.localStorage?.getItem(AUTH_TOKEN_KEY) ||
      window.sessionStorage?.getItem(AUTH_TOKEN_KEY) ||
      window.localStorage?.getItem("token") ||
      window.sessionStorage?.getItem("token");

    const clean = typeof raw === "string" && raw.trim() ? raw.trim() : null;
    if (!clean) return null;

    if (isTokenExpired(clean)) {
      window.localStorage?.removeItem(AUTH_TOKEN_KEY);
      window.sessionStorage?.removeItem(AUTH_TOKEN_KEY);
      window.localStorage?.removeItem("token");
      window.sessionStorage?.removeItem("token");
      return null;
    }

    if (!window.localStorage?.getItem(AUTH_TOKEN_KEY)) {
      window.localStorage?.setItem(AUTH_TOKEN_KEY, clean);
    }
    return clean;
  } catch {
    return null;
  }
}

function writePersistedToken(token) {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.localStorage?.setItem(AUTH_TOKEN_KEY, token);
      window.sessionStorage?.setItem(AUTH_TOKEN_KEY, token);
    } else {
      window.localStorage?.removeItem(AUTH_TOKEN_KEY);
      window.sessionStorage?.removeItem(AUTH_TOKEN_KEY);
      window.localStorage?.removeItem("token");
      window.sessionStorage?.removeItem("token");
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

let inMemoryToken = readPersistedToken();

function notifyListeners() {
  for (const listener of listeners) {
    try {
      listener(inMemoryToken);
    } catch {
      // Ignore subscriber errors
    }
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === AUTH_TOKEN_KEY || event.key === null) {
      const next = readPersistedToken();
      if (next !== inMemoryToken) {
        inMemoryToken = next;
        notifyListeners();
      }
    }
  });
}

export function getAuthToken() {
  if (!inMemoryToken) {
    inMemoryToken = readPersistedToken();
  }
  return inMemoryToken;
}

export function setAuthToken(token) {
  const clean = typeof token === "string" && token.trim() ? token.trim() : null;
  inMemoryToken = clean;
  writePersistedToken(clean);
  notifyListeners();
}

export function setAuthSession(token, user) {
  const clean = typeof token === "string" && token.trim() ? token.trim() : null;
  inMemoryToken = clean;
  writePersistedToken(clean);
  try {
    if (typeof window !== "undefined" && user) {
      const userStr = JSON.stringify(user);
      const profileStr = JSON.stringify({
        name: `${user.firstName || ""} ${user.lastName || ""}`.trim(),
        username: user.username || user.telegramUsername || "user",
        profilePic: user.profilePic || "",
        bio: user.bio || "",
        studyPlace: user.studyPlace,
        course: user.course,
        xp: user.xp || 0,
        readingBook: user.readingBook?.currentPage || 0,
        solvedQuizzes: user.solvedQuizzes || 0,
      });

      window.localStorage?.setItem("hatify_user", userStr);
      window.localStorage?.setItem("hatify_user_profile", profileStr);
      window.localStorage?.setItem("ziyo_user", userStr);
      window.localStorage?.setItem("ziyo_user_profile", profileStr);
      window.dispatchEvent(new Event("storage"));
    }
  } catch {
    // Ignore storage errors
  }
  notifyListeners();
}

export function clearAuthSession() {
  inMemoryToken = null;
  writePersistedToken(null);
  try {
    if (typeof window !== "undefined") {
      window.localStorage?.removeItem("hatify_user");
      window.localStorage?.removeItem("hatify_user_profile");
      window.localStorage?.removeItem("ziyo_user");
      window.localStorage?.removeItem("ziyo_user_profile");
      window.dispatchEvent(new Event("storage"));
    }
  } catch {
    // Ignore storage errors
  }
  notifyListeners();
}

export function getStoredAuthUser(fallback = null) {
  if (typeof window === "undefined") return fallback;
  try {
    const keys = [
      "hatify_user",
      "ziyo_user",
      "hatify_user_profile",
      "ziyo_user_profile",
    ];
    for (const key of keys) {
      const raw = window.localStorage?.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return parsed;
      }
    }
  } catch {
    // Ignore storage parse errors
  }
  return fallback;
}

export function updateStoredAuthUserFields(updater) {
  if (typeof window === "undefined" || typeof updater !== "function") return;
  try {
    const rawUser =
      window.localStorage?.getItem("hatify_user") ||
      window.localStorage?.getItem("ziyo_user");
    if (rawUser) {
      const parsedUser = JSON.parse(rawUser);
      const nextUser = updater(parsedUser || {});
      if (nextUser) {
        const userJson = JSON.stringify(nextUser);
        window.localStorage?.setItem("hatify_user", userJson);
        window.localStorage?.setItem("ziyo_user", userJson);
      }
    }

    const rawProf =
      window.localStorage?.getItem("hatify_user_profile") ||
      window.localStorage?.getItem("ziyo_user_profile");
    if (rawProf) {
      const parsedProf = JSON.parse(rawProf);
      const nextProf = updater(parsedProf || {});
      if (nextProf) {
        const profJson = JSON.stringify(nextProf);
        window.localStorage?.setItem("hatify_user_profile", profJson);
        window.localStorage?.setItem("ziyo_user_profile", profJson);
      }
    }

    window.dispatchEvent(new Event("storage"));
  } catch {
    // Ignore storage update errors
  }
}

export function subscribeAuthToken(listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
