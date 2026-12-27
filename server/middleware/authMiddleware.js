import User from "../db/User/User.js";
import { isDbConnected } from "../db/db.js";
import { verifyAuthToken } from "../utils/jwtUser.js";
import { TtlMap } from "../utils/ttlMap.js";
import { isValidObjectId } from "../utils/validators.js";
import { extractRequestTokenWithSource } from "../utils/tokenExtractor.js";
import { sendDbOffline } from "./errorHandler.js";

/** Token payloadidan foydalanuvchini topadi (userId, bo'lmasa telegramId bo'yicha). */
async function resolveUserFromToken(decoded) {
  let user = null;
  if (decoded?.userId) {
    try {
      user = await User.findById(decoded.userId);
    } catch (err) {
      if (err?.name !== "CastError") {
        throw err;
      }
    }
  }
  if (!user && decoded?.telegramId) {
    user = await User.findOne({ telegramId: String(decoded.telegramId) });
  }
  return user;
}

export const authMiddleware = async (req, res, next) => {
  const { token, source } = extractRequestTokenWithSource(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Avtorizatsiyadan o'tilmagan. Token topilmadi.",
    });
  }

  const decoded = verifyAuthToken(token);
  if (!decoded) {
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

    if (user.isBanned === true) {
      return res.status(401).json({
        success: false,
        code: "ACCOUNT_BANNED",
        message: "Hisobingiz administrator tomonidan bloklangan.",
      });
    }

    req.user = user;
    req.authToken = token;
    req.authTokenSource = source;
    next();
  } catch (err) {
    console.error("authMiddleware DB xatosi:", err?.message || err);
    return sendDbOffline(res);
  }
};

export const optionalAuthMiddleware = async (req, res, next) => {
  try {
    const { token, source } = extractRequestTokenWithSource(req);
    if (token) {
      const decoded = verifyAuthToken(token);
      const user = decoded ? await resolveUserFromToken(decoded) : null;
      // Bloklangan foydalanuvchi mehmon sifatida davom etadi
      if (user && user.isBanned !== true) {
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
 * Socket ulanishi uchun yengil tekshiruv: to'liq Mongoose hujjati o'rniga faqat _id
 * o'qiladi (minglab ulanishda har biri uchun hujjat yaratish CPU ni band qilardi).
 */
async function resolveUserIdLean(decoded) {
  let found = null;
  if (decoded?.userId && isValidObjectId(String(decoded.userId))) {
    found = await User.findById(decoded.userId).select("_id isBanned").lean();
  }
  if (!found && decoded?.telegramId) {
    found = await User.findOne({ telegramId: String(decoded.telegramId) })
      .select("_id isBanned")
      .lean();
  }
  if (found?.isBanned === true) return null;
  return found?._id ? String(found._id) : null;
}

/**
 * Socket uchun: tokenni tekshirib, foydalanuvchi ID sini qaytaradi. Token yaroqsiz — null.
 */
// Socket ulanishlarida foydalanuvchi mavjudligi natijasi keshlanadi: o'chirilgan hisob
// tokeni ko'pi bilan shuncha vaqt ishlaydi, minglab qayta ulanish esa bazani band qilmaydi
const SOCKET_USER_CACHE_TTL_MS = 5 * 60 * 1000;
const socketUserCache = new TtlMap(SOCKET_USER_CACHE_TTL_MS); // token userId -> userId | null

export async function resolveUserIdFromToken(token) {
  const decoded = verifyAuthToken(token);
  if (!decoded) return null;

  const key = decoded.userId ? `u:${decoded.userId}` : `t:${decoded.telegramId || ""}`;
  const cached = socketUserCache.get(key);
  if (cached !== undefined) return cached;

  // Baza javob bermasa ham jonli o'yin uzilmasin: imzolangan userId ga ishoniladi (keshlanmaydi)
  const signedUserId = decoded.userId ? String(decoded.userId) : null;
  if (!isDbConnected()) return signedUserId;

  try {
    // Avval token userId si tekshirilmasdan qabul qilinardi — o'chirilgan foydalanuvchi
    // ham socket orqali o'ynay olardi
    const userId = await resolveUserIdLean(decoded);
    socketUserCache.set(key, userId);
    return userId;
  } catch {
    return signedUserId;
  }
}
