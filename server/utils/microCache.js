/**
 * Qisqa muddatli xotira keshi + "single-flight".
 *
 * Ko'p foydalanuvchi bir vaqtda bir xil ommaviy ma'lumotni so'raganda (reyting, ommaviy
 * viktorinalar) bazaga har biri uchun alohida so'rov ketmasin: natija bir necha soniya
 * keshda turadi, kesh bo'sh paytda kelgan parallel so'rovlar esa bitta bazaviy so'rovni kutadi.
 */
export function createMicroCache({ ttlMs, maxEntries = 200 }) {
  const store = new Map(); // key -> { value, expiresAt }
  const inflight = new Map(); // key -> Promise

  async function get(key, loader) {
    const now = Date.now();
    const hit = store.get(key);
    if (hit && hit.expiresAt > now) return hit.value;

    const pending = inflight.get(key);
    if (pending) return pending;

    const promise = (async () => {
      try {
        const value = await loader();
        if (store.size >= maxEntries && !store.has(key)) {
          store.delete(store.keys().next().value);
        }
        store.set(key, { value, expiresAt: Date.now() + ttlMs });
        return value;
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, promise);
    return promise;
  }

  function clear() {
    store.clear();
  }

  return { get, clear };
}
