import jwt from "jsonwebtoken";
import { recordVisit } from "../services/analyticsService.js";
import { JWT_SECRET } from "../utils/jwtSecret.js";
import { extractRequestToken } from "../utils/tokenExtractor.js";

export function visitorTracker(req, res, next) {
  // Agar auth token (Bearer yoki cookie) bo'lsa, foydalanuvchi ID sini aniqlash
  try {
    const token = extractRequestToken(req);
    if (token) {
      const decoded = jwt.verify(token, JWT_SECRET);
      if (decoded?.userId) {
        req.user = { _id: decoded.userId };
      }
    }
  } catch {}

  // Tashrifni asinxron hisoblash (foydalanuvchi javobini kechiktirmaydi)
  recordVisit(req).catch(() => {});

  next();
}

export default visitorTracker;
