import mongoose from "mongoose";
import User from "../db/User/User.js";
import { isDbConnected } from "../db/db.js";
import { isValidObjectId } from "../utils/validators.js";

/** Anti-farm: bitta sessiya uchun XP qayta berilmasligi uchun saqlanadigan oxirgi sessiyalar soni. */
const RECENT_XP_SESSIONS_LIMIT = 50;
const RETRY_INTERVAL_MS = 10 * 1000;

/** Hali bazaga yozilmagan XP: "sessionId:userId" -> { userId, sessionId, xp, writing } */
const pending = new Map();

/**
 * Bitta atomik so'rov: shu sessiya uchun XP hali berilmagan bo'lsagina qo'shiladi. Shuning uchun
 * javobi yo'qolgan yozuvni qayta yuborish ham XP'ni ikki marta bermaydi.
 */
async function writeXp({ userId, sessionId, xp }) {
  await User.collection.updateOne(
    {
      _id: new mongoose.Types.ObjectId(userId),
      recentQuizSessions: { $ne: sessionId },
    },
    {
      $inc: { xp, solvedQuizzes: 1 },
      $push: {
        recentQuizSessions: {
          $each: [sessionId],
          $position: 0,
          $slice: RECENT_XP_SESSIONS_LIMIT,
        },
      },
    },
  );
}

/** Yozuv davom etayotgan bo'lsa o'shani kutadi; xato bo'lsa XP navbatda qoladi. */
function settle(key, grant) {
  grant.writing ??= writeXp(grant)
    .then(() => pending.delete(key))
    .catch((err) => console.error("XP yozilmadi, qayta urinib ko'riladi:", err?.message || err))
    .finally(() => {
      grant.writing = null;
    });
  return grant.writing;
}

/** O'yin uchun XP beradi. Baza uzilgan bo'lsa XP yo'qolmaydi: aloqa tiklangach yoziladi. */
export function grantGameXp({ userId, sessionId, xp }) {
  const uid = String(userId);
  if (!isValidObjectId(uid)) return;
  const key = `${sessionId}:${uid}`;
  const grant = { userId: uid, sessionId: String(sessionId), xp, writing: null };
  pending.set(key, grant);
  settle(key, grant);
}

/** Navbatdagi XP'ni yozadi (davriy va server to'xtashidan oldin). */
export async function flushPendingXp() {
  if (pending.size === 0 || !isDbConnected()) return;
  await Promise.all([...pending].map(([key, grant]) => settle(key, grant)));
}

setInterval(flushPendingXp, RETRY_INTERVAL_MS).unref();
