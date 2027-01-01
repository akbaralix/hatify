import crypto from "node:crypto";
import mongoose from "mongoose";
import GameSession from "../db/Quiz/GameSession.js";
import QuizGame from "../db/Quiz/QuizGame.js";
import {
  flushAllLiveSessions,
  getLiveSession,
  hasLiveSession,
  markLiveSessionDirty,
} from "./liveSessionStore.js";
import { ensureDbConnected, isDbConnected } from "../db/db.js";
import { grantGameXp } from "../services/xpLedger.js";
import {
  ACTIVE_SESSION_STATUSES,
  ALLOWED_REACTIONS,
  HOUR_MS,
  MINUTE_MS,
} from "../config/constants.js";
import { extractSocketToken } from "../utils/tokenExtractor.js";
import { resolveUserIdFromToken } from "../middleware/authMiddleware.js";
import { normalizePlayerAvatar, randomHeroAvatar } from "../utils/playerAvatar.js";
import { clampQuestionPoints, clampTimeLimitSec } from "../utils/quizRules.js";
import { normalizeSocketPacket } from "../utils/socketPacket.js";

// 3 → 2 → 1 va Hatify logosi animatsiyasi (countdown.jsx) shu vaqtga moslangan
const COUNTDOWN_MS = 5000;
/** Countdown tugash vaqti saqlanmagan (eski) sessiyalar uchun taxminiy qoldiq. */
const COUNTDOWN_FALLBACK_MS = 1500;
const MIN_TIMER_DELAY_MS = 200;
/** Lobbida uzilgan o'yinchi shuncha vaqtdan keyin ro'yxatdan olinadi (qaytsa joyi tiklanadi). */
const LOBBY_DISCONNECT_GRACE_MS = 5000;
/** O'yin davomida uzilgan o'yinchi shuncha vaqtdan keyin "uzilgan" deb belgilanadi. */
const IN_GAME_DISCONNECT_GRACE_MS = 8000;
/** Birinchi savolni countdown tugashidan biroz oldinroq yuborish (tarmoq kechikishini qoplash). */
const FIRST_QUESTION_LEAD_MS = 250;
/**
 * Vaqt tugagach javoblar yana shuncha qabul qilinadi (tarmoq kechikishi), so'ng savol yopiladi.
 * O'yinchi ekranida vaqt qolgan paytda bosilgan javob sekin internetda ham hisoblanadi.
 */
const LATE_ANSWER_WINDOW_MS = 1000;
/** Eng tez javob bazaviy ballning (1 + 5) baravarini oladi, vaqt o'tgan sari kamayadi. */
const SPEED_BONUS_MULTIPLIER = 5;
const LEADERBOARD_PREVIEW_SIZE = 5;
/**
 * Bitta o'yindagi o'yinchilar chegarasi. Cheklovsiz holatda skript minglab soxta o'yinchi
 * qo'shib, har bir savol natijasini hamma o'yinchiga yuborishni (N×N trafik) portlatardi.
 */
const MAX_PLAYERS_PER_SESSION =
  Number(process.env.MAX_PLAYERS_PER_SESSION) > 0
    ? Number(process.env.MAX_PLAYERS_PER_SESSION)
    : 500;
/**
 * Savol natijasida to'liq reyting (allLeaderboard) faqat shuncha o'yinchigacha qo'shib yuboriladi
 * (eski mijozlar bilan moslik). Kattaroq o'yinda har bir o'yinchi faqat o'z o'rnini (me) oladi —
 * aks holda 500 kishilik o'yinda har savolda ~75 KB × 500 = 37 MB trafik ketardi.
 */
const FULL_LEADERBOARD_MAX_PLAYERS = 40;
/** Socket hodisalari limiti (token bucket): doimiy oqim va qisqa "portlash" sig'imi. */
const SOCKET_EVENTS_PER_SEC = 15;
const SOCKET_EVENT_BURST = 40;
const MAX_PLAYER_NAME_LENGTH = 30;
const REACTION_FLUSH_INTERVAL_MS = 120;

/**
 * Mijozga yuboriladigan mashina o'qiydigan xato kodlari. Frontend matnga emas, shu kodlarga
 * qarab qaror qiladi — xabar matni o'zgarsa ham mantiq buzilmaydi.
 */
const JOIN_ERROR = Object.freeze({
  SESSION_NOT_FOUND: "SESSION_NOT_FOUND",
  GAME_ENDED: "GAME_ENDED",
  ROOM_LOCKED: "ROOM_LOCKED",
  NAME_REQUIRED: "NAME_REQUIRED",
  ROOM_FULL: "ROOM_FULL",
  REMOVED_BY_HOST: "REMOVED_BY_HOST",
  SERVER_ERROR: "SERVER_ERROR",
});
const REMOVED_BY_HOST_MSG =
  "Boshlovchi sizni o'yindan chiqardi. Boshqa ism bilan qayta kirishingiz mumkin.";
const ANSWER_ERROR = Object.freeze({
  NOT_JOINED: "NOT_JOINED",
  SESSION_NOT_FOUND: "SESSION_NOT_FOUND",
  QUESTION_CLOSED: "QUESTION_CLOSED",
  INVALID_OPTION: "INVALID_OPTION",
  PLAYER_NOT_FOUND: "PLAYER_NOT_FOUND",
});
const MAX_REACTIONS_PER_BATCH = 12;
const MAX_REACTION_QUEUE_SIZE = 36;
const REACTION_RATE_WINDOW_MS = 3500;
const MAX_REACTIONS_PER_WINDOW = 4;

// --- XP tizimi ---
const MAX_XP_PER_GAME = 200;
const PARTICIPATION_XP = 10;
const RANK_BONUS_XP = { 1: 20, 2: 10 };
const SCORE_XP_RATIO = 0.03; // Ballning 3% i

// Har bir sessiya uchun timerlar va async qulf (race-condition oldini olish uchun)
let activeIo = null;
const sessionTimers = new Map();
const sessionLocks = new Map();
const sessionReactionsDisabled = new Set();
const reactionQueues = new Map();
/**
 * Lobbida uzilib ro'yxatdan olingan o'yinchilar: sessionId -> Map(playerId -> player).
 * O'yinchi o'z playerToken'i bilan qaytsa (o'yin boshlangan bo'lsa ham) joyi tiklanadi.
 */
const departedLobbyPlayers = new Map();
/**
 * Boshlovchi lobbidan chiqargan o'yinchilar: sessionId -> Set(playerToken va oldingi o'yindan
 * o'tgan bo'lsa carriedFrom). Chiqarilgan paytda telefoni uxlab yotgan yoki aloqasi uzilgan
 * bo'lsa ham, qayta ulanganda o'zi kirib qolmaydi.
 * Ismini qaytadan yozib, yangi o'yinchi bo'lib kirishi mumkin (xona qulflanmagan bo'lsa).
 */
const removedPlayers = new Map();

/** Bo'sh kalit (yangi o'yinchi token yubormaydi) hech qachon "chiqarilgan" hisoblanmaydi. */
function wasRemovedByHost(sessionId, key) {
  return Boolean(key) && Boolean(removedPlayers.get(String(sessionId))?.has(key));
}

function rememberDepartedPlayer(sessionId, player) {
  const key = String(sessionId);
  const plain =
    typeof player?.toObject === "function" ? player.toObject() : { ...player };
  if (!plain?._id || !plain.playerToken) return;
  let byPlayer = departedLobbyPlayers.get(key);
  if (!byPlayer) {
    byPlayer = new Map();
    departedLobbyPlayers.set(key, byPlayer);
  }
  byPlayer.set(String(plain._id), plain);
}

function takeDepartedPlayer(sessionId, playerId, playerToken) {
  const key = String(sessionId);
  const byPlayer = departedLobbyPlayers.get(key);
  const saved = byPlayer?.get(String(playerId));
  if (!saved || saved.playerToken !== playerToken) return null;
  byPlayer.delete(String(playerId));
  if (byPlayer.size === 0) departedLobbyPlayers.delete(key);
  return saved;
}

/** Lobbida uzilib ro'yxatdan olingan, shu akkauntga tegishli o'yinchini qaytaradi. */
function takeDepartedPlayerByUser(sessionId, userId) {
  if (!userId) return null;
  const key = String(sessionId);
  const byPlayer = departedLobbyPlayers.get(key);
  if (!byPlayer) return null;
  for (const [pid, saved] of byPlayer) {
    if (saved.userId && String(saved.userId) === String(userId)) {
      byPlayer.delete(pid);
      if (byPlayer.size === 0) departedLobbyPlayers.delete(key);
      return saved;
    }
  }
  return null;
}

/**
 * Akkaunt shu o'yinda allaqachon o'yinchi bo'lsa (ro'yxatda yoki lobbidan vaqtincha olingan) —
 * true. PIN tekshiruvida "ism so'ramay, joyiga qaytarish" uchun ishlatiladi.
 */
export function isUserInSession(session, sessionId, userId) {
  if (!userId) return false;
  const uid = String(userId);
  if ((session?.players || []).some((p) => p.userId && String(p.userId) === uid)) {
    return true;
  }
  const byPlayer = departedLobbyPlayers.get(String(sessionId));
  if (!byPlayer) return false;
  for (const saved of byPlayer.values()) {
    if (saved.userId && String(saved.userId) === uid) return true;
  }
  return false;
}

function clearReactionQueue(sessionId) {
  const key = String(sessionId || "");
  if (!key) return;
  const entry = reactionQueues.get(key);
  if (!entry) return;
  if (entry.timer) {
    clearTimeout(entry.timer);
  }
  reactionQueues.delete(key);
}

function flushReactionQueue(io, sessionId) {
  const key = String(sessionId || "");
  const entry = reactionQueues.get(key);
  if (!entry) return;
  entry.timer = null;

  if (!io || sessionReactionsDisabled.has(key) || entry.items.length === 0) {
    reactionQueues.delete(key);
    return;
  }

  // Agar bir vaqtning o'zida ko'p reaksiya yig'ilgan bo'lsa, oxirgi kelganlaridan olib bitta paketda yuboramiz
  const sliceCount = Math.min(entry.items.length, MAX_REACTIONS_PER_BATCH);
  const batch = entry.items.splice(entry.items.length - sliceCount, sliceCount);
  entry.items.length = 0;
  reactionQueues.delete(key);

  io.to(sessionRoom(key)).emit("receive_reactions_batch", {
    sessionId: key,
    reactions: batch,
  });
}

function syncReactionGate(sessionId, reactionsEnabled) {
  const key = String(sessionId || "");
  if (!key) return;
  if (reactionsEnabled === false) {
    sessionReactionsDisabled.add(key);
    clearReactionQueue(key);
  } else {
    sessionReactionsDisabled.delete(key);
  }
}

function getTimerBucket(sessionId) {
  const key = String(sessionId);
  if (!sessionTimers.has(key)) {
    sessionTimers.set(key, {
      startTimer: null,
      questionTimer: null,
      disconnectTimers: new Map(),
    });
  }
  return sessionTimers.get(key);
}

export function clearSessionTimers(sessionId) {
  const key = String(sessionId || "");
  if (!key) return;
  clearReactionQueue(key);
  departedLobbyPlayers.delete(key);
  removedPlayers.delete(key);
  const bucket = sessionTimers.get(key);
  if (!bucket) return;
  if (bucket.startTimer) clearTimeout(bucket.startTimer);
  if (bucket.questionTimer) clearTimeout(bucket.questionTimer);
  for (const t of bucket.disconnectTimers.values()) {
    clearTimeout(t);
  }
  bucket.disconnectTimers.clear();
  sessionTimers.delete(key);
}

function clearRoundTimers(sessionId) {
  const bucket = sessionTimers.get(String(sessionId));
  if (!bucket) return;
  if (bucket.startTimer) {
    clearTimeout(bucket.startTimer);
    bucket.startTimer = null;
  }
  if (bucket.questionTimer) {
    clearTimeout(bucket.questionTimer);
    bucket.questionTimer = null;
  }
}

function withSessionLock(sessionId, fn) {
  const key = String(sessionId || "");
  if (!key) return Promise.resolve().then(fn);
  const prev = sessionLocks.get(key) || Promise.resolve();
  const next = prev.then(
    () => fn(),
    () => fn(),
  );
  sessionLocks.set(key, next);
  next.finally(() => {
    if (sessionLocks.get(key) === next) {
      sessionLocks.delete(key);
    }
  });
  return next;
}

/** Bo'sh qolgan timer "bucket"ini o'chiradi (xotira sizib chiqishining oldini olish). */
function pruneTimerBucket(sessionId) {
  const key = String(sessionId || "");
  const bucket = sessionTimers.get(key);
  if (
    bucket &&
    !bucket.startTimer &&
    !bucket.questionTimer &&
    bucket.disconnectTimers.size === 0
  ) {
    sessionTimers.delete(key);
  }
}

/** Savol tugash vaqtini (ms) hisoblaydi — barcha joyda bir xil formula. */
function getQuestionEndsAtMs(session, question, now = Date.now()) {
  if (session?.questionEndsAt) {
    return new Date(session.questionEndsAt).getTime();
  }
  const startedAtMs = session?.questionStartedAt
    ? new Date(session.questionStartedAt).getTime()
    : now;
  return startedAtMs + clampTimeLimitSec(question?.timeLimit) * 1000;
}

function sessionRoom(sessionId) {
  return `session:${sessionId}`;
}

/**
 * Faqat boshlovchi socketlari. player:new, player:left, player:connection va
 * answer:progress ni faqat host ekrani ishlatadi — ularni butun xonaga yuborish har bir
 * javobda o'yinchilar sonicha ortiqcha xabar degani edi.
 */
function hostRoom(sessionId) {
  return `session:${sessionId}:host`;
}

function findPlayer(players, playerId) {
  return (players || []).find((p) => p._id?.toString() === String(playerId));
}

function findAnswer(player, questionIndex) {
  const answers = player?.answers;
  if (!answers?.length) return undefined;
  // Odatda joriy savol javobi oxirida turadi — har javobda butun ro'yxat aylanib chiqilmaydi
  const last = answers[answers.length - 1];
  if (last?.questionIndex === questionIndex) return last;
  return answers.find((a) => a.questionIndex === questionIndex);
}

function hasAnsweredQuestion(player, questionIndex) {
  return Boolean(findAnswer(player, questionIndex));
}

/** Joriy savol bo'yicha javob berganlar statistikasi. */
function getAnswerProgress(players = [], questionIndex) {
  const answered = players.filter((p) => hasAnsweredQuestion(p, questionIndex));
  const connected = players.filter((p) => p.connected !== false);
  return {
    answeredCount: answered.length,
    connectedCount: connected.length,
    allConnectedAnswered:
      connected.length > 0 &&
      connected.every((p) => hasAnsweredQuestion(p, questionIndex)),
  };
}

/**
 * Socket haqiqatan ham shu sessiyaga o'yinchi sifatida qo'shilganini tekshiradi.
 * playerId mijozdan emas, faqat server tomonidan socketga biriktirilganidan olinadi —
 * bu boshqa o'yinchi nomidan javob yuborish (impersonation) ni oldini oladi.
 */
function getJoinedPlayer(socket, requestedSessionId) {
  if (socket.role !== "player" || !socket.sessionId || !socket.playerId) {
    return null;
  }
  if (requestedSessionId && String(requestedSessionId) !== socket.sessionId) {
    return null;
  }
  return { sId: socket.sessionId, pId: socket.playerId };
}

/**
 * Socket endi shu o'yinchi nomidan ish qila olmaydi va xona xabarlarini olmaydi.
 * Sababini aytish uchun socketni qaytaradi (ulanmagan yoki boshqa o'yinchiniki bo'lsa — null).
 */
function detachPlayerSocket(io, socketId, sessionId, playerId) {
  const target = socketId ? io.sockets.sockets.get(socketId) : null;
  const joined = target && getJoinedPlayer(target, sessionId);
  if (!joined || joined.pId !== String(playerId)) return null;
  target.leave(sessionRoom(sessionId));
  target.role = null;
  target.playerId = null;
  target.sessionId = null;
  return target;
}

function generatePlayerToken() {
  return `pt_${crypto.randomBytes(18).toString("base64url")}`;
}

/**
 * Server qayta ishga tushgandan so'ng xotiradagi taymerlar yo'qoladi va o'yin
 * "qotib" qoladi. Host qayta ulanganda yetishmayotgan taymerlarni tiklaydi.
 */
function ensureRoundTimers(io, session, sessionId) {
  const bucket = getTimerBucket(sessionId);
  const now = Date.now();

  if (session.status === "active" && !bucket.startTimer) {
    const startsAt = session.countdownEndsAt
      ? new Date(session.countdownEndsAt).getTime()
      : now;
    bucket.startTimer = setTimeout(
      () => {
        bucket.startTimer = null;
        withSessionLock(sessionId, () =>
          sendNextQuestionLocked(io, sessionId, 0),
        ).catch((err) => console.error("recovered startTimer error:", err));
      },
      Math.max(MIN_TIMER_DELAY_MS, startsAt - now),
    );
  } else if (
    session.status === "question" &&
    session.currentQuestion >= 0 &&
    !bucket.questionTimer
  ) {
    const qIdx = session.currentQuestion;
    const endsAtMs = getQuestionEndsAtMs(
      session,
      session.quiz.questions[qIdx],
      now,
    );
    bucket.questionTimer = setTimeout(
      () => {
        bucket.questionTimer = null;
        withSessionLock(sessionId, () =>
          showAnswerLocked(io, sessionId, qIdx),
        ).catch((err) => console.error("recovered questionTimer error:", err));
      },
      Math.max(0, endsAtMs - now) + LATE_ANSWER_WINDOW_MS,
    );
  } else {
    pruneTimerBucket(sessionId);
  }
}

/** Sessiya egasi (boshlovchi). */
function getCreatorId(session) {
  const sessionHost = session?.host?._id || session?.host;
  return sessionHost ? sessionHost.toString() : null;
}

function isUserSessionCreator(session, userId) {
  if (!session || !userId) return false;
  const creatorId = getCreatorId(session);
  return Boolean(creatorId) && creatorId === String(userId);
}

function isAuthorizedHost(session, socket) {
  return isUserSessionCreator(session, socket?.userId);
}

/**
 * O'yin keshdan olinadi (liveSessionStore.js): har hodisada bazani o'qib-yozish o'rniga
 * xotiradagi obyekt o'zgartiriladi, bazaga esa fonda yoziladi. Shuning uchun boshlangan o'yin
 * baza uzilganda ham davom etadi; keshda yo'q o'yin uchun esa qayta ulanish qisqa kutiladi
 * (ulanmasa so'rov xato beradi — "topilmadi" demaydi).
 * Viktorina `quiz` maydonida (o'yin boshlangandagi nusxa) turadi.
 */
async function loadSession(sessionId) {
  if (!sessionId) return null;
  if (!hasLiveSession(sessionId)) await ensureDbConnected();
  return getLiveSession(sessionId);
}

/**
 * Har bir yozuvga rankChange qo'shadi: shu savoldan oldingi o'rin minus hozirgi o'rin
 * (+ — ko'tarildi, − — tushdi, 0 — joyida). Oldingi ball = joriy ball − shu savolda
 * olingan ball. Birinchi savolda hamma 0 dan boshlagani uchun o'zgarish ko'rsatilmaydi.
 */
function attachRankChanges(leaderboard, players, questionIndex) {
  if (!(questionIndex > 0)) {
    return leaderboard.map((entry) => ({ ...entry, rankChange: 0 }));
  }
  const earned = (p) =>
    (p.answers || []).find((a) => a.questionIndex === questionIndex)
      ?.pointsEarned || 0;
  const previousOrder = [...(players || [])].sort(
    (a, b) => (b.score || 0) - earned(b) - ((a.score || 0) - earned(a)),
  );
  const previousRank = new Map(
    previousOrder.map((p, i) => [p._id?.toString(), i + 1]),
  );
  return leaderboard.map((entry) => ({
    ...entry,
    rankChange: (previousRank.get(entry.id) ?? entry.rank) - entry.rank,
  }));
}

/**
 * Bir xil ball to'plaganlar bir xil o'rinni oladi (1, 1, 3 ...).
 * players ball bo'yicha kamayish tartibida saralangan bo'lishi kerak.
 */
function competitionRanks(sortedPlayers) {
  const ranks = [];
  sortedPlayers.forEach((p, i) => {
    const prev = sortedPlayers[i - 1];
    ranks.push(
      i > 0 && (prev.score || 0) === (p.score || 0) ? ranks[i - 1] : i + 1,
    );
  });
  return ranks;
}

function buildLeaderboard(players) {
  const sorted = [...(players || [])].sort(
    (a, b) => (b.score || 0) - (a.score || 0),
  );
  const ranks = competitionRanks(sorted);
  return sorted
    .map((p, i) => {
      let streak = typeof p.streak === "number" ? p.streak : 0;
      if (typeof p.streak !== "number" && Array.isArray(p.answers)) {
        streak = 0;
        const sortedAnswers = [...p.answers].sort(
          (a, b) => b.questionIndex - a.questionIndex,
        );
        for (const ans of sortedAnswers) {
          if (ans.isCorrect) streak++;
          else break;
        }
      }

      const entry = {
        rank: ranks[i],
        id: p._id?.toString(),
        name: p.name,
        score: p.score || 0,
        streak,
        profilePic: p.profilePic || "",
        connected: p.connected !== false,
      };
      return entry;
    });
}

function resolveQuestionType(question) {
  if (question?.type === "true_false") return "true_false";
  if (question?.type === "quiz") return "quiz";
  if (Array.isArray(question?.options) && question.options.length === 2) {
    return "true_false";
  }
  return "quiz";
}

function buildQuestionsReview(quiz) {
  return (quiz?.questions || []).map((q, qIdx) => ({
    questionIndex: qIdx,
    type: resolveQuestionType(q),
    text: q.text,
    image: q.image,
    options: q.options || [],
    correctIndex: q.correctIndex,
    explanation: q.explanation || "",
    points: q.points || 100,
  }));
}

function computeOptionCounts(players, questionIndex, optionsLength) {
  const counts = Array.from({ length: optionsLength }, () => 0);
  for (const p of players || []) {
    const ans = findAnswer(p, questionIndex);
    if (
      ans &&
      Number.isInteger(ans.chosenIndex) &&
      ans.chosenIndex >= 0 &&
      ans.chosenIndex < optionsLength
    ) {
      counts[ans.chosenIndex] += 1;
    }
  }
  return counts;
}

/** "active" (countdown) holatidagi sessiya uchun boshlanish vaqti. */
function getCountdownState(session, now) {
  const startsAt = session.countdownEndsAt
    ? new Date(session.countdownEndsAt).getTime()
    : now + COUNTDOWN_FALLBACK_MS;
  return {
    startsAt,
    countdownMs: Math.max(0, startsAt - now),
    totalQuestions: session.quiz.questions.length,
  };
}

/** Hozir davom etayotgan savol holati (qayta ulanganda mijozni sinxronlash uchun). */
function getLiveQuestionState(session, now) {
  const qIdx = session.currentQuestion;
  const currentQ = session.quiz.questions[qIdx];
  const startedAtMs = session.questionStartedAt
    ? new Date(session.questionStartedAt).getTime()
    : now;
  const endsAtMs = getQuestionEndsAtMs(session, currentQ, now);
  return {
    currentQuestion: {
      questionIndex: qIdx,
      totalQuestions: session.quiz.questions.length,
      type: resolveQuestionType(currentQ),
      text: currentQ.text,
      image: currentQ.image,
      options: currentQ.options,
      timeLimit: clampTimeLimitSec(currentQ?.timeLimit),
      points: currentQ.points || 100,
      questionStartedAt: startedAtMs,
      questionEndsAt: endsAtMs,
      serverTime: now,
    },
    questionStartedAt: startedAtMs,
    questionEndsAt: endsAtMs,
    timeLeft: Math.max(0, Math.ceil((endsAtMs - now) / 1000)),
  };
}

/** Javobi ochilgan savol holati va natijalar jadvali. */
function getRevealedQuestionState(session) {
  const currentQ = session.quiz.questions[session.currentQuestion];
  const allLeaderboard = attachRankChanges(
    buildLeaderboard(session.players),
    session.players,
    session.currentQuestion,
  );
  return {
    currentQ,
    allLeaderboard,
    currentQuestion: {
      questionIndex: session.currentQuestion,
      totalQuestions: session.quiz.questions.length,
      type: resolveQuestionType(currentQ),
      text: currentQ.text,
      image: currentQ.image,
      options: currentQ.options,
      timeLimit: clampTimeLimitSec(currentQ?.timeLimit),
      points: currentQ.points || 100,
    },
  };
}

/**
 * Savol vaqti allaqachon tugagan bo'lsa (masalan, server qayta ishga tushgan),
 * darhol javob bosqichiga o'tkazadi va yangilangan sessiyani qaytaradi.
 */
async function revealIfQuestionExpired(io, session, sessionId) {
  if (session.status !== "question" || session.currentQuestion < 0) {
    return session;
  }
  const currentQ = session.quiz.questions[session.currentQuestion];
  if (
    Date.now() <
    getQuestionEndsAtMs(session, currentQ) + LATE_ANSWER_WINDOW_MS
  ) {
    return session;
  }
  clearRoundTimers(sessionId);
  await showAnswerLocked(io, sessionId, session.currentQuestion);
  return loadSession(sessionId);
}

function isQuestionInProgress(session) {
  return session.status === "question" && session.currentQuestion >= 0;
}

function isAnswerRevealed(session) {
  return session.status === "answer" && session.currentQuestion >= 0;
}

export function initSocketIO(io) {
  activeIo = io;
  io.use(async (socket, next) => {
    const token = extractSocketToken(socket);
    if (token) {
      // HTTP bilan bir xil usulda: tokendagi userId topilmasa telegramId bo'yicha
      socket.userId = await resolveUserIdFromToken(token);
    }
    next();
  });

  io.on("connection", (socket) => {
    // Har bir socket uchun hodisalar limiti: bitta mijoz (skript) sekundiga yuzlab hodisa
    // yuborib, butun xonaga tarqaladigan xabarlar bilan serverni band qila olmasin.
    // Oddiy o'yinchi/host bu chegaraga hech qachon yetmaydi; ortiqchasi jimgina tashlanadi.
    let eventTokens = SOCKET_EVENT_BURST;
    let lastRefill = Date.now();
    socket.use((packet, next) => {
      const now = Date.now();
      eventTokens = Math.min(
        SOCKET_EVENT_BURST,
        eventTokens + ((now - lastRefill) / 1000) * SOCKET_EVENTS_PER_SEC,
      );
      lastRefill = now;
      if (eventTokens < 1) return;
      eventTokens -= 1;
      normalizeSocketPacket(packet);
      next();
    });

    // ===================== HOST ULANISHI =====================
    socket.on("host:join", async ({ sessionId, token } = {}) => {
      // Socket ochilgandan keyin akkaunt almashgan bo'lishi mumkin (masalan, Telegram
      // Mini App avtomatik kirishi) — mijoz yuborgan joriy token bilan foydalanuvchini yangilaymiz.
      if (typeof token === "string" && token.trim()) {
        const freshUserId = await resolveUserIdFromToken(token);
        if (freshUserId) socket.userId = freshUserId;
      }
      if (!sessionId) {
        socket.emit("host:error", {
          msg: "Sessiya identifikatori topilmadi",
          fatal: true,
        });
        return socket.emit("error", { msg: "Sessiya topilmadi" });
      }

      try {
        await withSessionLock(sessionId, async () => {
          let session = await loadSession(sessionId);
          if (!session || !session.quiz) {
            socket.emit("host:error", {
              msg: "O'yin sessiyasi topilmadi yoki o'chirilgan",
              fatal: true,
            });
            return socket.emit("error", { msg: "Sessiya topilmadi" });
          }

          if (!isAuthorizedHost(session, socket)) {
            socket.emit("host:error", {
              msg: "Siz ushbu o'yinning boshlovchisi emassiz!",
              fatal: true,
            });
            return socket.emit("error", {
              msg: "Siz ushbu o'yinning boshlovchisi emassiz!",
            });
          }

          socket.sessionId = String(sessionId);
          socket.role = "host";
          socket.playerName = "Boshlovchi";
          socket.join(sessionRoom(sessionId));
          socket.join(hostRoom(sessionId));

          session = await revealIfQuestionExpired(io, session, sessionId);
          ensureRoundTimers(io, session, sessionId);

          const now = Date.now();
          const creatorId = getCreatorId(session);
          const reactionsEnabled = session.reactionsEnabled !== false;
          syncReactionGate(sessionId, reactionsEnabled);

          const baseData = {
            sessionId: String(sessionId),
            quizId: String(session.quiz._id),
            pin: session.pin,
            quizTitle: session.quiz.title,
            questionsCount: session.quiz.questions.length,
            status: session.status,
            creatorId,
            hostId: creatorId,
            isCreator: true,
            reactionsEnabled,
            isLocked: Boolean(session.isLocked),
            hideTextOnPlayers: Boolean(session.hideTextOnPlayers),
            backgroundTheme: session.backgroundTheme || "default",
            serverTime: now,
            players: (session.players || []).map((p) => ({
              id: p._id?.toString(),
              name: p.name,
              profilePic: p.profilePic || "",
              score: p.score || 0,
              connected: p.connected !== false,
            })),
          };

          if (session.status === "active") {
            Object.assign(baseData, getCountdownState(session, now));
          } else if (isQuestionInProgress(session)) {
            const live = getLiveQuestionState(session, now);
            const { answeredCount } = getAnswerProgress(
              session.players,
              session.currentQuestion,
            );
            baseData.currentQuestion = live.currentQuestion;
            baseData.questionStartedAt = live.questionStartedAt;
            baseData.questionEndsAt = live.questionEndsAt;
            baseData.timeLeft = live.timeLeft;
            baseData.answeredCount = answeredCount;
          } else if (isAnswerRevealed(session)) {
            const { currentQ, allLeaderboard, currentQuestion } =
              getRevealedQuestionState(session);
            baseData.currentQuestion = currentQuestion;
            baseData.correctIndex = currentQ.correctIndex;
            baseData.explanation = currentQ.explanation || "";
            // Host ekrani barcha o'yinchilarni ko'rsatadi
            baseData.leaderboard = allLeaderboard;
            baseData.optionCounts = computeOptionCounts(
              session.players,
              session.currentQuestion,
              currentQ.options.length,
            );
          } else if (session.status === "ended") {
            baseData.leaderboard = buildLeaderboard(session.players);
          }

          socket.emit("host:joined", baseData);
        });
      } catch (err) {
        console.error("host:join error:", err);
        socket.emit("host:error", { msg: "Server xatosi", fatal: true });
        socket.emit("error", { msg: "Server xatosi" });
      }
    });

    // ===================== O'YINCHI ULANISHI =====================
    socket.on(
      "player:join",
      async ({
        sessionId,
        playerId,
        playerToken,
        name,
        profilePic,
        carryFrom,
      } = {}) => {
        if (!sessionId) {
          return socket.emit("player:join:error", {
            code: JOIN_ERROR.SESSION_NOT_FOUND,
            msg: "O'yin topilmadi yoki tugagan",
          });
        }

        const effectiveUserId = socket.userId ? String(socket.userId) : null;
        const cleanName =
          typeof name === "string"
            ? name.trim().slice(0, MAX_PLAYER_NAME_LENGTH)
            : "";
        // Faqat Hatify qahramoni qabul qilinadi (bo'sh yoki begona rasm — null)
        const sanitizedAvatarInput = normalizePlayerAvatar(profilePic);

        try {
          await withSessionLock(sessionId, async () => {
            let session = await loadSession(sessionId);

            if (!session || !session.quiz) {
              return socket.emit("player:join:error", {
                code: JOIN_ERROR.SESSION_NOT_FOUND,
                msg: "O'yin topilmadi yoki tugagan",
              });
            }

            const refuseRemoved = () =>
              socket.emit("player:join:error", {
                code: JOIN_ERROR.REMOVED_BY_HOST,
                msg: REMOVED_BY_HOST_MSG,
              });
            if (wasRemovedByHost(sessionId, playerToken)) return refuseRemoved();

            // Mavjud o'yinchini aniqlash:
            // 1) shu sessiyaga tegishli playerId + maxfiy playerToken juftligi;
            // 2) tizimga kirgan akkaunt — boshqa qurilma/tabdan kirsa ham o'sha o'yinchiga
            //    (ball va javoblari bilan) qaytadi, yangi o'yinchi yaratilmaydi.
            // Mehmonlar (akkauntsiz) faqat token orqali taniladi: bir xil ism — alohida o'yinchi.
            let player = null;
            let isNewPlayer = false;
            if (playerId && playerToken) {
              const candidate = findPlayer(session.players, playerId);
              if (
                candidate &&
                candidate.playerToken &&
                candidate.playerToken === playerToken
              ) {
                player = candidate;
              } else if (session.status !== "ended") {
                // Lobbida uzoq uzilib ro'yxatdan olingan o'yinchi qaytdi — joyini tiklaymiz
                const departed = takeDepartedPlayer(
                  sessionId,
                  playerId,
                  playerToken,
                );
                if (departed) {
                  session.players.push({
                    ...departed,
                    socketId: socket.id,
                    connected: true,
                  });
                  player = session.players[session.players.length - 1];
                }
              }
            }

            // Shu socket bu o'yinga allaqachon o'yinchi bo'lib qo'shilgan bo'lsa (masalan, qo'shilish
            // javobi kelmasidan ilovaga qaytilib ikkinchi so'rov ketgan) — o'sha o'yinchi qaytariladi.
            // Aks holda token'siz so'rov yangi "arvoh" o'yinchi yaratar, u hech qachon javob bermagani
            // uchun har bir savol vaqt tugashini kutib qolardi.
            if (
              !player &&
              socket.role === "player" &&
              socket.sessionId === String(sessionId) &&
              socket.playerId
            ) {
              player = findPlayer(session.players, socket.playerId) || null;
            }

            // Shu akkaunt bu o'yinda allaqachon bor — boshqa qurilmadan kelgan bo'lsa ham o'sha o'yinchi
            if (!player && effectiveUserId) {
              player =
                (session.players || []).find(
                  (p) => p.userId && String(p.userId) === effectiveUserId,
                ) || null;
              if (!player && session.status !== "ended") {
                const departed = takeDepartedPlayerByUser(sessionId, effectiveUserId);
                if (departed) {
                  session.players.push({
                    ...departed,
                    socketId: socket.id,
                    connected: true,
                  });
                  player = session.players[session.players.length - 1];
                }
              }
            }

            // Oldingi o'yindan "keyingi o'yin" orqali o'tayotgan o'yinchi (eski token bilan isbotlanadi)
            const carried = player
              ? null
              : await findCarriedPlayer(carryFrom, sessionId);
            // Aks holda qulflangan xonaga ham eski ismi bilan qaytib kirardi
            if (wasRemovedByHost(sessionId, carried?.key)) return refuseRemoved();
            if (carried && !player) {
              // Ikki marta bosilgan yoki ikkinchi tab — bitta o'yinchi bo'lib qoladi
              const existing = (session.players || []).find(
                (p) => p.carriedFrom && p.carriedFrom === carried.key,
              );
              if (existing) player = existing;
            }

            if (!player) {
              // Yangi o'yinchi: o'yin boshlangan bo'lsa ham qo'shilishi mumkin
              // (xonani qulflab, kechikib qo'shilishni host to'xtata oladi)
              if (session.status === "ended") {
                return socket.emit("player:join:error", {
                  code: JOIN_ERROR.GAME_ENDED,
                  msg: "Bu o'yin allaqachon yakunlangan!",
                });
              }
              // Oldingi o'yindagilar qulflangan xonaga ham o'tadi — ularni host o'zi olib kelgan
              if (session.isLocked && !carried) {
                return socket.emit("player:join:error", {
                  code: JOIN_ERROR.ROOM_LOCKED,
                  msg: "Xona boshlovchi tomonidan qulflangan!",
                });
              }
              if ((session.players?.length || 0) >= MAX_PLAYERS_PER_SESSION) {
                return socket.emit("player:join:error", {
                  code: JOIN_ERROR.ROOM_FULL,
                  msg: `O'yin to'lgan (ko'pi bilan ${MAX_PLAYERS_PER_SESSION} ta o'yinchi).`,
                });
              }
              const playerName = carried ? carried.player.name : cleanName;
              if (!playerName) {
                return socket.emit("player:join:error", {
                  code: JOIN_ERROR.NAME_REQUIRED,
                  msg: "Iltimos, ismingizni kiriting!",
                });
              }

              session.players.push({
                _id: new mongoose.Types.ObjectId(),
                joinedAt: new Date(),
                socketId: socket.id,
                userId: effectiveUserId || carried?.player.userId || null,
                playerToken: generatePlayerToken(),
                carriedFrom: carried ? carried.key : "",
                name: playerName,
                profilePic:
                  sanitizedAvatarInput ??
                  normalizePlayerAvatar(carried?.player.profilePic) ??
                  randomHeroAvatar(),
                score: 0,
                streak: 0,
                connected: true,
                lastSeenAt: new Date(),
                answers: [],
              });
              await markLiveSessionDirty(session);
              player = session.players[session.players.length - 1];
              isNewPlayer = true;
            }

            // Kutilayotgan disconnect taymerini bekor qilish
            const pidStr = player._id.toString();
            const bucket = sessionTimers.get(String(sessionId));
            if (bucket?.disconnectTimers.has(pidStr)) {
              clearTimeout(bucket.disconnectTimers.get(pidStr));
              bucket.disconnectTimers.delete(pidStr);
            }

            // O'yinchi boshqa qurilma/tabga ko'chdi — eskisi endi bu o'yinchi nomidan javob bermaydi
            if (player.socketId !== socket.id) {
              detachPlayerSocket(io, player.socketId, sessionId, pidStr)?.emit(
                "player:moved",
                { msg: "Siz bu o'yinga boshqa qurilmadan kirdingiz." },
              );
            }

            player.socketId = socket.id;
            player.connected = true;
            player.lastSeenAt = new Date();
            if (sanitizedAvatarInput !== null) {
              player.profilePic = sanitizedAvatarInput;
            } else if (!normalizePlayerAvatar(player.profilePic)) {
              // Avval avatarsiz yoki begona rasm bilan qo'shilgan o'yinchi — qahramon beriladi
              player.profilePic = randomHeroAvatar();
            }
            if (!isNewPlayer) {
              await markLiveSessionDirty(session);
            }

            // Socket boshqa o'yindan o'tayotgan bo'lsa, eski o'yin xabarlari unga kelmasin
            if (socket.sessionId && socket.sessionId !== String(sessionId)) {
              socket.leave(sessionRoom(socket.sessionId));
            }
            socket.playerId = pidStr;
            socket.sessionId = String(sessionId);
            socket.playerName = player.name;
            socket.role = "player";
            socket.join(sessionRoom(sessionId));

            io.to(hostRoom(sessionId)).emit("player:new", {
              id: pidStr,
              name: player.name,
              profilePic: player.profilePic || "",
              score: player.score || 0,
              connected: true,
              totalPlayers: session.players.length,
              // Host faqat haqiqatan yangi o'yinchi uchun "qo'shildi" ovozini chaladi
              isNew: isNewPlayer,
            });

            const sessionBeforeReveal = session;
            session = await revealIfQuestionExpired(io, session, sessionId);
            if (session !== sessionBeforeReveal) {
              player = findPlayer(session.players, pidStr);
            }

            ensureRoundTimers(io, session, sessionId);

            const now = Date.now();
            const myAnswer =
              session.currentQuestion >= 0
                ? findAnswer(player, session.currentQuestion)
                : null;

            const reactionsEnabled = session.reactionsEnabled !== false;
            syncReactionGate(sessionId, reactionsEnabled);

            const responseData = {
              playerId: pidStr,
              playerToken: player.playerToken || "",
              name: player.name,
              score: player.score || 0,
              profilePic: player.profilePic || "",
              status: session.status,
              quizTitle: session.quiz?.title,
              reactionsEnabled,
              isLocked: Boolean(session.isLocked),
              hideTextOnPlayers: Boolean(session.hideTextOnPlayers),
              myAnswerHistory: player.answers || [],
              serverTime: now,
            };

            if (session.status === "active") {
              Object.assign(responseData, getCountdownState(session, now));
            } else if (isQuestionInProgress(session)) {
              const live = getLiveQuestionState(session, now);
              responseData.currentQuestion = live.currentQuestion;
              responseData.timeLeft = live.timeLeft;
              responseData.questionStartedAt = live.questionStartedAt;
              responseData.questionEndsAt = live.questionEndsAt;
              responseData.hasAnswered = !!myAnswer;
              responseData.chosenIndex = myAnswer ? myAnswer.chosenIndex : null;
              // Savol ochiq: shu savol natijasi hech qaysi maydondan bilinmasin (sendAnswerResults)
              responseData.myAnswer = null;
              if (myAnswer) {
                responseData.score -= myAnswer.pointsEarned || 0;
                responseData.myAnswerHistory = player.answers.filter(
                  (a) => a.questionIndex !== session.currentQuestion,
                );
              }
            } else if (isAnswerRevealed(session)) {
              const { currentQ, allLeaderboard, currentQuestion } =
                getRevealedQuestionState(session);
              const myRank =
                allLeaderboard.findIndex((p) => p.id === pidStr) + 1;

              responseData.currentQuestion = currentQuestion;
              responseData.correctIndex = currentQ.correctIndex;
              responseData.myAnswer = myAnswer
                ? {
                    isCorrect: myAnswer.isCorrect,
                    pointsEarned: myAnswer.pointsEarned,
                    score: player.score || 0,
                  }
                : { isCorrect: false, pointsEarned: 0, noAnswer: true };
              responseData.leaderboard = allLeaderboard.slice(
                0,
                LEADERBOARD_PREVIEW_SIZE,
              );
              responseData.me = allLeaderboard[myRank - 1] || null;
              responseData.myRank = myRank;
              responseData.totalPlayers = session.players.length;
            } else if (session.status === "ended") {
              const finalLeaderboard = buildLeaderboard(session.players);
              const myRank =
                finalLeaderboard.findIndex((p) => p.id === pidStr) + 1;

              responseData.status = "ended";
              responseData.leaderboard = finalLeaderboard;
              responseData.myRank = myRank;
              responseData.questionsReview = buildQuestionsReview(session.quiz);
              responseData.nextSession = getLinkedNextSession(session);
            }

            socket.emit("player:joined", responseData);
          });
        } catch (err) {
          console.error("player:join error:", err);
          socket.emit("player:join:error", {
            code: JOIN_ERROR.SERVER_ERROR,
            msg: "Server xatosi",
          });
        }
      },
    );

    // ===================== AVATARNI YANGILASH =====================
    socket.on(
      "player:update-avatar",
      async ({ sessionId, profilePic } = {}) => {
        const joined = getJoinedPlayer(socket, sessionId);
        if (!joined || typeof profilePic !== "string") return;
        const { sId, pId } = joined;

        try {
          await withSessionLock(sId, async () => {
            const session = await loadSession(sId);
            if (!session || session.status === "ended") return;

            const player = findPlayer(session.players, pId);
            if (!player) return;

            const safePic = normalizePlayerAvatar(profilePic);
            if (safePic === null) return;

            player.profilePic = safePic;
            await markLiveSessionDirty(session);

            // Faqat host va o'yinchining o'zi ishlatadi — butun xonaga yuborilmaydi
            const avatarPayload = { playerId: String(pId), profilePic: safePic };
            io.to(hostRoom(sId)).emit("player:avatar:updated", avatarPayload);
            socket.emit("player:avatar:updated", avatarPayload);
          });
        } catch (err) {
          console.error("player:update-avatar error:", err);
        }
      },
    );

    // ===================== ISMNI YANGILASH =====================
    socket.on("player:update-name", async ({ sessionId, name } = {}) => {
      const joined = getJoinedPlayer(socket, sessionId);
      const newName =
        typeof name === "string"
          ? name.trim().slice(0, MAX_PLAYER_NAME_LENGTH)
          : "";
      if (!joined || !newName) return;
      const { sId, pId } = joined;

      try {
        await withSessionLock(sId, async () => {
          const session = await loadSession(sId);
          if (!session || session.status === "ended") return;

          const player = findPlayer(session.players, pId);
          if (!player) return;

          player.name = newName;
          await markLiveSessionDirty(session);
          socket.playerName = newName;

          const namePayload = { playerId: String(pId), name: newName };
          io.to(hostRoom(sId)).emit("player:name:updated", namePayload);
          socket.emit("player:name:updated", namePayload);
        });
      } catch (err) {
        console.error("player:update-name error:", err);
        socket.emit("player:name:error", { msg: "Ismni o'zgartirib bo'lmadi" });
      }
    });

    // ===================== REAKSIYA YUBORISH =====================
    socket.on("send_reaction", ({ emoji, sessionId } = {}) => {
      try {
        // Faqat sessiyaga qo'shilgan (host yoki o'yinchi) socketlar reaksiya yubora oladi
        const sId = socket.sessionId || "";
        if (!sId || (sessionId && String(sessionId) !== sId)) return;
        // Faqat ruxsat etilgan emojilar — ixtiyoriy matn host ekraniga chiqmasin
        if (typeof emoji !== "string" || !ALLOWED_REACTIONS.has(emoji.trim())) return;
        if (sessionReactionsDisabled.has(sId)) return;

        // Har bir socket uchun oddiy spam cheklovi
        const now = Date.now();
        socket._reactionTimestamps = (socket._reactionTimestamps || []).filter(
          (t) => now - t < REACTION_RATE_WINDOW_MS,
        );
        if (socket._reactionTimestamps.length >= MAX_REACTIONS_PER_WINDOW)
          return;
        socket._reactionTimestamps.push(now);

        // Ism mijozdan emas, server biriktirgan qiymatdan olinadi (soxtalashtirishning oldini olish)
        const senderName =
          socket.playerName ||
          (socket.role === "host" ? "Boshlovchi" : "O'yinchi");

        const reactionData = {
          id: `${now}_${Math.random().toString(36).substring(2, 9)}`,
          emoji: emoji.trim(),
          name: String(senderName).slice(0, 24),
        };

        let entry = reactionQueues.get(sId);
        if (!entry) {
          entry = { items: [], timer: null };
          reactionQueues.set(sId, entry);
        }

        if (entry.items.length >= MAX_REACTION_QUEUE_SIZE) {
          entry.items.shift();
        }
        entry.items.push(reactionData);

        if (!entry.timer) {
          entry.timer = setTimeout(() => {
            flushReactionQueue(io, sId);
          }, REACTION_FLUSH_INTERVAL_MS);
        }
      } catch (err) {
        console.error("send_reaction error:", err);
      }
    });

    // ===================== O'YINNI BOSHLASH (HOST) =====================
    // ack: { ok } — host tugmasi "Boshlanmoqda..." holatida qotib qolmasligi uchun
    // har qanday natijada javob qaytariladi; resync: true bo'lsa host holatni qayta so'raydi.
    socket.on("host:start", async ({ sessionId } = {}, callback) => {
      const ack = typeof callback === "function" ? callback : () => {};
      if (!sessionId) return ack({ ok: false, msg: "Sessiya topilmadi" });
      try {
        await withSessionLock(sessionId, async () => {
          const session = await loadSession(sessionId);
          if (!session || !session.quiz) {
            return ack({ ok: false, msg: "O'yin sessiyasi topilmadi" });
          }
          if (!isAuthorizedHost(session, socket)) {
            socket.emit("error", {
              msg: "Faqat o'yinni yaratgan boshlovchi o'yinni boshlashi mumkin!",
            });
            return ack({ ok: false });
          }
          if (session.status !== "waiting") {
            return ack({ ok: false, resync: true });
          }
          if (!session.players || session.players.length === 0) {
            socket.emit("error", {
              msg: "O'yinni boshlash uchun kamida 1 ta o'yinchi kerak!",
            });
            return ack({ ok: false });
          }

          clearRoundTimers(sessionId);

          // Bazaga yozilgan va o'yinchilarga yuborilgan tugash vaqti bir xil bo'ladi —
          // countdown paytida qayta ulanganlarda ham sanoq bir paytda tugaydi
          const countdownEndsAt = Date.now() + COUNTDOWN_MS;
          session.status = "active";
          session.startedAt = new Date();
          session.currentQuestion = -1;
          session.countdownEndsAt = new Date(countdownEndsAt);
          await markLiveSessionDirty(session);

          const postSaveNow = Date.now();
          io.to(sessionRoom(sessionId)).emit("game:started", {
            totalQuestions: session.quiz.questions.length,
            countdownMs: Math.max(0, countdownEndsAt - postSaveNow),
            startsAt: countdownEndsAt,
            serverTime: postSaveNow,
          });
          ack({ ok: true });

          // Lobbi ochilishi o'yin emas: "necha marta o'ynalgan" faqat o'yin boshlanganda oshadi.
          // Kutilmaydi — hisoblagich yozilmasa ham o'yin davom etadi
          QuizGame.updateOne({ _id: session.quiz._id }, { $inc: { playCount: 1 } }).catch((err) =>
            console.error("playCount error:", err?.message || err),
          );

          const triggerDelayMs = Math.max(
            MIN_TIMER_DELAY_MS,
            countdownEndsAt - Date.now() - FIRST_QUESTION_LEAD_MS,
          );
          const bucket = getTimerBucket(sessionId);
          bucket.startTimer = setTimeout(() => {
            bucket.startTimer = null;
            withSessionLock(sessionId, () =>
              sendNextQuestionLocked(io, sessionId, 0),
            ).catch((err) => {
              console.error("startTimer error:", err);
              io.to(sessionRoom(sessionId)).emit("error", {
                msg: "Savolni yuklashda xatolik yuz berdi",
              });
            });
          }, triggerDelayMs);
        });
      } catch (err) {
        console.error("host:start error:", err);
        ack({ ok: false, msg: "O'yinni boshlashda xatolik yuz berdi" });
      }
    });

    // ===================== JAVOB YUBORISH (O'YINCHI) =====================
    socket.on(
      "player:answer",
      async ({ sessionId, questionIndex, chosenIndex } = {}) => {
        // Javob vaqti navbat (qulf) emas, serverga yetib kelgan paytdan o'lchanadi:
        // ko'p o'yinchi bir vaqtda bossa ham navbat oxiridagilar ball yo'qotmaydi.
        const receivedAt = Date.now();
        const joined = getJoinedPlayer(socket, sessionId);
        if (!joined) {
          return socket.emit("player:answer:error", {
            questionIndex,
            code: ANSWER_ERROR.NOT_JOINED,
            msg: "Avval o'yinga qo'shiling",
          });
        }
        const { sId, pId } = joined;

        try {
          await withSessionLock(sId, async () => {
            const session = await loadSession(sId);
            if (!session || !session.quiz) {
              return socket.emit("player:answer:error", {
                questionIndex,
                code: ANSWER_ERROR.SESSION_NOT_FOUND,
                msg: "O'yin sessiyasi topilmadi",
              });
            }

            if (
              session.status !== "question" ||
              session.currentQuestion !== questionIndex
            ) {
              return socket.emit("player:answer:error", {
                questionIndex,
                code: ANSWER_ERROR.QUESTION_CLOSED,
                msg: "Savol vaqti tugagan",
              });
            }

            const question = session.quiz.questions?.[questionIndex];
            if (!question) return;

            if (
              !Number.isInteger(chosenIndex) ||
              chosenIndex < 0 ||
              chosenIndex >= (question.options?.length || 0)
            ) {
              return socket.emit("player:answer:error", {
                questionIndex,
                code: ANSWER_ERROR.INVALID_OPTION,
                msg: "Noto'g'ri javob varianti",
              });
            }

            const player = findPlayer(session.players, pId);
            if (!player) {
              return socket.emit("player:answer:error", {
                questionIndex,
                code: ANSWER_ERROR.PLAYER_NOT_FOUND,
                msg: "O'yinchi topilmadi",
              });
            }

            // Agar shu savolga allaqachon javob berilgan bo'lsa — idempotent javob qaytaramiz
            const existingAns = findAnswer(player, questionIndex);
            if (existingAns) {
              return socket.emit("player:answer:ok", { questionIndex });
            }

            const startedAtMs = session.questionStartedAt
              ? new Date(session.questionStartedAt).getTime()
              : receivedAt;
            const timeLimitMs = clampTimeLimitSec(question.timeLimit) * 1000;
            const endsAtMs = getQuestionEndsAtMs(session, question, receivedAt);
            const timeMs = Math.min(
              timeLimitMs,
              Math.max(0, receivedAt - startedAtMs),
            );

            if (receivedAt > endsAtMs + LATE_ANSWER_WINDOW_MS) {
              socket.emit("player:answer:error", {
                questionIndex,
                code: ANSWER_ERROR.QUESTION_CLOSED,
                msg: "Vaqt tugadi!",
              });
              clearRoundTimers(sId);
              await showAnswerLocked(io, sId, questionIndex);
              return;
            }

            const isCorrect = chosenIndex === question.correctIndex;
            const basePoints = clampQuestionPoints(question.points);
            const timeFactor = Math.max(0, 1 - timeMs / timeLimitMs);
            const pointsEarned = isCorrect
              ? Math.round(
                  basePoints * (1 + SPEED_BONUS_MULTIPLIER * timeFactor),
                )
              : 0;

            if (isCorrect) {
              player.streak = (player.streak || 0) + 1;
            } else {
              player.streak = 0;
            }

            player.connected = true;
            player.lastSeenAt = new Date(receivedAt);
            player.answers.push({
              questionIndex,
              chosenIndex,
              isCorrect,
              timeMs,
              pointsEarned,
              streak: player.streak,
            });
            player.score = (player.score || 0) + pointsEarned;
            await markLiveSessionDirty(session);

            // Faqat "qabul qilindi": natija savol yopilganda boradi (sendAnswerResults)
            socket.emit("player:answer:ok", { questionIndex });

            const { answeredCount, connectedCount, allConnectedAnswered } =
              getAnswerProgress(session.players, questionIndex);

            io.to(hostRoom(sId)).emit("answer:progress", {
              questionIndex,
              answered: answeredCount,
              total: session.players.length,
              connectedTotal: connectedCount,
            });

            if (
              allConnectedAnswered ||
              answeredCount >= session.players.length
            ) {
              clearRoundTimers(sId);
              await showAnswerLocked(io, sId, questionIndex);
            }
          });
        } catch (err) {
          console.error("player:answer error:", err);
        }
      },
    );

    // ===================== KEYINGI SAVOL (HOST) =====================
    socket.on("host:next", async ({ sessionId } = {}, callback) => {
      const ack = typeof callback === "function" ? callback : () => {};
      if (!sessionId) return ack({ ok: false, msg: "Sessiya topilmadi" });
      try {
        await withSessionLock(sessionId, async () => {
          const session = await loadSession(sessionId);
          if (!session || !session.quiz) {
            return ack({ ok: false, msg: "O'yin sessiyasi topilmadi" });
          }
          if (!isAuthorizedHost(session, socket)) {
            socket.emit("error", {
              msg: "Faqat boshlovchi keyingi savolga o'tishi mumkin!",
            });
            return ack({ ok: false });
          }

          if (session.status !== "answer") {
            // Masalan, ikki marta bosilgan yoki boshqa oynada allaqachon o'tilgan
            return ack({ ok: false, resync: true });
          }

          const nextIndex = session.currentQuestion + 1;
          if (nextIndex < session.quiz.questions.length) {
            await sendNextQuestionLocked(io, sessionId, nextIndex);
          } else {
            await endGameLocked(io, sessionId);
          }
          ack({ ok: true });
        });
      } catch (err) {
        console.error("host:next error:", err);
        ack({ ok: false, msg: "Keyingi savolga o'tishda xatolik yuz berdi" });
      }
    });

    // ===================== SAVOLNI MUDDATIDAN OLDIN YOPISH (HOST) =====================
    // Vaqt tugashi kutilmaydi: javob ochiladi, berilgan javoblar va ballar odatdagidek hisoblanadi
    socket.on("host:skip-question", async ({ sessionId, questionIndex } = {}, callback) => {
      const ack = typeof callback === "function" ? callback : () => {};
      if (!sessionId) return ack({ ok: false, msg: "Sessiya topilmadi" });
      try {
        await withSessionLock(sessionId, async () => {
          const session = await loadSession(sessionId);
          if (!session || !session.quiz) {
            return ack({ ok: false, msg: "O'yin sessiyasi topilmadi" });
          }
          if (!isAuthorizedHost(session, socket)) {
            return ack({ ok: false, msg: "Faqat boshlovchi savolni yakunlashi mumkin!" });
          }
          // Shu lahzada vaqt tugagan yoki ikki marta bosilgan: keyingi savol yopilib qolmasin
          if (session.status !== "question" || session.currentQuestion !== questionIndex) {
            return ack({ ok: false, resync: true });
          }
          await showAnswerLocked(io, sessionId, questionIndex);
          ack({ ok: true });
        });
      } catch (err) {
        console.error("host:skip-question error:", err);
        ack({ ok: false, msg: "Savolni yakunlashda xatolik yuz berdi" });
      }
    });

    // ===================== O'YINNI TUGATISH (HOST) =====================
    socket.on("host:end", async ({ sessionId } = {}, callback) => {
      const sId = sessionId || socket.sessionId;
      if (!sId) {
        callback?.({ ok: false, msg: "Sessiya identifikatori topilmadi" });
        return;
      }
      try {
        const result = await endGameByHost(sId, socket.userId, socket);
        if (!result.ok) {
          socket.emit("error", { msg: result.msg });
          callback?.({ ok: false, msg: result.msg });
          return;
        }
        socket.join(sessionRoom(sId));
        callback?.({ ok: true, ...result });
      } catch (err) {
        console.error("host:end error:", err);
        const msg = "O'yinni yakunlashda xatolik yuz berdi";
        socket.emit("error", { msg });
        callback?.({ ok: false, msg });
      }
    });

    // ===================== REAKSIYALARNI YOQISH / O'CHIRISH (HOST) =====================
    socket.on(
      "host:toggle-reactions",
      async ({ sessionId, enabled } = {}, callback) => {
        const sId = sessionId || socket.sessionId;
        if (!sId) {
          callback?.({ ok: false, msg: "Sessiya topilmadi" });
          return;
        }
        try {
          await withSessionLock(sId, async () => {
            const session = await loadSession(sId);
            if (!session || session.status === "ended") {
              callback?.({ ok: false, msg: "O'yin sessiyasi faol emas" });
              return;
            }
            if (!isAuthorizedHost(session, socket)) {
              const msg = "Faqat boshlovchi reaksiyalarni boshqara oladi!";
              socket.emit("error", { msg });
              callback?.({ ok: false, msg });
              return;
            }

            socket.join(sessionRoom(sId));
            const nextValue =
              typeof enabled === "boolean"
                ? enabled
                : session.reactionsEnabled === false;
            session.reactionsEnabled = nextValue;
            syncReactionGate(sId, nextValue);
            await markLiveSessionDirty(session);

            io.to(sessionRoom(sId)).emit("session:reactions-toggled", {
              reactionsEnabled: nextValue,
            });
            callback?.({ ok: true, reactionsEnabled: nextValue });
          });
        } catch (err) {
          console.error("host:toggle-reactions error:", err);
          callback?.({
            ok: false,
            msg: "Reaksiyalarni o'zgartirishda xatolik",
          });
        }
      },
    );

    // ===================== XONANI QULFLASH (HOST) =====================
    // ack: { ok, isLocked } — host UI holatni faqat server tasdiqlagandan keyin qoldiradi
    socket.on(
      "host:toggle-lock",
      async ({ sessionId, locked } = {}, callback) => {
        const ack = typeof callback === "function" ? callback : () => {};
        const sId = sessionId || socket.sessionId;
        if (!sId) return ack({ ok: false, msg: "Sessiya topilmadi" });
        try {
          await withSessionLock(sId, async () => {
            const session = await loadSession(sId);
            if (!session || session.status === "ended") {
              return ack({ ok: false, msg: "O'yin sessiyasi faol emas" });
            }
            if (!isAuthorizedHost(session, socket)) {
              const msg = "Faqat boshlovchi xonani qulflay oladi!";
              socket.emit("error", { msg });
              return ack({ ok: false, msg });
            }

            const nextLocked =
              typeof locked === "boolean" ? locked : !session.isLocked;
            session.isLocked = nextLocked;
            await markLiveSessionDirty(session);

            io.to(sessionRoom(sId)).emit("session:lock-toggled", {
              isLocked: nextLocked,
            });
            ack({ ok: true, isLocked: nextLocked });
          });
        } catch (err) {
          console.error("host:toggle-lock error:", err);
          ack({ ok: false, msg: "Xonani qulflashda xatolik" });
        }
      },
    );

    // ===================== O'YINCHINI LOBBIDAN CHIQARISH (HOST) =====================
    // Kahoot'dagi kabi faqat o'yin boshlanguncha: keyin ball va javoblar hisobi buzilardi.
    // ack: { ok, msg? } — kartochkani barcha host ekranlarida "player:left" olib tashlaydi
    socket.on(
      "host:remove-player",
      async ({ sessionId, playerId } = {}, callback) => {
        const ack = typeof callback === "function" ? callback : () => {};
        const sId = sessionId || socket.sessionId;
        if (!sId) return ack({ ok: false, msg: "Sessiya topilmadi" });
        try {
          await withSessionLock(sId, async () => {
            const session = await loadSession(sId);
            if (!session || session.status === "ended") {
              return ack({ ok: false, msg: "O'yin sessiyasi faol emas" });
            }
            if (!isAuthorizedHost(session, socket)) {
              return ack({ ok: false, msg: "Faqat boshlovchi o'yinchini chiqara oladi!" });
            }
            if (session.status !== "waiting") {
              return ack({ ok: false, msg: "O'yin boshlangach o'yinchini chiqarib bo'lmaydi" });
            }

            // Shu lahzada aloqasi uzilib ro'yxatdan olingan bo'lsa, joyi keyin tiklanib qolmasin
            const key = String(sId);
            const pId = String(playerId);
            const departed = departedLobbyPlayers.get(key);
            const player = findPlayer(session.players, pId) || departed?.get(pId);
            if (player) {
              departed?.delete(pId);
              session.players = session.players.filter((p) => p !== player);
              if (!removedPlayers.has(key)) removedPlayers.set(key, new Set());
              removedPlayers.get(key).add(player.playerToken).add(player.carriedFrom);
              await markLiveSessionDirty(session);
              detachPlayerSocket(io, player.socketId, sId, pId)?.emit("player:removed", {
                msg: REMOVED_BY_HOST_MSG,
              });
            }

            io.to(hostRoom(sId)).emit("player:left", {
              playerId: pId,
              totalPlayers: session.players.length,
            });
            ack({ ok: true });
          });
        } catch (err) {
          console.error("host:remove-player error:", err);
          ack({ ok: false, msg: "O'yinchini chiqarishda xatolik" });
        }
      },
    );

    // ===================== O'YINCHILARDA MATNNI YASHIRISH (HOST) =====================
    socket.on(
      "host:toggle-hide-texts",
      async ({ sessionId, hidden } = {}, callback) => {
        const sId = sessionId || socket.sessionId;
        if (!sId) {
          callback?.({ ok: false, msg: "Sessiya topilmadi" });
          return;
        }
        try {
          await withSessionLock(sId, async () => {
            const session = await loadSession(sId);
            if (!session || session.status === "ended") {
              callback?.({ ok: false, msg: "O'yin sessiyasi faol emas" });
              return;
            }
            if (!isAuthorizedHost(session, socket)) {
              const msg = "Faqat boshlovchi bu sozlamani o'zgartira oladi!";
              socket.emit("error", { msg });
              callback?.({ ok: false, msg });
              return;
            }

            const nextHidden =
              typeof hidden === "boolean" ? hidden : !session.hideTextOnPlayers;
            session.hideTextOnPlayers = nextHidden;
            await markLiveSessionDirty(session);

            io.to(sessionRoom(sId)).emit("session:hide-texts-toggled", {
              hideTextOnPlayers: nextHidden,
            });
            callback?.({ ok: true, hideTextOnPlayers: nextHidden });
          });
        } catch (err) {
          console.error("host:toggle-hide-texts error:", err);
          callback?.({ ok: false, msg: "Sozlamani o'zgartirishda xatolik" });
        }
      },
    );

    // ===================== ORQA FON MAVZUSINI SAQLASH (HOST) =====================
    socket.on(
      "host:set-background",
      async ({ sessionId, backgroundTheme } = {}) => {
        const sId = sessionId || socket.sessionId;
        if (!sId || typeof backgroundTheme !== "string") return;
        try {
          await withSessionLock(sId, async () => {
            const session = await loadSession(sId);
            if (!session || session.status === "ended") return;
            if (!isAuthorizedHost(session, socket)) return;

            session.backgroundTheme =
              backgroundTheme.trim().slice(0, 40) || "default";
            await markLiveSessionDirty(session);
          });
        } catch (err) {
          console.error("host:set-background error:", err);
        }
      },
    );

    // ===================== ULANISH UZILDI =====================
    socket.on("disconnect", () => {
      if (socket.role !== "player" || !socket.sessionId || !socket.playerId) {
        return;
      }

      const sId = socket.sessionId;
      const pId = socket.playerId;
      const disconnectedSocketId = socket.id;
      const disconnectedAt = Date.now();

      // Avval qisqa muddat kutiladi: o'yin ketayotgan bo'lsa o'yinchi "uzilgan" deb
      // belgilanadi (host ko'radi, qolganlar uni kutmaydi). Lobbida esa to'liq
      // LOBBY_DISCONNECT_GRACE_MS kutiladi, so'ng ro'yxatdan olinadi — qaytsa joyi tiklanadi.
      const scheduleCheck = (delayMs) => {
        const bucket = getTimerBucket(sId);
        if (bucket.disconnectTimers.has(pId)) {
          clearTimeout(bucket.disconnectTimers.get(pId));
        }
        const timer = setTimeout(() => {
          bucket.disconnectTimers.delete(pId);
          withSessionLock(sId, () => handleDisconnectTimeout())
            .catch((err) => console.error("disconnect cleanup error:", err))
            .finally(() => pruneTimerBucket(sId));
        }, delayMs);
        bucket.disconnectTimers.set(pId, timer);
      };

      const handleDisconnectTimeout = async () => {
        const session = await loadSession(sId);
        if (!session || session.status === "ended") return;

        const idx = (session.players || []).findIndex(
          (p) => p._id?.toString() === pId,
        );
        if (idx === -1) return;

        const player = session.players[idx];
        // Agar o'yinchi allaqachon yangi socket bilan qaytgan bo'lsa, tegmaymiz
        if (player.socketId && player.socketId !== disconnectedSocketId) {
          return;
        }

        // Har bir holat o'z kutish vaqtini oladi (lobbida va o'yin paytida turlicha)
        const graceMs =
          session.status === "waiting"
            ? LOBBY_DISCONNECT_GRACE_MS
            : IN_GAME_DISCONNECT_GRACE_MS;
        const remainingMs = graceMs - (Date.now() - disconnectedAt);
        if (remainingMs > 0) {
          scheduleCheck(remainingMs);
          return;
        }

        if (session.status === "waiting") {
          rememberDepartedPlayer(sId, player);
          session.players.splice(idx, 1);
          await markLiveSessionDirty(session);
          io.to(hostRoom(sId)).emit("player:left", {
            playerId: pId,
            totalPlayers: session.players.length,
          });
        } else {
          if (player.connected === false) return;
          player.connected = false;
          await markLiveSessionDirty(session);
          io.to(hostRoom(sId)).emit("player:connection", {
            playerId: pId,
            connected: false,
          });

          if (session.status === "question" && session.currentQuestion >= 0) {
            const qIdx = session.currentQuestion;
            const { answeredCount, connectedCount, allConnectedAnswered } =
              getAnswerProgress(session.players, qIdx);

            io.to(hostRoom(sId)).emit("answer:progress", {
              questionIndex: qIdx,
              answered: answeredCount,
              total: session.players.length,
              connectedTotal: connectedCount,
            });

            if (allConnectedAnswered) {
              clearRoundTimers(sId);
              await showAnswerLocked(io, sId, qIdx);
            }
          }
        }
      };

      // Ikkala kutish vaqtidan qisqasida tekshiriladi, kerak bo'lsa qolgani kutiladi
      scheduleCheck(
        Math.min(LOBBY_DISCONNECT_GRACE_MS, IN_GAME_DISCONNECT_GRACE_MS),
      );
    });
  });
}

// ===================== QULFLANGAN YORDAMCHI FUNKSIYALAR =====================

async function sendNextQuestionLocked(io, sessionId, forceIndex) {
  const session = await loadSession(sessionId);
  if (!session || !session.quiz || session.status === "ended") return;

  const quiz = session.quiz;
  const nextIndex =
    forceIndex !== undefined ? forceIndex : session.currentQuestion + 1;

  if (nextIndex >= quiz.questions.length) {
    return endGameLocked(io, sessionId);
  }

  clearRoundTimers(sessionId);

  const question = quiz.questions[nextIndex];
  const timeLimit = clampTimeLimitSec(question?.timeLimit);
  const points = clampQuestionPoints(question?.points);
  const now = Date.now();
  const questionEndsAt = now + timeLimit * 1000;

  session.currentQuestion = nextIndex;
  session.status = "question";
  session.questionStartedAt = new Date(now);
  session.questionEndsAt = new Date(questionEndsAt);
  await markLiveSessionDirty(session);

  io.to(sessionRoom(sessionId)).emit("question:start", {
    questionIndex: nextIndex,
    totalQuestions: quiz.questions.length,
    type: resolveQuestionType(question),
    text: question.text,
    image: question.image,
    options: question.options,
    timeLimit,
    points,
    questionStartedAt: now,
    questionEndsAt,
    serverTime: now,
  });

  const bucket = getTimerBucket(sessionId);
  bucket.questionTimer = setTimeout(
    () => {
      bucket.questionTimer = null;
      withSessionLock(sessionId, () =>
        showAnswerLocked(io, sessionId, nextIndex),
      ).catch((err) => console.error("questionTimer error:", err));
    },
    timeLimit * 1000 + LATE_ANSWER_WINDOW_MS,
  );
}

/**
 * Har bir javob bergan o'yinchiga o'z natijasini yuboradi. Savol ochiq paytda yuborilmaydi: aks holda
 * bir necha soxta o'yinchi bilan to'g'ri variantni bilib olish mumkin. question:ended dan OLDIN
 * chaqiriladi — o'yinchi ekrani natijani o'sha hodisada shu ma'lumotdan ko'rsatadi.
 */
function sendAnswerResults(io, session, questionIndex, leaderboard) {
  const rankById = new Map(leaderboard.map((entry) => [entry.id, entry.rank]));
  for (const player of session.players || []) {
    const answer = findAnswer(player, questionIndex);
    if (!answer || !player.socketId) continue;
    io.to(player.socketId).emit("player:answer:ok", {
      questionIndex,
      isCorrect: answer.isCorrect,
      pointsEarned: answer.pointsEarned,
      rank: rankById.get(player._id?.toString()),
      totalPlayers: session.players.length,
      score: player.score || 0,
    });
  }
}

async function showAnswerLocked(io, sessionId, questionIndex) {
  const session = await loadSession(sessionId);
  if (!session || !session.quiz) return;
  if (
    session.status !== "question" ||
    session.currentQuestion !== questionIndex
  ) {
    return;
  }

  clearRoundTimers(sessionId);

  const question = session.quiz.questions?.[questionIndex];
  if (!question) return;

  session.status = "answer";
  // Javob bermaganlarning seriyasi uziladi
  for (const p of session.players || []) {
    if (!hasAnsweredQuestion(p, questionIndex)) {
      p.streak = 0;
    }
  }
  await markLiveSessionDirty(session);

  const allLeaderboard = attachRankChanges(
    buildLeaderboard(session.players),
    session.players,
    questionIndex,
  );
  const leaderboard = allLeaderboard.slice(0, LEADERBOARD_PREVIEW_SIZE);
  const optionCounts = computeOptionCounts(
    session.players,
    questionIndex,
    question.options?.length || 0,
  );

  const common = {
    questionIndex,
    correctIndex: question.correctIndex,
    explanation: question.explanation || "",
    leaderboard,
    totalPlayers: session.players.length,
    optionCounts,
    serverTime: Date.now(),
  };
  sendAnswerResults(io, session, questionIndex, allLeaderboard);

  // Kichik o'yin: bitta broadcast (ro'yxat bir marta serializatsiya qilinadi) — har bir
  // o'yinchi to'liq ro'yxatdan o'zini topadi, host ham shu xonada.
  if (allLeaderboard.length <= FULL_LEADERBOARD_MAX_PLAYERS) {
    io.to(sessionRoom(sessionId)).emit("question:ended", { ...common, allLeaderboard });
    return;
  }

  // Katta o'yin: host to'liq ro'yxatni oladi (ekranda hamma o'yinchi ko'rinadi), har bir
  // o'yinchi esa top-5 + o'z natijasini (me) — ro'yxat har biriga alohida yuborilmaydi.
  // Socket uzilgan bo'lsa emit hech narsa qilmaydi — qayta ulanganda player:join holatni beradi.
  io.to(hostRoom(sessionId)).emit("question:ended", { ...common, allLeaderboard });
  const socketByPlayerId = new Map(
    (session.players || []).map((p) => [p._id?.toString(), p.socketId]),
  );
  for (const entry of allLeaderboard) {
    const socketId = socketByPlayerId.get(entry.id);
    if (!socketId) continue;
    io.to(socketId).emit("question:ended", { ...common, me: entry, myRank: entry.rank });
  }
}

/**
 * Yakuniy natijani yuboradi. Ro'yxatda boshqalarning javoblari (answers) yo'q — ular faqat
 * o'yinchining o'z yozuviga qo'shiladi. Kichik o'yinda o'yinchi to'liq ro'yxatni oladi,
 * katta o'yinda esa top-5 + o'z yozuvini (me, myRank): aks holda 500 kishilik o'yinda har
 * biriga 500 qatorlik ro'yxat (jami ~250 ming yozuv) serializatsiya qilinib yuborilardi.
 * target: berilsa faqat shu socketga (host), aks holda host xonasiga va har bir o'yinchiga.
 */
function emitGameEnded(io, sessionId, session, payload, { target = null } = {}) {
  if (target) {
    target.emit("game:ended", payload);
    return;
  }
  if (!io) return;
  io.to(hostRoom(sessionId)).emit("game:ended", payload);
  const list = payload.leaderboard || [];
  const isSmall = list.length <= FULL_LEADERBOARD_MAX_PLAYERS;
  const top = isSmall ? null : list.slice(0, LEADERBOARD_PREVIEW_SIZE);
  const playersById = new Map(
    (session.players || []).map((p) => [p._id?.toString(), p]),
  );
  list.forEach((entry, idx) => {
    const player = playersById.get(entry.id);
    if (!player?.socketId) return;
    const me = { ...entry, answers: player.answers || [] };
    let leaderboard;
    if (isSmall) {
      leaderboard = list.slice();
      leaderboard[idx] = me;
    } else {
      leaderboard = top;
    }
    io.to(player.socketId).emit("game:ended", {
      ...payload,
      leaderboard,
      me,
      myRank: entry.rank,
      totalPlayers: list.length,
    });
  });
}

export async function endGameByHost(sessionId, userId, targetSocket = null) {
  if (!sessionId) {
    return { ok: false, status: 400, msg: "Sessiya identifikatori topilmadi" };
  }

  return withSessionLock(sessionId, async () => {
    const session = await loadSession(sessionId);
    if (!session) {
      return { ok: false, status: 404, msg: "O'yin sessiyasi topilmadi" };
    }

    if (!isUserSessionCreator(session, userId)) {
      return {
        ok: false,
        status: 403,
        msg: "Faqat o'yinni yaratgan foydalanuvchi uni yakunlashi mumkin!",
      };
    }

    if (session.status === "ended") {
      clearSessionTimers(sessionId);
      sessionReactionsDisabled.delete(String(sessionId));
      const finalLeaderboard = buildLeaderboard(session.players);
      const questionsReview = buildQuestionsReview(session.quiz);
      const payload = {
        leaderboard: finalLeaderboard,
        quizTitle: session.quiz?.title || "Hatify Live",
        questionsReview,
        serverTime: Date.now(),
      };
      emitGameEnded(activeIo, sessionId, session, payload, {
        target: targetSocket,
      });
      return { ok: true, alreadyEnded: true, ...payload };
    }

    const endedPayload = await endGameLocked(activeIo, sessionId);
    if (!endedPayload) {
      return { ok: false, status: 500, msg: "O'yinni yakunlab bo'lmadi" };
    }
    if (targetSocket) {
      targetSocket.emit("game:ended", endedPayload);
    }
    return { ok: true, ...endedPayload };
  });
}

/**
 * Admin panel uchun: o'yinni egasidan qat'i nazar yakunlaydi (ichki admin API orqali).
 * O'yinchilar oddiy yakunlangandagi kabi natijalar ekranini ko'radi.
 */
export async function endGameByAdmin(sessionId) {
  if (!sessionId) {
    return { ok: false, status: 400, msg: "Sessiya identifikatori topilmadi" };
  }
  return withSessionLock(sessionId, async () => {
    const session = await loadSession(sessionId);
    if (!session) {
      return { ok: false, status: 404, msg: "O'yin sessiyasi topilmadi" };
    }
    if (session.status === "ended") {
      clearSessionTimers(sessionId);
      return { ok: true, alreadyEnded: true };
    }
    const endedPayload = await endGameLocked(activeIo, sessionId);
    if (!endedPayload) {
      return { ok: false, status: 500, msg: "O'yinni yakunlab bo'lmadi" };
    }
    return { ok: true, alreadyEnded: false };
  });
}

// ===================== KEYINGI O'YIN =====================
// Host o'yin tugagach yangi viktorina boshlasa, oldingi o'yindagilar unga o'tadi.

// Shundan keyin eski o'yin o'yinchilarni yangisiga yo'naltirmaydi
const NEXT_GAME_LINK_TTL_MS = 30 * 60 * 1000;

/** Sessiyaga bog'langan, hali eskirmagan keyingi o'yin yoki null. */
function getLinkedNextSession(session) {
  const next = session?.nextSession;
  if (!next?.sessionId || !next.pin) return null;
  const linkedAt = next.linkedAt ? new Date(next.linkedAt).getTime() : 0;
  if (!linkedAt || Date.now() - linkedAt > NEXT_GAME_LINK_TTL_MS) return null;
  return {
    sessionId: String(next.sessionId),
    pin: String(next.pin),
    quizTitle: next.quizTitle || "",
  };
}

/**
 * carryFrom = { sessionId, playerId, playerToken } — o'yinchining oldingi o'yindagi
 * ma'lumoti. Oldingi o'yin haqiqatan targetSessionId ga bog'langan va token to'g'ri
 * bo'lsa — { player, key } (eski o'yinchi), aks holda null.
 */
async function findCarriedPlayer(carryFrom, targetSessionId) {
  if (!carryFrom || typeof carryFrom !== "object") return null;
  const fromSessionId = carryFrom.sessionId ? String(carryFrom.sessionId) : "";
  const fromPlayerId = carryFrom.playerId ? String(carryFrom.playerId) : "";
  const fromToken =
    typeof carryFrom.playerToken === "string" ? carryFrom.playerToken : "";
  if (!fromSessionId || !fromPlayerId || !fromToken) return null;
  if (fromSessionId === String(targetSessionId)) return null;

  const previous = await loadSession(fromSessionId);
  const next = getLinkedNextSession(previous);
  if (!next || next.sessionId !== String(targetSessionId)) return null;

  const oldPlayer = findPlayer(previous.players, fromPlayerId);
  if (!oldPlayer?.playerToken || oldPlayer.playerToken !== fromToken)
    return null;
  return { player: oldPlayer, key: `${fromSessionId}:${fromPlayerId}` };
}

/**
 * Tugagan o'yinni host boshlagan yangi o'yinga bog'laydi va eski o'yin xonasidagi
 * o'yinchilarga "game:next" yuboradi. Faqat o'yin egasi va faqat tugagan o'yin uchun.
 */
export async function linkNextGameSession(previousSessionId, hostUserId, next) {
  if (!previousSessionId || !next?.sessionId || !next?.pin) return false;
  try {
    return await withSessionLock(previousSessionId, async () => {
      const previous = await loadSession(previousSessionId);
      if (!previous || previous.status !== "ended") return false;
      if (!isUserSessionCreator(previous, hostUserId)) return false;
      if (String(previous._id) === String(next.sessionId)) return false;

      previous.nextSession = {
        sessionId: String(next.sessionId),
        pin: String(next.pin),
        quizTitle: next.quizTitle || "",
        linkedAt: new Date(),
      };
      await markLiveSessionDirty(previous, { immediate: true });

      const payload = getLinkedNextSession(previous);
      if (activeIo && payload) {
        activeIo.to(sessionRoom(previousSessionId)).emit("game:next", payload);
      }
      return true;
    });
  } catch (err) {
    console.error("linkNextGameSession error:", err);
    return false;
  }
}

/** O'yindagi o'rni va ballidan kelib chiqib beriladigan XP tafsiloti. */
function calculateXpBreakdown(score, rank) {
  const scoreXp = Math.floor((score || 0) * SCORE_XP_RATIO);
  // Hamma 0 ball bilan "1-o'rin"da teng bo'lsa bonus berilmaydi
  const rankBonus = score > 0 ? RANK_BONUS_XP[rank] || 0 : 0;
  return {
    participation: PARTICIPATION_XP,
    scoreXp,
    rankBonus,
    total: Math.min(PARTICIPATION_XP + scoreXp + rankBonus, MAX_XP_PER_GAME),
  };
}

/**
 * Har bir o'yinchi uchun XP hisoblaydi (sinxron) va ro'yxatdan o'tganlarga fonda yozadi.
 * playerId -> breakdown. Yozuvlar kutilmaydi: sekin bazada "game:ended" kechikmasin
 * (sessiya qulfi ichida turibdi). Takroriy XP'dan himoya va qayta urinish — xpLedger.js da.
 */
function awardGameXp(players, sessionIdStr) {
  const sortedPlayers = [...(players || [])].sort(
    (a, b) => (b.score || 0) - (a.score || 0),
  );
  const ranks = competitionRanks(sortedPlayers);
  const playerXpMap = new Map();

  for (let i = 0; i < sortedPlayers.length; i++) {
    const player = sortedPlayers[i];
    const breakdown = calculateXpBreakdown(player.score, ranks[i]);
    const pId = (player._id || player.id || "").toString();
    // Tizimga kirmagan (mehmon) o'yinchiga XP yozilmaydi — unga "+X XP" ko'rsatilmasin
    if (!player.userId) {
      playerXpMap.set(pId, { ...breakdown, total: 0, guest: true });
      continue;
    }
    // Birorta ham savolga javob bermagan (o'yin boshlanmagan, lobbida tugatilgan yoki
    // faqat kuzatib turgan) o'yinchiga XP berilmaydi: aks holda o'z o'yiniga qo'shilib,
    // darhol tugatish orqali cheksiz XP yig'ish mumkin edi
    if (!player.answers?.length) {
      playerXpMap.set(pId, { ...breakdown, total: 0, noAnswers: true });
      continue;
    }
    playerXpMap.set(pId, breakdown);

    grantGameXp({ userId: player.userId, sessionId: sessionIdStr, xp: breakdown.total });
  }
  return playerXpMap;
}

async function endGameLocked(io, sessionId) {
  clearSessionTimers(sessionId);
  sessionReactionsDisabled.delete(String(sessionId));

  const session = await loadSession(sessionId);
  if (!session || session.status === "ended") return null;
  session.status = "ended";
  session.endedAt = new Date();

  const playerXpMap = awardGameXp(session.players, String(sessionId));

  const finalLeaderboard = buildLeaderboard(session.players);
  const questionsReview = buildQuestionsReview(session.quiz);

  // Har bir leaderboard entry ga xpEarned qo'shish
  for (const entry of finalLeaderboard) {
    const xpInfo = playerXpMap.get(entry.id);
    if (xpInfo) {
      entry.xpEarned = xpInfo;
    }
  }

  const endedPayload = {
    leaderboard: finalLeaderboard,
    quizTitle: session.quiz?.title || "Hatify Live",
    questionsReview,
    serverTime: Date.now(),
  };

  // Avval hamma natijani ko'radi, so'ng "ended" bazaga darhol yoziladi (REST orqali
  // natija va "Davom etish" holati to'g'ri ko'rinsin). Keshdagi holat allaqachon "ended".
  emitGameEnded(io, sessionId, session, endedPayload);
  await markLiveSessionDirty(session, { immediate: true });

  return endedPayload;
}

/** Server to'xtashidan oldin keshdagi o'yinlarni bazaga yozadi (server.js). */
export { flushAllLiveSessions };

// ===================== TASHLAB KETILGAN O'YINLARNI YOPISH =====================

/** Shuncha vaqt hech qanday harakat bo'lmagan (yakunlanmagan) o'yin tashlab ketilgan hisoblanadi. */
const SESSION_IDLE_TIMEOUT_MS = 12 * HOUR_MS;
const STALE_SWEEP_INTERVAL_MS = 30 * MINUTE_MS;
/** Server ishga tushgach baza ulanishiga vaqt beriladi. */
const STALE_SWEEP_FIRST_DELAY_MS = MINUTE_MS;
const STALE_SWEEP_BATCH = 100;

async function findStaleSessionIds(cutoff) {
  const docs = await GameSession.find({
    status: { $in: ACTIVE_SESSION_STATUSES },
    updatedAt: { $lt: cutoff },
  })
    .select("_id")
    .limit(STALE_SWEEP_BATCH)
    .lean();
  return docs.map((d) => String(d._id));
}

/** Bir marta tekshiradi va topilgan o'yinlarni odatdagidek yakunlaydi (natija, XP, "game:ended"). */
async function sweepStaleSessions(now = Date.now()) {
  if (!isDbConnected()) return 0;
  const ids = await findStaleSessionIds(
    new Date(now - SESSION_IDLE_TIMEOUT_MS),
  );
  for (const id of ids) {
    await withSessionLock(id, () => endGameLocked(activeIo, id));
  }
  if (ids.length > 0) {
    console.log(`🧹 ${ids.length} ta tashlab ketilgan o'yin avtomatik yopildi`);
  }
  return ids.length;
}

/**
 * Davriy tozalash: profilda "Davom etish" abadiy qolmaydi, PIN'lar bo'shaydi.
 * Server jarayonini ushlab turmaydi (unref).
 */
export function startStaleSessionSweeper() {
  const run = () =>
    sweepStaleSessions().catch((err) =>
      console.error("stale session sweep error:", err),
    );
  const first = setTimeout(run, STALE_SWEEP_FIRST_DELAY_MS);
  const timer = setInterval(run, STALE_SWEEP_INTERVAL_MS);
  first.unref?.();
  timer.unref?.();
}
