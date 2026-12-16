import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../config/env.js";

/** JWT ni tekshiradi va payloadni qaytaradi. Yaroqsiz yoki muddati o'tgan bo'lsa — null. */
export function verifyAuthToken(token) {
  if (typeof token !== "string" || !token.trim()) return null;
  try {
    return jwt.verify(token.trim(), JWT_SECRET);
  } catch {
    return null;
  }
}

/**
 * JWT ni tekshirib, ichidagi foydalanuvchi ID sini qaytaradi (bazaga murojaatsiz —
 * analitika kabi yengil joylar uchun). Token yaroqsiz yoki ID bo'lmasa — null.
 */
export function getUserIdFromToken(token) {
  const uid = verifyAuthToken(token)?.userId;
  return uid ? String(uid) : null;
}
