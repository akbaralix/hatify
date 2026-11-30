function getDefaultStorage() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}

export function getMigratedStorageItem(
  newKey,
  legacyKey,
  storage = getDefaultStorage(),
) {
  if (!storage || !newKey) return null;
  try {
    const newVal = storage.getItem(newKey);
    const legacyVal = legacyKey ? storage.getItem(legacyKey) : null;

    if (newVal !== null && newVal !== undefined) {
      if (legacyKey && legacyVal !== null && legacyVal !== undefined) {
        storage.removeItem(legacyKey);
      }
      return newVal;
    }

    if (legacyKey && legacyVal !== null && legacyVal !== undefined) {
      storage.setItem(newKey, legacyVal);
      storage.removeItem(legacyKey);
      return legacyVal;
    }

    return null;
  } catch {
    return null;
  }
}

export function migrateStoragePrefix(
  oldPrefix,
  newPrefix,
  storage = getDefaultStorage(),
) {
  if (!storage || !oldPrefix || !newPrefix) return [];
  const migrated = [];
  try {
    const keys = [];
    if (typeof storage.length === "number" && typeof storage.key === "function") {
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k) keys.push(k);
      }
    } else {
      keys.push(...Object.keys(storage));
    }

    for (const oldKey of keys) {
      if (!oldKey.startsWith(oldPrefix)) continue;
      const suffix = oldKey.slice(oldPrefix.length);
      const newKey = `${newPrefix}${suffix}`;
      const legacyVal = storage.getItem(oldKey);
      const existingNew = storage.getItem(newKey);
      if (
        (existingNew === null || existingNew === undefined) &&
        legacyVal !== null &&
        legacyVal !== undefined
      ) {
        storage.setItem(newKey, legacyVal);
      }
      storage.removeItem(oldKey);
      migrated.push({ oldKey, newKey, suffix });
    }
  } catch {
    // Ignore storage iteration restrictions
  }
  return migrated;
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
