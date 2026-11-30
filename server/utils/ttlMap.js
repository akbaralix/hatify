export class TtlMap {
  constructor(ttlMs = 15 * 60 * 1000, cleanupIntervalMs = 5 * 60 * 1000) {
    this.ttlMs = ttlMs;
    this.store = new Map();
    this.cleanupTimer =
      cleanupIntervalMs > 0
        ? setInterval(() => this.prune(), cleanupIntervalMs)
        : null;
    this.cleanupTimer?.unref?.();
  }

  set(key, value, ttlMs = this.ttlMs) {
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
    return this;
  }

  get(key, now = Date.now()) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (now > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  delete(key) {
    return this.store.delete(key);
  }

  prune(now = Date.now()) {
    for (const [key, entry] of this.store.entries()) {
      if (!entry || now > entry.expiresAt) {
        this.store.delete(key);
      }
    }
  }

  get size() {
    this.prune();
    return this.store.size;
  }

  destroy() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.store.clear();
  }
}
