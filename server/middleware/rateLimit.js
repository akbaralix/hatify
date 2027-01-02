import { getClientIp } from "../utils/clientIp.js";

/** Xotira himoyasi: juda ko'p turli kalit (masalan, IP'lar) kelsa eskilari tashlanadi. */
const MAX_TRACKED_KEYS = 200000;

/**
 * Yengil, tashqi kutubxonasiz "fixed window" rate limiter.
 * Bitta server instansiyasi uchun mo'ljallangan (xotirada saqlanadi).
 */
export function createRateLimiter({
  windowMs,
  max,
  keyFn = (req) => getClientIp(req),
  message = "Juda ko'p so'rov yuborildi. Birozdan so'ng qayta urinib ko'ring.",
  // true bo'lsa faqat muvaffaqiyatsiz (status >= 400) so'rovlar hisoblanadi
  skipSuccessfulRequests = false,
  // true qaytargan so'rovlar umuman hisoblanmaydi (masalan, o'z limiti bor yo'l)
  skip = () => false,
  // Chegara oshganda JSON o'rniga boshqa javob (masalan, HTML sahifa)
  onLimit = null,
}) {
  const hits = new Map();

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, windowMs);
  cleanupTimer.unref?.();

  return function rateLimit(req, res, next) {
    if (skip(req)) return next();
    const key = String(keyFn(req) || "unknown");
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      if (!entry && hits.size >= MAX_TRACKED_KEYS) {
        // Eng eski kalit (Map qo'shilish tartibini saqlaydi) chiqariladi
        hits.delete(hits.keys().next().value);
      }
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > max) {
      res.set("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
      if (onLimit) return onLimit(req, res);
      return res.status(429).json({ success: false, error: message, message });
    }
    if (skipSuccessfulRequests) {
      const countedEntry = entry;
      res.on("finish", () => {
        if (res.statusCode < 400 && countedEntry.count > 0) countedEntry.count -= 1;
      });
    }
    return next();
  };
}

/** Avtorizatsiyadan o'tgan foydalanuvchi bo'yicha, bo'lmasa IP bo'yicha kalit. */
export const userOrIpKey = (req) =>
  req.user?._id ? `u:${String(req.user._id)}` : `ip:${getClientIp(req)}`;
