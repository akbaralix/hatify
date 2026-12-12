import jwt from "jsonwebtoken";
import User from "../db/User/User.js";
import { isDbConnected } from "../db/db.js";
import { findMemoryUserById, saveMemoryUser } from "../db/memoryStore.js";
import { JWT_SECRET } from "../config/env.js";
import { extractRequestTokenWithSource } from "../utils/tokenExtractor.js";

/**
 * Token payloadidan foydalanuvchini topadi (userId, bo'lmasa telegramId bo'yicha).
 * HTTP va socket bir xil foydalanuvchini aniqlashi uchun umumiy.
 */
export async function resolveUserFromToken(decoded) {
  if (!decoded?.userId && !decoded?.telegramId) return null;

  if (isDbConnected()) {
    let user = null;
    if (decoded.userId) {
      try {
        user = await User.findById(decoded.userId);
      } catch (err) {
        if (err?.name !== "CastError") {
          throw err;
        }
      }
    }
    if (!user && decoded.telegramId) {
      user = await User.findOne({ telegramId: String(decoded.telegramId) });
    }
    return user;
  }

  let memUser = decoded.userId ? findMemoryUserById(decoded.userId) : null;
  if (!memUser && decoded.userId) {
    memUser = saveMemoryUser({
      _id: String(decoded.userId),
      telegramId: String(decoded.telegramId || ""),
      firstName: "Foydalanuvchi",
      lastName: "",
      studyPlace: "maktab",
      course: "10-sinf",
    });
  }
  return memUser;
}

export const authMiddleware = async (req, res, next) => {
  const { token, source } = extractRequestTokenWithSource(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Avtorizatsiyadan o'tilmagan. Token topilmadi.",
    });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({
      success: false,
      message: "Yaroqsiz yoki muddati o'tgan token.",
    });
  }

  try {
    const user = await resolveUserFromToken(decoded);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Foydalanuvchi topilmadi yoki token eskirgan.",
      });
    }

    req.user = user;
    req.authToken = token;
    req.authTokenSource = source;
    next();
  } catch (err) {
    console.error("authMiddleware DB xatosi:", err?.message || err);
    return res.status(503).json({
      success: false,
      message: "Ma'lumotlar bazasi bilan vaqtinchalik aloqa uzildi.",
    });
  }
};

export const optionalAuthMiddleware = async (req, res, next) => {
  try {
    const { token, source } = extractRequestTokenWithSource(req);
    if (token) {
      const decoded = jwt.verify(token, JWT_SECRET);
      const user = await resolveUserFromToken(decoded);
      if (user) {
        req.user = user;
        req.authToken = token;
        req.authTokenSource = source;
      }
    }
  } catch {
    // optional, so continue without req.user
  }
  next();
};

/**
 * Tokenni tekshirib, HTTP so'rovlardagidek foydalanuvchi ID sini qaytaradi.
 * Token yaroqsiz yoki foydalanuvchi topilmasa — null.
 */
export async function resolveUserIdFromToken(token) {
  if (typeof token !== "string" || !token.trim()) return null;
  let decoded;
  try {
    decoded = jwt.verify(token.trim(), JWT_SECRET);
  } catch {
    return null;
  }
  try {
    const user = await resolveUserFromToken(decoded);
    if (user?._id) return String(user._id);
  } catch {
    // Baza vaqtincha ishlamasa — tokendagi ID bilan davom etamiz
  }
  const uid = decoded?.userId || decoded?.id || decoded?._id;
  return uid ? String(uid) : null;
}
