/**
 * Faol jonli o'yinlar keshi (bazadagi sessiyalar uchun).
 *
 * Avval har bir socket hodisasi (har bir javob!) o'yin hujjatini bazadan to'liq o'qib,
 * Mongoose obyektiga aylantirib, to'liq qayta saqlardi — yuklama sinovida server CPU
 * vaqtining ~62% i shunga ketgan va 200+ o'yinda server qotib qolgan.
 *
 * Endi:
 * - o'yin birinchi murojaatda bazadan bir marta (lean) o'qiladi va xotirada turadi;
 * - barcha o'zgarishlar xotiradagi oddiy obyektda bajariladi;
 * - bazaga fonda, o'yin boshiga ko'pi bilan FLUSH_DELAY_MS (5 s) da bir marta, faqat o'zgaruvchan
 *   maydonlar ($set) driver orqali yoziladi (Mongoose hidratsiyasiz);
 * - muhim holatlarda (o'yin tugashi) yozuv darhol bajariladi va kutiladi.
 *
 * Bir server jarayoni uchun mo'ljallangan (taymerlar va qulflar ham xotirada — gameSocket.js).
 */
import mongoose from "mongoose";
import GameSession from "../db/Quiz/GameSession.js";
import QuizGame from "../db/Quiz/QuizGame.js";
import { isValidObjectId } from "../utils/validators.js";
import { hasQuizSnapshot } from "../utils/quizSnapshot.js";
import { MINUTE_MS } from "../config/constants.js";

/**
 * Fonda yozish oralig'i. Qisqaroq bo'lsa (1,5 s) 1000 o'yinda ~660 yozuv/s bo'lib, REST so'rovlari
 * baza navbatida kutib qolardi. Server kutilmaganda o'chsa ko'pi bilan shuncha vaqtlik javoblar
 * yo'qoladi — o'yin bazadagi oxirgi holatdan davom etadi. O'yin tugashi darhol yoziladi.
 */
const FLUSH_DELAY_MS = 5000;
const FLUSH_RETRY_MS = 5000;
/** Tugagan o'yin natijalar ekrani va "keyingi o'yin" uchun shuncha vaqt keshda qoladi. */
const ENDED_TTL_MS = 15 * MINUTE_MS;
/** Hech qanday hodisa bo'lmagan faol o'yin keshdan chiqariladi (kerak bo'lsa bazadan qayta o'qiladi). */
const IDLE_TTL_MS = 30 * MINUTE_MS;
const EVICT_INTERVAL_MS = MINUTE_MS;

const { ObjectId } = mongoose.Types;

/** sessionId -> { doc, dirty, flushing, timer, lastAccess, flushPromise } */
const entries = new Map();
/** Bir vaqtda kelgan birinchi murojaatlar bazani bir marta o'qisin. */
const loading = new Map();

const toObjectId = (value) => {
  if (!value) return null;
  if (value instanceof ObjectId) return value;
  const str = String(value);
  return isValidObjectId(str) ? new ObjectId(str) : null;
};

/** O'yinchini bazaga yoziladigan shaklga keltiradi (ID lar ObjectId, sanalar Date). */
function toDbPlayer(p) {
  return {
    _id: toObjectId(p._id) || new ObjectId(),
    socketId: p.socketId || "",
    userId: toObjectId(p.userId),
    playerToken: p.playerToken || "",
    name: p.name,
    profilePic: p.profilePic || "",
    score: p.score || 0,
    streak: p.streak || 0,
    connected: p.connected !== false,
    lastSeenAt: p.lastSeenAt ? new Date(p.lastSeenAt) : new Date(),
    answers: (p.answers || []).map((a) => ({
      questionIndex: a.questionIndex,
      chosenIndex: a.chosenIndex,
      isCorrect: a.isCorrect,
      timeMs: a.timeMs,
      pointsEarned: a.pointsEarned,
      streak: a.streak,
    })),
    joinedAt: p.joinedAt ? new Date(p.joinedAt) : new Date(),
    carriedFrom: p.carriedFrom || "",
  };
}

const toDateOrNull = (value) => (value ? new Date(value) : null);

/** O'yin davomida o'zgaradigan maydonlar — faqat shular yoziladi (quiz, host, pin o'zgarmaydi). */
function buildUpdate(doc) {
  return {
    status: doc.status,
    currentQuestion: doc.currentQuestion,
    countdownEndsAt: toDateOrNull(doc.countdownEndsAt),
    questionStartedAt: toDateOrNull(doc.questionStartedAt),
    questionEndsAt: toDateOrNull(doc.questionEndsAt),
    startedAt: toDateOrNull(doc.startedAt),
    endedAt: toDateOrNull(doc.endedAt),
    reactionsEnabled: doc.reactionsEnabled !== false,
    isLocked: Boolean(doc.isLocked),
    hideTextOnPlayers: Boolean(doc.hideTextOnPlayers),
    backgroundTheme: doc.backgroundTheme || "default",
    nextSession: doc.nextSession
      ? { ...doc.nextSession, linkedAt: toDateOrNull(doc.nextSession.linkedAt) }
      : null,
    players: (doc.players || []).map(toDbPlayer),
    updatedAt: new Date(),
  };
}

async function writeEntry(entry) {
  entry.dirty = false;
  entry.flushing = true;
  const update = buildUpdate(entry.doc); // sinxron: shu lahzadagi holat yoziladi
  try {
    await GameSession.collection.updateOne({ _id: entry.doc._id }, { $set: update });
  } catch (err) {
    console.error("Jonli o'yinni bazaga yozishda xatolik:", err?.message || err);
    entry.dirty = true;
  } finally {
    entry.flushing = false;
  }
}

/** Kutilayotgan yozuvni hozir bajaradi; davom etayotgan yozuv bo'lsa, tugashini kutadi. */
async function flushEntry(entry) {
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  while (entry.flushPromise) await entry.flushPromise;
  if (!entry.dirty) return;
  entry.flushPromise = writeEntry(entry);
  try {
    await entry.flushPromise;
  } finally {
    entry.flushPromise = null;
  }
  // Yozuv paytida yangi o'zgarish bo'lgan yoki xato bo'lgan bo'lsa — keyinroq yana
  if (entry.dirty && entries.get(String(entry.doc._id)) === entry) {
    scheduleFlush(entry, FLUSH_RETRY_MS);
  }
}

function scheduleFlush(entry, delayMs = FLUSH_DELAY_MS) {
  if (entry.timer) return;
  entry.timer = setTimeout(() => {
    entry.timer = null;
    flushEntry(entry).catch((err) => console.error("flush error:", err));
  }, delayMs);
  entry.timer.unref?.();
}

async function loadFromDb(sessionId) {
  if (!isValidObjectId(sessionId)) return null;
  const doc = await GameSession.findById(sessionId).lean();
  if (!doc) return null;

  let quiz = null;
  if (hasQuizSnapshot(doc.quizSnapshot)) {
    quiz = { ...doc.quizSnapshot, _id: doc.quiz };
  } else if (doc.quiz) {
    // Nusxasi bo'lmagan eski sessiyalar — bazadagi viktorina
    quiz = await QuizGame.findById(doc.quiz).lean();
  }
  delete doc.quizSnapshot; // viktorina `quiz` da turadi, xotirada ikki nusxa saqlanmaydi
  doc.quizId = doc.quiz;
  doc.quiz = quiz;
  doc.players = Array.isArray(doc.players) ? doc.players : [];
  doc._isLiveDb = true;
  return doc;
}

/** Keshdagi o'yin (bo'lmasa bazadan bir marta o'qiladi) yoki null. Obyekt bevosita o'zgartiriladi. */
export async function getLiveSession(sessionId) {
  const key = String(sessionId || "");
  if (!key) return null;
  const cached = entries.get(key);
  if (cached) {
    cached.lastAccess = Date.now();
    return cached.doc;
  }
  if (!loading.has(key)) {
    loading.set(
      key,
      loadFromDb(key)
        .then((doc) => {
          if (doc && !entries.has(key)) {
            entries.set(key, {
              doc,
              dirty: false,
              flushing: false,
              flushPromise: null,
              timer: null,
              lastAccess: Date.now(),
            });
          }
          return entries.get(key)?.doc || null;
        })
        .finally(() => loading.delete(key)),
    );
  }
  return loading.get(key);
}

/** Keshdagi o'yin (bazaga murojaat qilmasdan) yoki null — eng so'nggi holatni o'qish uchun. */
export function peekLiveSession(sessionId) {
  return entries.get(String(sessionId || ""))?.doc || null;
}

export function hasLiveSession(sessionId) {
  return entries.has(String(sessionId || ""));
}

/**
 * O'zgarish qayd etiladi va fonda yoziladi. immediate: true — darhol yoziladi
 * va yozuv tugashi kutiladi (o'yin tugashi kabi muhim holatlar).
 */
export async function markLiveSessionDirty(doc, { immediate = false } = {}) {
  const entry = entries.get(String(doc?._id || ""));
  if (!entry || entry.doc !== doc) return;
  entry.dirty = true;
  entry.lastAccess = Date.now();
  if (immediate) {
    await flushEntry(entry);
  } else {
    scheduleFlush(entry);
  }
}

/** Bazada boshqa yo'l bilan yopilgan o'yinni keshdan olib tashlaydi (eski holat ustidan yozilmasin). */
export function discardLiveSession(sessionId) {
  const key = String(sessionId || "");
  const entry = entries.get(key);
  if (!entry) return;
  if (entry.timer) clearTimeout(entry.timer);
  entries.delete(key);
}

/** Server to'xtashidan oldin barcha kutilayotgan yozuvlarni bazaga yozadi. */
export async function flushAllLiveSessions() {
  await Promise.allSettled([...entries.values()].map((entry) => flushEntry(entry)));
}

const evictTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of entries) {
    if (entry.dirty || entry.flushing || entry.timer) continue;
    const ttl = entry.doc.status === "ended" ? ENDED_TTL_MS : IDLE_TTL_MS;
    if (now - entry.lastAccess > ttl) entries.delete(key);
  }
}, EVICT_INTERVAL_MS);
evictTimer.unref?.();
