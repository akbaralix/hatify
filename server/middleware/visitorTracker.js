import jwt from "jsonwebtoken";
import { recordVisit } from "../services/analyticsService.js";
import { JWT_SECRET } from "../config/env.js";
import { extractRequestToken } from "../utils/tokenExtractor.js";

const STATIC_OR_INTERNAL_RE =
  /^\/(?:assets\/|socket\.io\/|api\/health$|favicon|manifest\.json$|robots\.txt$|sitemap\.xml$)/i;
const STATIC_EXT_RE =
  /\.(?:js|mjs|css|map|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|eot|mp3|m4a|wav|ogg|pdf)$/i;

export function visitorTracker(req, res, next) {
  if (req.method === "OPTIONS" || req.method === "HEAD") {
    return next();
  }

  const reqPath = req.path || req.url || "/";
  if (STATIC_OR_INTERNAL_RE.test(reqPath) || STATIC_EXT_RE.test(reqPath)) {
    return next();
  }

  // Agar auth token (Bearer yoki cookie) bo'lsa, foydalanuvchi ID sini aniqlash
  let trackedUserId = null;
  try {
    const token = extractRequestToken(req);
    if (token) {
      const decoded = jwt.verify(token, JWT_SECRET);
      if (decoded?.userId) {
        trackedUserId = String(decoded.userId);
      }
    }
  } catch {
    // Yaroqsiz token — tashrif anonim sifatida hisoblanadi
  }

  // Tashrifni asinxron hisoblash (foydalanuvchi javobini kechiktirmaydi)
  recordVisit(req, { userId: trackedUserId }).catch(() => {});

  next();
}

export default visitorTracker;
