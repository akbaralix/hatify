import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../config/env.js";

/**
 * JWT ni tekshirib, ichidagi foydalanuvchi ID sini qaytaradi.
 * Eski tokenlar bilan moslik uchun `id` / `_id` maydonlari ham qabul qilinadi.
 * Token yaroqsiz yoki ID bo'lmasa — null.
 */
export function getUserIdFromToken(token) {
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const uid = decoded?.userId || decoded?.id || decoded?._id;
    return uid ? String(uid) : null;
  } catch {
    return null;
  }
}
