function getDefaultStorage() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}

export function removeStorageKeys(keys = [], storage = getDefaultStorage()) {
  if (!storage || !Array.isArray(keys)) return;
  for (const key of keys) {
    if (!key) continue;
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}

export function parseStoredJson(raw, fallback = null) {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
