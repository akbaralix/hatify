import { recordVisit } from "../services/analyticsService.js";
import { getUserIdFromToken } from "../utils/jwtUser.js";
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
  // Yaroqsiz token — tashrif anonim sifatida hisoblanadi
  const token = extractRequestToken(req);
  const trackedUserId = token ? getUserIdFromToken(token) : null;

  // Tashrifni asinxron hisoblash (foydalanuvchi javobini kechiktirmaydi)
  recordVisit(req, { userId: trackedUserId }).catch(() => {});

  next();
}

export default visitorTracker;
