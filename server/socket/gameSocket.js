import crypto from "node:crypto";
import GameSession from "../db/Quiz/GameSession.js";
import User from "../db/User/User.js";
import jwt from "jsonwebtoken";
import { isDbConnected } from "../db/db.js";
import {
  findMemoryQuizById,
  findMemorySessionById,
  findMemoryUserById,
  generateMemoryId,
} from "../db/memoryStore.js";
import { JWT_SECRET } from "../config/env.js";
import { extractSocketToken } from "../utils/tokenExtractor.js";
import { sanitizeMediaUrl } from "../utils/safeUrl.js";
import { clampInt as clampNumber } from "../utils/validators.js";

const COUNTDOWN_MS = 3500;
const LOBBY_DISCONNECT_GRACE_MS = 45000;
const QUESTION_TIMER_BUFFER_MS = 250;
const REACTION_FLUSH_INTERVAL_MS = 120;
const MAX_REACTIONS_PER_BATCH = 12;
const MAX_REACTION_QUEUE_SIZE = 36;

// Har bir sessiya uchun timerlar va async qulf (race-condition oldini olish uchun)
let activeIo = null;
const sessionTimers = new Map();
const sessionLocks = new Map();
const sessionReactionsDisabled = new Set();
const reactionQueues = new Map();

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

  io.to(`session:${key}`).emit("receive_reactions_batch", {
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
  return startedAtMs + clampNumber(question?.timeLimit, 5, 120, 20) * 1000;
}

function hasAnsweredQuestion(player, questionIndex) {
  return (player?.answers || []).some((a) => a.questionIndex === questionIndex);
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

function getPlayerRank(players = [], playerId) {
  const sorted = [...players].sort((a, b) => (b.score || 0) - (a.score || 0));
  return sorted.findIndex((p) => p._id?.toString() === String(playerId)) + 1;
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
    bucket.startTimer = setTimeout(() => {
      bucket.startTimer = null;
      withSessionLock(sessionId, () =>
        sendNextQuestionLocked(io, sessionId, 0),
      ).catch((err) => console.error("recovered startTimer error:", err));
    }, Math.max(200, startsAt - now));
  } else if (
    session.status === "question" &&
    session.currentQuestion >= 0 &&
    !bucket.questionTimer
  ) {
    const qIdx = session.currentQuestion;
    const endsAtMs = getQuestionEndsAtMs(session, session.quiz.questions[qIdx], now);
    bucket.questionTimer = setTimeout(() => {
      bucket.questionTimer = null;
      withSessionLock(sessionId, () =>
        showAnswerLocked(io, sessionId, qIdx),
      ).catch((err) => console.error("recovered questionTimer error:", err));
    }, Math.max(0, endsAtMs - now) + QUESTION_TIMER_BUFFER_MS);
  } else {
    pruneTimerBucket(sessionId);
  }
}

function getCreatorId(session) {
  const sessionHost = session?.host?._id || session?.host;
  const quizHost = session?.quiz?.host?._id || session?.quiz?.host;
  return sessionHost?.toString() || quizHost?.toString() || null;
}

function isUserSessionCreator(session, userId) {
  if (!session || !userId) return false;
  const uid = String(userId);
  const sessionHost = (session?.host?._id || session?.host)?.toString();
  if (sessionHost) {
    return sessionHost === uid;
  }
  const quizHost = (session?.quiz?.host?._id || session?.quiz?.host)?.toString();
  return Boolean(quizHost) && quizHost === uid;
}

function isAuthorizedHost(session, socket) {
  return isUserSessionCreator(session, socket?.userId);
}

async function loadSessionWithQuiz(sessionId) {
  if (!sessionId) return null;
  if (isDbConnected()) {
    try {
      return await GameSession.findById(sessionId).populate("quiz");
    } catch {
      return null;
    }
  }
  const memSession = findMemorySessionById(sessionId);
  if (!memSession) return null;
  const quizObj =
    typeof memSession.quiz === "object"
      ? memSession.quiz
      : findMemoryQuizById(memSession.quiz);
  if (!quizObj) return null;
  return {
    ...memSession,
    quiz: quizObj,
    _isMemory: true,
    _rawSession: memSession,
  };
}

async function loadSessionRaw(sessionId) {
  if (!sessionId) return null;
  if (isDbConnected()) {
    try {
      return await GameSession.findById(sessionId);
    } catch {
      return null;
    }
  }
  return findMemorySessionById(sessionId);
}

async function persistSession(session) {
  if (!session) return;
  if (session._isMemory && session._rawSession) {
    Object.assign(session._rawSession, {
      status: session.status,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      currentQuestion: session.currentQuestion,
      countdownEndsAt: session.countdownEndsAt,
      questionStartedAt: session.questionStartedAt,
      questionEndsAt: session.questionEndsAt,
      reactionsEnabled: session.reactionsEnabled,
      isLocked: session.isLocked,
      backgroundTheme: session.backgroundTheme,
      players: session.players,
    });
    return;
  }
  if (typeof session.save === "function") {
    await session.save();
  }
}

function buildLeaderboard(players, includeAnswers = false) {
  return [...(players || [])]
    .sort((a, b) => (b.score || 0) - (a.score || 0))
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
        rank: i + 1,
        id: p._id?.toString(),
        name: p.name,
        score: p.score || 0,
        streak,
        profilePic: p.profilePic || "",
        connected: p.connected !== false,
      };
      if (includeAnswers) {
        entry.answers = p.answers || [];
      }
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
    options: q.options || [],
    correctIndex: q.correctIndex,
    explanation: q.explanation || "",
    points: q.points || 100,
  }));
}

function computeOptionCounts(players, questionIndex, optionsLength) {
  const counts = Array.from({ length: optionsLength }, () => 0);
  for (const p of players || []) {
    const ans = (p.answers || []).find(
      (a) => a.questionIndex === questionIndex,
    );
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

export function initSocketIO(io) {
  activeIo = io;
  io.use((socket, next) => {
    const token = extractSocketToken(socket);
    if (token) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET);
        socket.userId = decoded.userId || decoded.id || decoded._id;
      } catch {
        socket.userId = null;
      }
    }
    next();
  });

  io.on("connection", (socket) => {
    // ===================== HOST ULANISHI =====================
    socket.on("host:join", async ({ sessionId } = {}) => {
      if (!sessionId) {
        socket.emit("host:error", {
          msg: "Sessiya identifikatori topilmadi",
          fatal: true,
        });
        return socket.emit("error", { msg: "Sessiya topilmadi" });
      }

      try {
        await withSessionLock(sessionId, async () => {
          let session = await loadSessionWithQuiz(sessionId);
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
          socket.join(`session:${sessionId}`);

          // Agar savol vaqti tugagan bo'lsa, darhol javob bosqichiga o'tkazamiz
          if (session.status === "question" && session.currentQuestion >= 0) {
            const currentQ = session.quiz.questions[session.currentQuestion];
            if (Date.now() >= getQuestionEndsAtMs(session, currentQ)) {
              clearRoundTimers(sessionId);
              await showAnswerLocked(io, sessionId, session.currentQuestion);
              session = await loadSessionWithQuiz(sessionId);
            }
          }

          ensureRoundTimers(io, session, sessionId);

          const now = Date.now();
          const creatorId = getCreatorId(session);
          const reactionsEnabled = session.reactionsEnabled !== false;
          syncReactionGate(sessionId, reactionsEnabled);

          const baseData = {
            sessionId: String(sessionId),
            pin: session.pin,
            quizTitle: session.quiz.title,
            questionsCount: session.quiz.questions.length,
            status: session.status,
            creatorId,
            hostId: creatorId,
            isCreator: true,
            reactionsEnabled,
            isLocked: Boolean(session.isLocked),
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
            const startsAt = session.countdownEndsAt
              ? new Date(session.countdownEndsAt).getTime()
              : now + 1500;
            baseData.startsAt = startsAt;
            baseData.countdownMs = Math.max(0, startsAt - now);
            baseData.totalQuestions = session.quiz.questions.length;
          } else if (
            session.status === "question" &&
            session.currentQuestion >= 0
          ) {
            const currentQ = session.quiz.questions[session.currentQuestion];
            const startedAtMs = session.questionStartedAt
              ? new Date(session.questionStartedAt).getTime()
              : now;
            const timeLimit = clampNumber(currentQ?.timeLimit, 5, 120, 20);
            const endsAtMs = getQuestionEndsAtMs(session, currentQ, now);
            const timeLeft = Math.max(
              0,
              Math.ceil((endsAtMs - now) / 1000),
            );
            const { answeredCount } = getAnswerProgress(
              session.players,
              session.currentQuestion,
            );

            baseData.currentQuestion = {
              questionIndex: session.currentQuestion,
              totalQuestions: session.quiz.questions.length,
              type: resolveQuestionType(currentQ),
              text: currentQ.text,
              options: currentQ.options,
              timeLimit,
              points: currentQ.points || 100,
              questionStartedAt: startedAtMs,
              questionEndsAt: endsAtMs,
              serverTime: now,
            };
            baseData.questionStartedAt = startedAtMs;
            baseData.questionEndsAt = endsAtMs;
            baseData.timeLeft = timeLeft;
            baseData.answeredCount = answeredCount;
          } else if (
            session.status === "answer" &&
            session.currentQuestion >= 0
          ) {
            const currentQ = session.quiz.questions[session.currentQuestion];
            const allLeaderboard = buildLeaderboard(session.players);

            baseData.currentQuestion = {
              questionIndex: session.currentQuestion,
              totalQuestions: session.quiz.questions.length,
              type: resolveQuestionType(currentQ),
              text: currentQ.text,
              options: currentQ.options,
              timeLimit: currentQ.timeLimit || 20,
              points: currentQ.points || 100,
            };
            baseData.correctIndex = currentQ.correctIndex;
            baseData.explanation = currentQ.explanation || "";
            baseData.leaderboard = allLeaderboard.slice(0, 5);
            baseData.allLeaderboard = allLeaderboard;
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
      } = {}) => {
        if (!sessionId) {
          return socket.emit("player:join:error", {
            msg: "O'yin topilmadi yoki tugagan",
          });
        }

        const effectiveUserId = socket.userId ? String(socket.userId) : null;
        const cleanName =
          typeof name === "string" ? name.trim().slice(0, 30) : "";
        const sanitizedAvatarInput = sanitizeMediaUrl(profilePic, null);

        try {
          await withSessionLock(sessionId, async () => {
            let session = await loadSessionWithQuiz(sessionId);

            if (!session || !session.quiz) {
              return socket.emit("player:join:error", {
                msg: "O'yin topilmadi yoki tugagan",
              });
            }

            // Mavjud o'yinchini aniqlash:
            // Faqat aynan shu sessiyaga tegishli playerId + maxfiy playerToken juftligi orqali!
            // Bir xil ism yoki bir xil akkaunt bilan boshqa qurilma/tabdan kirganda ham
            // ular alohida o'yinchi bo'lib qo'shiladi.
            let player = null;
            if (playerId && playerToken) {
              const candidate = (session.players || []).find(
                (p) => p._id?.toString() === String(playerId),
              );
              if (
                candidate &&
                candidate.playerToken &&
                candidate.playerToken === playerToken
              ) {
                player = candidate;
              }
            }

            if (player) {
              // Kutilayotgan lobby disconnect taymerini bekor qilish
              const pidStr = player._id.toString();
              const bucket = sessionTimers.get(String(sessionId));
              if (bucket?.disconnectTimers.has(pidStr)) {
                clearTimeout(bucket.disconnectTimers.get(pidStr));
                bucket.disconnectTimers.delete(pidStr);
              }

              player.socketId = socket.id;
              player.connected = true;
              player.lastSeenAt = new Date();
              if (sanitizedAvatarInput !== null) {
                player.profilePic = sanitizedAvatarInput;
              }
              await persistSession(session);

              socket.playerId = pidStr;
              socket.sessionId = String(sessionId);
              socket.playerName = player.name;
              socket.role = "player";
              socket.join(`session:${sessionId}`);

              io.to(`session:${sessionId}`).emit("player:new", {
                id: pidStr,
                name: player.name,
                profilePic: player.profilePic || "",
                score: player.score || 0,
                connected: true,
                totalPlayers: session.players.length,
              });

              // Agar savol vaqti tugagan bo'lsa, avtomatik javob holatiga o'tkazish
              if (
                session.status === "question" &&
                session.currentQuestion >= 0
              ) {
                const currentQ =
                  session.quiz.questions[session.currentQuestion];
                if (Date.now() >= getQuestionEndsAtMs(session, currentQ)) {
                  clearRoundTimers(sessionId);
                  await showAnswerLocked(
                    io,
                    sessionId,
                    session.currentQuestion,
                  );
                  session = await loadSessionWithQuiz(sessionId);
                  player = (session.players || []).find(
                    (p) => p._id?.toString() === pidStr,
                  );
                }
              }

              ensureRoundTimers(io, session, sessionId);

              const now = Date.now();
              const myAnswer =
                session.currentQuestion >= 0
                  ? (player?.answers || []).find(
                      (a) => a.questionIndex === session.currentQuestion,
                    )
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
                myAnswerHistory: player.answers || [],
                serverTime: now,
              };

              if (session.status === "active") {
                const startsAt = session.countdownEndsAt
                  ? new Date(session.countdownEndsAt).getTime()
                  : now + 1500;
                responseData.startsAt = startsAt;
                responseData.countdownMs = Math.max(0, startsAt - now);
                responseData.totalQuestions = session.quiz.questions.length;
              } else if (
                session.status === "question" &&
                session.currentQuestion >= 0
              ) {
                const currentQ =
                  session.quiz.questions[session.currentQuestion];
                const startedAtMs = session.questionStartedAt
                  ? new Date(session.questionStartedAt).getTime()
                  : now;
                const timeLimit = clampNumber(currentQ?.timeLimit, 5, 120, 20);
                const endsAtMs = getQuestionEndsAtMs(session, currentQ, now);
                const timeLeft = Math.max(
                  0,
                  Math.ceil((endsAtMs - now) / 1000),
                );

                responseData.currentQuestion = {
                  questionIndex: session.currentQuestion,
                  totalQuestions: session.quiz.questions.length,
                  type: resolveQuestionType(currentQ),
                  text: currentQ.text,
                  options: currentQ.options,
                  timeLimit,
                  points: currentQ.points || 100,
                  questionStartedAt: startedAtMs,
                  questionEndsAt: endsAtMs,
                  serverTime: now,
                };
                responseData.timeLeft = timeLeft;
                responseData.questionStartedAt = startedAtMs;
                responseData.questionEndsAt = endsAtMs;
                responseData.hasAnswered = !!myAnswer;
                responseData.chosenIndex = myAnswer
                  ? myAnswer.chosenIndex
                  : null;
                responseData.myAnswer = myAnswer
                  ? {
                      questionIndex: session.currentQuestion,
                      isCorrect: myAnswer.isCorrect,
                      pointsEarned: myAnswer.pointsEarned,
                      score: player.score || 0,
                    }
                  : null;
              } else if (
                session.status === "answer" &&
                session.currentQuestion >= 0
              ) {
                const currentQ =
                  session.quiz.questions[session.currentQuestion];
                const allLeaderboard = buildLeaderboard(session.players);
                const myRank =
                  allLeaderboard.findIndex((p) => p.id === pidStr) + 1;

                responseData.currentQuestion = {
                  questionIndex: session.currentQuestion,
                  totalQuestions: session.quiz.questions.length,
                  type: resolveQuestionType(currentQ),
                  text: currentQ.text,
                  options: currentQ.options,
                  timeLimit: currentQ.timeLimit || 20,
                  points: currentQ.points || 100,
                };
                responseData.correctIndex = currentQ.correctIndex;
                responseData.myAnswer = myAnswer
                  ? {
                      isCorrect: myAnswer.isCorrect,
                      pointsEarned: myAnswer.pointsEarned,
                      score: player.score || 0,
                    }
                  : { isCorrect: false, pointsEarned: 0, noAnswer: true };
                responseData.leaderboard = allLeaderboard.slice(0, 5);
                responseData.allLeaderboard = allLeaderboard;
                responseData.myRank = myRank;
                responseData.totalPlayers = session.players.length;
              } else if (session.status === "ended") {
                const finalLeaderboard = buildLeaderboard(session.players);
                const myRank =
                  finalLeaderboard.findIndex((p) => p.id === pidStr) + 1;

                responseData.status = "ended";
                responseData.leaderboard = finalLeaderboard;
                responseData.allLeaderboard = finalLeaderboard;
                responseData.myRank = myRank;
                responseData.questionsReview = buildQuestionsReview(
                  session.quiz,
                );
              }

              socket.emit("player:joined", responseData);
              return;
            }

            // Yangi o'yinchi: faqat waiting holatida qo'shiladi
            if (session.status === "ended") {
              return socket.emit("player:join:error", {
                msg: "Bu o'yin allaqachon yakunlangan!",
              });
            }
            if (session.status !== "waiting") {
              return socket.emit("player:join:error", {
                msg: "O'yin allaqachon boshlangan!",
              });
            }
            if (session.isLocked) {
              return socket.emit("player:join:error", {
                msg: "Xona boshlovchi tomonidan qulflangan!",
              });
            }

            if (!cleanName) {
              return socket.emit("player:join:error", {
                msg: "Iltimos, ismingizni kiriting!",
              });
            }

            const generatedPlayerToken = generatePlayerToken();
            const newPlayer = {
              _id: session._isMemory ? generateMemoryId() : undefined,
              socketId: socket.id,
              userId: effectiveUserId,
              playerToken: generatedPlayerToken,
              name: cleanName,
              profilePic: sanitizedAvatarInput ?? "",
              score: 0,
              streak: 0,
              connected: true,
              lastSeenAt: new Date(),
              answers: [],
            };

            session.players.push(newPlayer);
            await persistSession(session);

            const savedPlayer = session.players[session.players.length - 1];
            const savedPid = savedPlayer._id.toString();

            socket.playerId = savedPid;
            socket.sessionId = String(sessionId);
            socket.playerName = savedPlayer.name;
            socket.role = "player";
            socket.join(`session:${sessionId}`);

            const reactionsEnabled = session.reactionsEnabled !== false;
            syncReactionGate(sessionId, reactionsEnabled);

            socket.emit("player:joined", {
              playerId: savedPid,
              playerToken: savedPlayer.playerToken || generatedPlayerToken,
              name: savedPlayer.name,
              score: 0,
              profilePic: savedPlayer.profilePic,
              status: "lobby",
              quizTitle: session.quiz?.title,
              reactionsEnabled,
              isLocked: Boolean(session.isLocked),
              myAnswerHistory: [],
              serverTime: Date.now(),
            });

            io.to(`session:${sessionId}`).emit("player:new", {
              id: savedPid,
              name: savedPlayer.name,
              profilePic: savedPlayer.profilePic,
              score: 0,
              connected: true,
              totalPlayers: session.players.length,
            });
          });
        } catch (err) {
          console.error("player:join error:", err);
          socket.emit("player:join:error", { msg: "Server xatosi" });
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
            const session = await loadSessionRaw(sId);
            if (!session || session.status === "ended") return;

            const player = (session.players || []).find(
              (p) => p._id?.toString() === String(pId),
            );
            if (!player) return;

            const safePic = sanitizeMediaUrl(profilePic, null);
            if (safePic === null) return;

            player.profilePic = safePic;
            await persistSession(session);

            io.to(`session:${sId}`).emit("player:avatar:updated", {
              playerId: String(pId),
              profilePic: safePic,
            });
          });
        } catch (err) {
          console.error("player:update-avatar error:", err);
        }
      },
    );

    // ===================== ISMNI YANGILASH =====================
    socket.on("player:update-name", async ({ sessionId, name } = {}) => {
      const joined = getJoinedPlayer(socket, sessionId);
      const newName = typeof name === "string" ? name.trim().slice(0, 30) : "";
      if (!joined || !newName) return;
      const { sId, pId } = joined;

      try {
        await withSessionLock(sId, async () => {
          const session = await loadSessionRaw(sId);
          if (!session || session.status === "ended") return;

          const player = (session.players || []).find(
            (p) => p._id?.toString() === String(pId),
          );
          if (!player) return;

          player.name = newName;
          await persistSession(session);
          socket.playerName = newName;

          io.to(`session:${sId}`).emit("player:name:updated", {
            playerId: String(pId),
            name: newName,
          });
        });
      } catch (err) {
        console.error("player:update-name error:", err);
      }
    });

    // ===================== REAKSIYA YUBORISH =====================
    socket.on("send_reaction", ({ emoji, sessionId } = {}) => {
      try {
        // Faqat sessiyaga qo'shilgan (host yoki o'yinchi) socketlar reaksiya yubora oladi
        const sId = socket.sessionId || "";
        if (!sId || (sessionId && String(sessionId) !== sId)) return;
        if (typeof emoji !== "string" || !emoji.trim()) return;
        if (emoji.length > 16) return;
        if (sessionReactionsDisabled.has(sId)) return;

        // Har bir socket uchun oddiy spam cheklovi (3.5 soniyada max 4 ta)
        const now = Date.now();
        socket._reactionTimestamps = (socket._reactionTimestamps || []).filter(
          (t) => now - t < 3500,
        );
        if (socket._reactionTimestamps.length >= 4) return;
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
    socket.on("host:start", async ({ sessionId } = {}) => {
      if (!sessionId) return;
      try {
        await withSessionLock(sessionId, async () => {
          const session = await loadSessionWithQuiz(sessionId);
          if (!session || !session.quiz) return;
          if (!isAuthorizedHost(session, socket)) {
            return socket.emit("error", {
              msg: "Faqat o'yinni yaratgan boshlovchi o'yinni boshlashi mumkin!",
            });
          }
          if (session.status !== "waiting") return;
          if (!session.players || session.players.length === 0) {
            return socket.emit("error", {
              msg: "O'yinni boshlash uchun kamida 1 ta o'yinchi kerak!",
            });
          }

          clearRoundTimers(sessionId);

          session.status = "active";
          session.startedAt = new Date();
          session.currentQuestion = -1;
          const emitNow = Date.now();
          const countdownEndsAt = emitNow + COUNTDOWN_MS;
          session.countdownEndsAt = new Date(countdownEndsAt);
          await persistSession(session);

          const postSaveNow = Date.now();
          const finalStartsAt = Math.max(countdownEndsAt, postSaveNow + COUNTDOWN_MS - 300);

          io.to(`session:${sessionId}`).emit("game:started", {
            totalQuestions: session.quiz.questions.length,
            countdownMs: Math.max(500, finalStartsAt - postSaveNow),
            startsAt: finalStartsAt,
            serverTime: postSaveNow,
          });

          const triggerDelayMs = Math.max(200, finalStartsAt - Date.now() - 250);
          const bucket = getTimerBucket(sessionId);
          bucket.startTimer = setTimeout(() => {
            withSessionLock(sessionId, () =>
              sendNextQuestionLocked(io, sessionId, 0),
            ).catch((err) => {
              console.error("startTimer error:", err);
              io.to(`session:${sessionId}`).emit("error", {
                msg: "Savolni yuklashda xatolik yuz berdi",
              });
            });
          }, triggerDelayMs);
        });
      } catch (err) {
        console.error("host:start error:", err);
      }
    });

    // ===================== JAVOB YUBORISH (O'YINCHI) =====================
    socket.on(
      "player:answer",
      async ({ sessionId, questionIndex, chosenIndex } = {}) => {
        const joined = getJoinedPlayer(socket, sessionId);
        if (!joined) {
          return socket.emit("player:answer:error", {
            questionIndex,
            msg: "Avval o'yinga qo'shiling",
          });
        }
        const { sId, pId } = joined;

        try {
          await withSessionLock(sId, async () => {
            const session = await loadSessionWithQuiz(sId);
            if (!session || !session.quiz) {
              return socket.emit("player:answer:error", {
                questionIndex,
                msg: "O'yin sessiyasi topilmadi",
              });
            }

            if (
              session.status !== "question" ||
              session.currentQuestion !== questionIndex
            ) {
              return socket.emit("player:answer:error", {
                questionIndex,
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
                msg: "Noto'g'ri javob varianti",
              });
            }

            const player = (session.players || []).find(
              (p) => p._id?.toString() === String(pId),
            );
            if (!player) {
              return socket.emit("player:answer:error", {
                questionIndex,
                msg: "O'yinchi topilmadi",
              });
            }

            // Agar shu savolga allaqachon javob berilgan bo'lsa — idempotent javob qaytaramiz
            const existingAns = (player.answers || []).find(
              (a) => a.questionIndex === questionIndex,
            );
            if (existingAns) {
              return socket.emit("player:answer:ok", {
                questionIndex,
                isCorrect: existingAns.isCorrect,
                pointsEarned: existingAns.pointsEarned,
                rank: getPlayerRank(session.players, pId),
                totalPlayers: session.players.length,
                score: player.score || 0,
              });
            }

            const now = Date.now();
            const startedAtMs = session.questionStartedAt
              ? new Date(session.questionStartedAt).getTime()
              : now;
            const timeLimitSec = clampNumber(question.timeLimit, 5, 120, 20);
            const timeLimitMs = timeLimitSec * 1000;
            const timeMs = Math.max(0, now - startedAtMs);

            if (timeMs > timeLimitMs + 2000) {
              socket.emit("player:answer:error", {
                questionIndex,
                msg: "Vaqt tugadi!",
              });
              clearRoundTimers(sId);
              await showAnswerLocked(io, sId, questionIndex);
              return;
            }

            const isCorrect = chosenIndex === question.correctIndex;
            const basePoints = clampNumber(question.points, 50, 1000, 100);
            const timeFactor = Math.max(0, 1 - timeMs / timeLimitMs);
            const pointsEarned = isCorrect
              ? Math.round(basePoints * (1 + 5 * timeFactor))
              : 0;

            if (isCorrect) {
              player.streak = (player.streak || 0) + 1;
            } else {
              player.streak = 0;
            }

            player.connected = true;
            player.lastSeenAt = new Date(now);
            player.answers.push({
              questionIndex,
              chosenIndex,
              isCorrect,
              timeMs,
              pointsEarned,
              streak: player.streak,
            });
            player.score = (player.score || 0) + pointsEarned;
            await persistSession(session);

            socket.emit("player:answer:ok", {
              questionIndex,
              isCorrect,
              pointsEarned,
              rank: getPlayerRank(session.players, pId),
              totalPlayers: session.players.length,
              score: player.score,
            });

            const { answeredCount, connectedCount, allConnectedAnswered } =
              getAnswerProgress(session.players, questionIndex);

            io.to(`session:${sId}`).emit("answer:progress", {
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
    socket.on("host:next", async ({ sessionId } = {}) => {
      if (!sessionId) return;
      try {
        await withSessionLock(sessionId, async () => {
          const session = await loadSessionWithQuiz(sessionId);
          if (!session || !session.quiz) return;
          if (!isAuthorizedHost(session, socket)) {
            return socket.emit("error", {
              msg: "Faqat boshlovchi keyingi savolga o'tishi mumkin!",
            });
          }

          if (session.status === "answer") {
            const nextIndex = session.currentQuestion + 1;
            if (nextIndex < session.quiz.questions.length) {
              await sendNextQuestionLocked(io, sessionId, nextIndex);
            } else {
              await endGameLocked(io, sessionId);
            }
          }
        });
      } catch (err) {
        console.error("host:next error:", err);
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
        socket.join(`session:${sId}`);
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
            const session = await loadSessionWithQuiz(sId);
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

            socket.join(`session:${sId}`);
            const nextValue =
              typeof enabled === "boolean"
                ? enabled
                : session.reactionsEnabled === false;
            session.reactionsEnabled = nextValue;
            syncReactionGate(sId, nextValue);
            await persistSession(session);

            io.to(`session:${sId}`).emit("session:reactions-toggled", {
              reactionsEnabled: nextValue,
            });
            callback?.({ ok: true, reactionsEnabled: nextValue });
          });
        } catch (err) {
          console.error("host:toggle-reactions error:", err);
          callback?.({ ok: false, msg: "Reaksiyalarni o'zgartirishda xatolik" });
        }
      },
    );

    // ===================== XONANI QULFLASH (HOST) =====================
    socket.on("host:toggle-lock", async ({ sessionId, locked } = {}) => {
      const sId = sessionId || socket.sessionId;
      if (!sId) return;
      try {
        await withSessionLock(sId, async () => {
          const session = await loadSessionWithQuiz(sId);
          if (!session || session.status === "ended") return;
          if (!isAuthorizedHost(session, socket)) {
            return socket.emit("error", {
              msg: "Faqat boshlovchi xonani qulflay oladi!",
            });
          }

          const nextLocked =
            typeof locked === "boolean" ? locked : !session.isLocked;
          session.isLocked = nextLocked;
          await persistSession(session);

          io.to(`session:${sId}`).emit("session:lock-toggled", {
            isLocked: nextLocked,
          });
        });
      } catch (err) {
        console.error("host:toggle-lock error:", err);
      }
    });

    // ===================== ORQA FON MAVZUSINI SAQLASH (HOST) =====================
    socket.on("host:set-background", async ({ sessionId, backgroundTheme } = {}) => {
      const sId = sessionId || socket.sessionId;
      if (!sId || typeof backgroundTheme !== "string") return;
      try {
        await withSessionLock(sId, async () => {
          const session = await loadSessionWithQuiz(sId);
          if (!session || session.status === "ended") return;
          if (!isAuthorizedHost(session, socket)) return;

          session.backgroundTheme = backgroundTheme.trim().slice(0, 40) || "default";
          await persistSession(session);
        });
      } catch (err) {
        console.error("host:set-background error:", err);
      }
    });

    // ===================== ULANISH UZILDI =====================
    socket.on("disconnect", () => {
      if (socket.role !== "player" || !socket.sessionId || !socket.playerId) {
        return;
      }

      const sId = socket.sessionId;
      const pId = socket.playerId;
      const disconnectedSocketId = socket.id;

      const bucket = getTimerBucket(sId);
      if (bucket.disconnectTimers.has(pId)) {
        clearTimeout(bucket.disconnectTimers.get(pId));
      }

      const timer = setTimeout(() => {
        bucket.disconnectTimers.delete(pId);
        pruneTimerBucket(sId);
        withSessionLock(sId, async () => {
          const session = await loadSessionWithQuiz(sId);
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

          if (session.status === "waiting") {
            session.players.splice(idx, 1);
            await persistSession(session);
            io.to(`session:${sId}`).emit("player:left", {
              playerId: pId,
              totalPlayers: session.players.length,
            });
          } else {
            player.connected = false;
            await persistSession(session);

            if (
              session.status === "question" &&
              session.currentQuestion >= 0
            ) {
              const qIdx = session.currentQuestion;
              const { answeredCount, connectedCount, allConnectedAnswered } =
                getAnswerProgress(session.players, qIdx);

              io.to(`session:${sId}`).emit("answer:progress", {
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
        }).catch((err) => console.error("disconnect cleanup error:", err));
      }, LOBBY_DISCONNECT_GRACE_MS);

      bucket.disconnectTimers.set(pId, timer);
    });
  });
}

// ===================== QULFLANGAN YORDAMCHI FUNKSIYALAR =====================

async function sendNextQuestionLocked(io, sessionId, forceIndex) {
  const session = await loadSessionWithQuiz(sessionId);
  if (!session || !session.quiz || session.status === "ended") return;

  const quiz = session.quiz;
  const nextIndex =
    forceIndex !== undefined ? forceIndex : session.currentQuestion + 1;

  if (nextIndex >= quiz.questions.length) {
    return endGameLocked(io, sessionId);
  }

  clearRoundTimers(sessionId);

  const question = quiz.questions[nextIndex];
  const timeLimit = clampNumber(question?.timeLimit, 5, 120, 20);
  const points = clampNumber(question?.points, 50, 1000, 100);
  const now = Date.now();
  const questionEndsAt = now + timeLimit * 1000;

  session.currentQuestion = nextIndex;
  session.status = "question";
  session.questionStartedAt = new Date(now);
  session.questionEndsAt = new Date(questionEndsAt);
  await persistSession(session);

  io.to(`session:${sessionId}`).emit("question:start", {
    questionIndex: nextIndex,
    totalQuestions: quiz.questions.length,
    type: resolveQuestionType(question),
    text: question.text,
    options: question.options,
    timeLimit,
    points,
    questionStartedAt: now,
    questionEndsAt,
    serverTime: now,
  });

  const bucket = getTimerBucket(sessionId);
  bucket.questionTimer = setTimeout(() => {
    withSessionLock(sessionId, () =>
      showAnswerLocked(io, sessionId, nextIndex),
    ).catch((err) => console.error("questionTimer error:", err));
  }, timeLimit * 1000 + QUESTION_TIMER_BUFFER_MS);
}

async function showAnswerLocked(io, sessionId, questionIndex) {
  const session = await loadSessionWithQuiz(sessionId);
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
  for (const p of session.players || []) {
    const hasAnswered = (p.answers || []).some(
      (a) => a.questionIndex === questionIndex,
    );
    if (!hasAnswered) {
      p.streak = 0;
    }
  }
  await persistSession(session);

  const allLeaderboard = buildLeaderboard(session.players);
  const leaderboard = allLeaderboard.slice(0, 5);
  const optionCounts = computeOptionCounts(
    session.players,
    questionIndex,
    question.options?.length || 0,
  );

  io.to(`session:${sessionId}`).emit("question:ended", {
    questionIndex,
    correctIndex: question.correctIndex,
    explanation: question.explanation || "",
    leaderboard,
    allLeaderboard,
    totalPlayers: session.players.length,
    optionCounts,
    serverTime: Date.now(),
  });
}

export async function endGameByHost(sessionId, userId, targetSocket = null) {
  if (!sessionId) {
    return { ok: false, status: 400, msg: "Sessiya identifikatori topilmadi" };
  }

  return withSessionLock(sessionId, async () => {
    let session = await loadSessionWithQuiz(sessionId);
    if (!session) {
      session = await loadSessionRaw(sessionId);
    }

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
      const finalLeaderboard = buildLeaderboard(session.players, true);
      const questionsReview = buildQuestionsReview(session.quiz);
      const payload = {
        leaderboard: finalLeaderboard,
        quizTitle: session.quiz?.title || "Hatify Live",
        questionsReview,
        serverTime: Date.now(),
      };
      if (targetSocket) {
        targetSocket.emit("game:ended", payload);
      } else if (activeIo) {
        activeIo.to(`session:${sessionId}`).emit("game:ended", payload);
      }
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

async function endGameLocked(io, sessionId) {
  clearSessionTimers(sessionId);
  sessionReactionsDisabled.delete(String(sessionId));

  let session;
  if (isDbConnected()) {
    session = await GameSession.findOneAndUpdate(
      { _id: sessionId, status: { $ne: "ended" } },
      { status: "ended", endedAt: new Date() },
      { returnDocument: "after" },
    ).populate("quiz");
  } else {
    let loaded = await loadSessionWithQuiz(sessionId);
    if (!loaded) {
      const rawMem = findMemorySessionById(sessionId);
      if (rawMem) {
        loaded = {
          ...rawMem,
          quiz: null,
          _isMemory: true,
          _rawSession: rawMem,
        };
      }
    }
    if (loaded && loaded.status !== "ended") {
      loaded.status = "ended";
      loaded.endedAt = new Date();
      await persistSession(loaded);
      session = loaded;
    }
  }
  if (!session) return null;

  // --- XP TIZIMI ---
  // Avval leaderboard quramiz (rank aniqlash uchun)
  const sortedPlayers = [...(session.players || [])]
    .sort((a, b) => (b.score || 0) - (a.score || 0));

  // Har bir o'yinchi uchun XP hisoblash
  const MAX_XP_PER_GAME = 200;
  const PARTICIPATION_XP = 10;
  const RANK_BONUS = { 1: 20, 2: 10 };
  const SCORE_XP_PERCENT = 0.03; // Ball ning 3% i

  // Anti-farm: sessiya ID bo'yicha takroriy XP olishdan himoya
  const sessionIdStr = String(sessionId);

  // Har bir o'yinchi uchun XP va leaderboard tayyorlash
  const playerXpMap = new Map(); // playerId -> { xpEarned, breakdown }

  for (let i = 0; i < sortedPlayers.length; i++) {
    const player = sortedPlayers[i];
    const rank = i + 1;
    const scoreXp = Math.floor((player.score || 0) * SCORE_XP_PERCENT);
    const rankBonus = RANK_BONUS[rank] || 0;
    let totalXp = PARTICIPATION_XP + scoreXp + rankBonus;
    totalXp = Math.min(totalXp, MAX_XP_PER_GAME);

    const breakdown = {
      participation: PARTICIPATION_XP,
      scoreXp,
      rankBonus,
      total: totalXp,
    };

    const pId = (player._id || player.id || "").toString();
    playerXpMap.set(pId, breakdown);

    if (!player.userId) continue;

    // Anti-farm: foydalanuvchining oxirgi XP olgan sessiyalarini tekshirish
    try {
      if (isDbConnected()) {
        const user = await User.findById(player.userId);
        if (user) {
          const recentSessions = user.recentQuizSessions || [];
          if (recentSessions.includes(sessionIdStr)) {
            playerXpMap.set(pId, { ...breakdown, total: 0, duplicate: true });
          } else {
            // Oxirgi 50 ta sessiyani saqlash (anti-farm)
            const updated = [sessionIdStr, ...recentSessions].slice(0, 50);
            await User.findByIdAndUpdate(player.userId, {
              $inc: { xp: totalXp, solvedQuizzes: 1 },
              $set: { recentQuizSessions: updated },
            });
          }
        }
      } else {
        const memUser = findMemoryUserById(player.userId);
        if (memUser) {
          if (!memUser.recentQuizSessions) memUser.recentQuizSessions = [];
          if (memUser.recentQuizSessions.includes(sessionIdStr)) {
            playerXpMap.set(pId, { ...breakdown, total: 0, duplicate: true });
          } else {
            memUser.recentQuizSessions = [sessionIdStr, ...memUser.recentQuizSessions].slice(0, 50);
            memUser.xp = (memUser.xp || 0) + totalXp;
            memUser.solvedQuizzes = (memUser.solvedQuizzes || 0) + 1;
          }
        }
      }
    } catch (err) {
      console.error("XP qo'shishda xatolik:", err);
    }
  }

  const finalLeaderboard = buildLeaderboard(session.players, true);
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

  if (io) {
    io.to(`session:${sessionId}`).emit("game:ended", endedPayload);
  }

  return endedPayload;
}
