import crypto from "node:crypto";
import QuizGame from "../db/Quiz/QuizGame.js";
import GameSession from "../db/Quiz/GameSession.js";
import { isDbConnected } from "../db/db.js";
import {
  createMemoryGameSession,
  createMemoryQuiz,
  deleteMemoryQuizByIdAndHost,
  endMemorySessionsForHost,
  findActiveMemorySessionForHost,
  listActiveMemorySessionIdsForHost,
  findMemoryQuizById,
  findMemoryQuizByIdAndHost,
  findMemoryQuizzesByHost,
  findMemorySessionById,
  findMemorySessionByPin,
  findMemoryUserById,
  listPublicMemoryQuizzes,
  toggleMemoryQuizVisibility,
  updateMemoryQuizByIdAndHost,
} from "../db/memoryStore.js";
import {
  clearSessionTimers,
  endGameByHost,
  isUserInSession,
  linkNextGameSession,
} from "../socket/gameSocket.js";
import { findBombRoomByPin } from "../socket/bombSocket.js";
import { resolveUserIdFromToken } from "../middleware/authMiddleware.js";
import { extractRequestToken } from "../utils/tokenExtractor.js";
import { discardLiveSession, peekLiveSession } from "../socket/liveSessionStore.js";
import { escapeRegex, isValidObjectId } from "../utils/validators.js";
import {
  clampQuestionPoints,
  clampTimeLimitSec,
  deriveGameMode,
} from "../utils/quizRules.js";
import { buildQuizAuthor } from "../utils/userFormat.js";
import { buildQuizSnapshot } from "../utils/quizSnapshot.js";
import { createMicroCache } from "../utils/microCache.js";
import {
  ACTIVE_SESSION_STATUSES,
  QUIZ_GAME_MODES,
} from "../config/constants.js";

const QUIZ_NOT_FOUND = "Viktorina topilmadi";
const SESSION_NOT_FOUND = "Sessiya topilmadi";
const SERVER_ERROR = "Server xatosi";
const PIN_NOT_FOUND = "Bunday PIN topilmadi yoki o'yin tugagan";
const PUBLIC_QUIZZES_LIMIT = 80;
const PIN_CREATE_ATTEMPTS = 6;
const MEMORY_PIN_ATTEMPTS = 20;
const PIN_RE = /^\d{6}$/;

/**
 * Ommaviy sahifa ro'yxati hamma uchun bir xil: har bir ochilishda baza qayta saralamasin.
 * Viktorina yaratilganda/o'zgarganda kesh darhol tozalanadi (bitta server jarayoni).
 */
const publicQuizzesCache = createMicroCache({ ttlMs: 20 * 1000, maxEntries: 300 });
const invalidatePublicQuizzes = () => publicQuizzesCache.clear();

// 6 raqamli noyob PIN yaratish (kriptografik tasodifiy — taxmin qilib bo'lmaydi)
export function generatePin() {
  return String(crypto.randomInt(100000, 1000000));
}

/** Ikkala savol turi uchun umumiy maydonlar: vaqt, ball va izoh. */
function normalizeQuestionMeta(q) {
  return {
    timeLimit: clampTimeLimitSec(q.timeLimit),
    points: clampQuestionPoints(q.points),
    explanation:
      typeof q.explanation === "string" ? q.explanation.trim().slice(0, 500) : "",
  };
}

/** Variant matnining eng uzun qiymati (oddiy va To'g'ri/Noto'g'ri savollar uchun bir xil). */
const MAX_OPTION_LENGTH = 200;

function normalizeAndValidateQuizPayload(body = {}) {
  const { title, description, questions, isPublic } = body;

  if (
    typeof title !== "string" ||
    !title.trim() ||
    !Array.isArray(questions) ||
    questions.length < 5 ||
    questions.length > 25
  ) {
    return {
      error: "Sarlavha kiritilishi va 5-25 ta savol bo'lishi shart",
    };
  }

  const normalizedQuestions = [];
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!q || typeof q.text !== "string" || !q.text.trim()) {
      return { error: `${i + 1}-savol matni bo'sh bo'lishi mumkin emas` };
    }

    const qType = q.type === "true_false" ? "true_false" : "quiz";

    if (qType === "true_false") {
      const rawOpts = Array.isArray(q.options) ? q.options : [];
      const optTrue =
        typeof rawOpts[0] === "string" && rawOpts[0].trim()
          ? rawOpts[0].trim().slice(0, MAX_OPTION_LENGTH)
          : "To'g'ri";
      const optFalse =
        typeof rawOpts[1] === "string" && rawOpts[1].trim()
          ? rawOpts[1].trim().slice(0, MAX_OPTION_LENGTH)
          : "Noto'g'ri";

      const rawCorrect = Number(q.correctIndex);
      if (rawCorrect !== 0 && rawCorrect !== 1) {
        return { error: `${i + 1}-savolda To'g'ri yoki Noto'g'ri tanlanmagan` };
      }

      normalizedQuestions.push({
        type: "true_false",
        text: q.text.trim().slice(0, 500),
        options: [optTrue, optFalse],
        correctIndex: rawCorrect,
        ...normalizeQuestionMeta(q),
      });
      continue;
    }

    if (!Array.isArray(q.options)) {
      return { error: `${i + 1}-savol variantlari noto'g'ri formatda` };
    }

    const rawOptions = q.options.map((opt) =>
      typeof opt === "string" ? opt.trim() : String(opt ?? "").trim(),
    );
    const nonEmptyEntries = rawOptions
      .map((opt, idx) => ({ opt, idx }))
      .filter((entry) => entry.opt !== "");

    if (nonEmptyEntries.length < 2 || nonEmptyEntries.length > 4) {
      return {
        error: `${i + 1}-savolda 2 tadan 4 tagacha to'ldirilgan variant bo'lishi kerak`,
      };
    }

    const rawCorrect = Number(q.correctIndex);
    if (!Number.isInteger(rawCorrect)) {
      return { error: `${i + 1}-savolda to'g'ri javob tanlanmagan` };
    }

    // To'g'ri javob bo'sh variantga ishora qilsa xato qaytariladi. Avval u jimgina
    // boshqa (shu tartib raqamli to'ldirilgan) variantga ko'chirilardi — natijada
    // noto'g'ri variant "to'g'ri javob" bo'lib saqlanardi.
    const mappedCorrectIndex = nonEmptyEntries.findIndex(
      (entry) => entry.idx === rawCorrect,
    );
    if (mappedCorrectIndex === -1) {
      return {
        error: `${i + 1}-savolda to'g'ri javob sifatida bo'sh variant belgilangan`,
      };
    }

    normalizedQuestions.push({
      type: "quiz",
      text: q.text.trim().slice(0, 500),
      options: nonEmptyEntries.map((entry) => entry.opt.slice(0, MAX_OPTION_LENGTH)),
      correctIndex: mappedCorrectIndex,
      ...normalizeQuestionMeta(q),
    });
  }

  const normalizedPayload = {
    title: title.trim().slice(0, 100),
    description:
      typeof description === "string" ? description.trim().slice(0, 500) : "",
    gameMode: deriveGameMode(normalizedQuestions),
    questionCount: normalizedQuestions.length,
    questions: normalizedQuestions,
  };
  if (typeof isPublic === "boolean") {
    normalizedPayload.isPublic = isPublic;
  }

  return {
    data: normalizedPayload,
  };
}

// ===================== QUIZ GAME CRUD =====================

// Yangi viktorina yaratish
export async function createQuizGame(req, res) {
  try {
    const { error, data } = normalizeAndValidateQuizPayload(req.body);
    if (error) {
      return res.status(400).json({ error });
    }

    const quiz = isDbConnected()
      ? await QuizGame.create({
          host: req.user._id,
          ...data,
        })
      : createMemoryQuiz({
          host: req.user._id,
          ...data,
        });

    invalidatePublicQuizzes();
    res.status(201).json({ success: true, quiz });
  } catch (err) {
    console.error("createQuizGame error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

// Foydalanuvchining barcha viktorinalari
export async function getMyQuizGames(req, res) {
  try {
    const games = isDbConnected()
      ? await QuizGame.find({ host: req.user._id })
          .sort({ createdAt: -1 })
          .select("-questions")
      : findMemoryQuizzesByHost(req.user._id);
    res.json({ games });
  } catch (err) {
    console.error("getMyQuizGames error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

// Bitta viktorina (savollar bilan) - faqat host uchun
export async function getQuizGameById(req, res) {
  try {
    const dbOnline = isDbConnected();
    if (dbOnline && !isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: QUIZ_NOT_FOUND });
    }
    const quiz = dbOnline
      ? await QuizGame.findOne({
          _id: req.params.id,
          host: req.user._id,
        })
      : findMemoryQuizByIdAndHost(req.params.id, req.user._id);
    if (!quiz) return res.status(404).json({ error: QUIZ_NOT_FOUND });
    res.json({ quiz });
  } catch (err) {
    console.error("getQuizGameById error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

// Viktorinani yangilash
export async function updateQuizGame(req, res) {
  try {
    const dbOnline = isDbConnected();
    if (dbOnline && !isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: QUIZ_NOT_FOUND });
    }
    const { error, data } = normalizeAndValidateQuizPayload(req.body);
    if (error) {
      return res.status(400).json({ error });
    }

    const quiz = dbOnline
      ? await QuizGame.findOneAndUpdate(
          { _id: req.params.id, host: req.user._id },
          data,
          { returnDocument: "after", runValidators: true },
        )
      : updateMemoryQuizByIdAndHost(req.params.id, req.user._id, data);
    if (!quiz) return res.status(404).json({ error: QUIZ_NOT_FOUND });
    invalidatePublicQuizzes();
    res.json({ success: true, quiz });
  } catch (err) {
    console.error("updateQuizGame error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

// Viktorinani o'chirish
export async function deleteQuizGame(req, res) {
  try {
    const dbOnline = isDbConnected();
    if (dbOnline && !isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: QUIZ_NOT_FOUND });
    }
    const quiz = dbOnline
      ? await QuizGame.findOneAndDelete({
          _id: req.params.id,
          host: req.user._id,
        })
      : deleteMemoryQuizByIdAndHost(req.params.id, req.user._id);
    if (!quiz) return res.status(404).json({ error: QUIZ_NOT_FOUND });
    invalidatePublicQuizzes();
    res.json({ success: true });
  } catch (err) {
    console.error("deleteQuizGame error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

// Viktorinaning ommaviylik holatini o'zgartirish (Ommaviy / Shaxsiy)
export async function toggleQuizVisibility(req, res) {
  try {
    const dbOnline = isDbConnected();
    if (dbOnline && !isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: QUIZ_NOT_FOUND });
    }

    const requestedPublic =
      typeof req.body?.isPublic === "boolean" ? req.body.isPublic : undefined;

    if (dbOnline) {
      const existing = await QuizGame.findOne({
        _id: req.params.id,
        host: req.user._id,
      }).select("_id isPublic");
      if (!existing) {
        return res.status(404).json({ error: QUIZ_NOT_FOUND });
      }
      const nextPublic =
        requestedPublic !== undefined
          ? requestedPublic
          : existing.isPublic === false;
      const updated = await QuizGame.findOneAndUpdate(
        { _id: req.params.id, host: req.user._id },
        { isPublic: nextPublic },
        { returnDocument: "after" },
      ).select("-questions");
      invalidatePublicQuizzes();
      return res.json({ success: true, quiz: updated });
    }

    const updatedMem = toggleMemoryQuizVisibility(
      req.params.id,
      req.user._id,
      requestedPublic,
    );
    if (!updatedMem) {
      return res.status(404).json({ error: QUIZ_NOT_FOUND });
    }
    const { questions: _q, ...safeQuiz } = updatedMem;
    return res.json({ success: true, quiz: safeQuiz });
  } catch (err) {
    console.error("toggleQuizVisibility error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

// Ommaviy viktorinalar (foydalanuvchilar yaratgan ochiq viktorinalar)
export async function getPublicQuizGames(req, res) {
  try {
    const rawSearch =
      typeof req.query?.q === "string" ? req.query.q.trim().slice(0, 80) : "";
    const rawMode =
      typeof req.query?.mode === "string" ? req.query.mode.trim() : "";
    const modeFilter = QUIZ_GAME_MODES.includes(rawMode)
      ? rawMode
      : "";
    // Muayyan foydalanuvchining ommaviy viktorinalari (profil sahifasi uchun)
    const rawHost =
      typeof req.query?.host === "string" ? req.query.host.trim() : "";
    if (rawHost && !/^[a-zA-Z0-9_-]{1,64}$/.test(rawHost)) {
      return res.status(400).json({ error: "Noto'g'ri foydalanuvchi ID" });
    }

    if (isDbConnected()) {
      if (rawHost && !isValidObjectId(rawHost)) {
        return res.json({ games: [] });
      }
      const filter = { isPublic: true };
      if (rawHost) {
        filter.host = rawHost;
      }
      if (modeFilter) {
        filter.gameMode = modeFilter;
      }
      if (rawSearch) {
        const searchRegex = new RegExp(escapeRegex(rawSearch), "i");
        filter.$or = [{ title: searchRegex }, { description: searchRegex }];
      }

      const cacheKey = JSON.stringify([rawHost, modeFilter, rawSearch.toLowerCase()]);
      const games = await publicQuizzesCache.get(cacheKey, async () => {
        const docs = await QuizGame.find(filter)
          .select("-questions")
          .populate(
            "host",
            "firstName lastName username profilePic isPro proUntil",
          )
          .sort({ playCount: -1, createdAt: -1 })
          .limit(PUBLIC_QUIZZES_LIMIT)
          .lean();

        return docs.map((doc) => {
          const hostObj =
            doc.host && typeof doc.host === "object" ? doc.host : null;
          return {
            ...doc,
            host: hostObj?._id || doc.host,
            isPublic: true,
            author: buildQuizAuthor(hostObj),
          };
        });
      });

      return res.json({ games });
    }

    const matchesQuery = (item) => {
      if (rawHost && String(item.host) !== rawHost) return false;
      if (modeFilter && item.gameMode !== modeFilter) return false;
      if (rawSearch) {
        const needle = rawSearch.toLowerCase();
        const titleHit = (item.title || "").toLowerCase().includes(needle);
        const descHit = (item.description || "").toLowerCase().includes(needle);
        if (!titleHit && !descHit) return false;
      }
      return true;
    };

    const games = listPublicMemoryQuizzes().filter(matchesQuery);

    return res.json({ games });
  } catch (err) {
    console.error("getPublicQuizGames error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

// ===================== GAME SESSION =====================

/** Host o'zining yoki istalgan ommaviy viktorinani o'ynatishi mumkin. */
export async function findPlayableQuiz(quizId, userId, dbOnline) {
  if (dbOnline) {
    return QuizGame.findOne({
      _id: quizId,
      $or: [{ host: userId }, { isPublic: true }],
    });
  }
  const memQuiz = findMemoryQuizById(quizId);
  if (
    memQuiz &&
    (String(memQuiz.host) === String(userId) || memQuiz.isPublic === true)
  ) {
    return memQuiz;
  }
  return null;
}

/**
 * Hostning oldingi yakunlanmagan o'yinlarini to'g'ri yakunlaydi: o'yinchilarga "game:ended"
 * yuboriladi (aks holda ular kutish ekranida qotib qolardi), natija va XP saqlanadi —
 * xuddi host o'zi "O'yinni yakunlash"ni bosgandagidek.
 */
async function endPreviousHostSessions(sessionIds, hostId) {
  for (const id of sessionIds) {
    try {
      await endGameByHost(String(id), hostId);
    } catch (err) {
      console.error("endPreviousHostSessions error:", err);
    }
  }
}

/**
 * Hostning avvalgi faol sessiyalarini yakunlab, noyob PIN bilan yangi sessiya yaratadi.
 * PIN band bo'lsa yoki parallel so'rov uni olib qo'ysa (E11000) — qayta urinadi.
 */
async function createDbGameSession(quiz, hostId) {
  const activeSessions = await GameSession.find({
    host: hostId,
    status: { $in: ACTIVE_SESSION_STATUSES },
  }).select("_id");

  await endPreviousHostSessions(
    activeSessions.map((s) => s._id),
    hostId,
  );

  for (const s of activeSessions) {
    clearSessionTimers(s._id.toString());
  }

  // Zaxira: biror sabab bilan yakunlanmay qolganlari baribir yopiladi (bitta faol o'yin qoidasi)
  if (activeSessions.length > 0) {
    await GameSession.updateMany(
      {
        _id: { $in: activeSessions.map((s) => s._id) },
      },
      { status: "ended", endedAt: new Date() },
    );
    // Keshdagi eski holat bazadagi "ended" ustidan qayta yozilmasin
    for (const s of activeSessions) discardLiveSession(String(s._id));
  }

  for (let attempt = 0; attempt < PIN_CREATE_ATTEMPTS; attempt++) {
    const pin = generatePin();
    if (findBombRoomByPin(pin)) continue;
    const exists = await GameSession.findOne({
      pin,
      status: { $ne: "ended" },
    }).select("_id");
    if (exists) continue;

    try {
      const session = await GameSession.create({
        quiz: quiz._id,
        quizSnapshot: buildQuizSnapshot(quiz),
        host: hostId,
        pin,
        status: "waiting",
      });
      await QuizGame.findByIdAndUpdate(quiz._id, { $inc: { playCount: 1 } });
      return session;
    } catch (createErr) {
      if (createErr?.code !== 11000) throw createErr;
    }
  }
  return null;
}

async function createMemoryGameSessionForHost(quiz, hostId) {
  await endPreviousHostSessions(listActiveMemorySessionIdsForHost(hostId), hostId);
  const endedIds = endMemorySessionsForHost(hostId);
  for (const id of endedIds) {
    clearSessionTimers(id);
  }

  let pin = generatePin();
  for (
    let attempt = 0;
    attempt < MEMORY_PIN_ATTEMPTS && findMemorySessionByPin(pin);
    attempt++
  ) {
    pin = generatePin();
  }

  const session = createMemoryGameSession({
    quiz: quiz._id,
    quizSnapshot: buildQuizSnapshot(quiz),
    host: hostId,
    pin,
  });
  quiz.playCount = (quiz.playCount || 0) + 1;
  return session;
}

/**
 * Bitta hostning sessiya yaratish so'rovlari navbat bilan bajariladi: tez ketma-ket ikki so'rov
 * kelganda ikkalasi ham "faol o'yin yo'q" deb ko'rib, ikkita faol o'yin yaratib qo'ymasin.
 */
const hostSessionLocks = new Map();
function withHostLock(hostId, fn) {
  const key = String(hostId);
  const prev = hostSessionLocks.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  hostSessionLocks.set(key, next);
  next.finally(() => {
    if (hostSessionLocks.get(key) === next) hostSessionLocks.delete(key);
  });
  return next;
}

// Jonli o'yin sessiyasini yaratish
export function createGameSession(req, res) {
  return withHostLock(req.user._id, () => createGameSessionLocked(req, res));
}

async function createGameSessionLocked(req, res) {
  try {
    const dbOnline = isDbConnected();
    if (dbOnline && !isValidObjectId(req.params.quizId)) {
      return res.status(404).json({ error: QUIZ_NOT_FOUND });
    }
    const quiz = await findPlayableQuiz(req.params.quizId, req.user._id, dbOnline);
    if (!quiz) return res.status(404).json({ error: QUIZ_NOT_FOUND });

    const session = dbOnline
      ? await createDbGameSession(quiz, req.user._id)
      : await createMemoryGameSessionForHost(quiz, req.user._id);

    if (!session) {
      return res
        .status(500)
        .json({ error: "Noyob o'yin kodi yaratib bo'lmadi, qayta urining" });
    }

    // Tugagan o'yin ekranidan boshlangan bo'lsa — oldingi o'yinchilar yangi o'yinga o'tadi
    const previousSessionId =
      typeof req.body?.previousSessionId === "string"
        ? req.body.previousSessionId.trim()
        : "";
    const playersInvited = previousSessionId
      ? await linkNextGameSession(previousSessionId, req.user._id, {
          sessionId: session._id,
          pin: session.pin,
          quizTitle: quiz.title,
        })
      : false;

    return res.status(201).json({
      success: true,
      sessionId: session._id,
      pin: session.pin,
      quizTitle: quiz.title,
      questionsCount: quiz.questions.length,
      playersInvited,
    });
  } catch (err) {
    console.error("createGameSession error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

/**
 * Sessiya viktorinasining ID si va nomi: avval o'yin boshlangandagi nusxadan,
 * nusxa bo'lmasa (eski sessiyalar) — bazadagi viktorinadan.
 * Nusxa ham, viktorina ham bo'lmasa o'yinni davom ettirib bo'lmaydi — null.
 */
function sessionQuizInfo(session, liveQuiz) {
  const snapshot = session?.quizSnapshot;
  if (snapshot?.title !== undefined) {
    const quizId = liveQuiz?._id || snapshot._id || session.quiz;
    return { _id: quizId, title: snapshot.title || liveQuiz?.title || "" };
  }
  return liveQuiz ? { _id: liveQuiz._id, title: liveQuiz.title } : null;
}

/**
 * Hostning yakunlanmagan sessiyasi va uning viktorinasi. O'yin boshlangandagi nusxa
 * saqlangani uchun viktorina keyin o'chirilgan bo'lsa ham o'yinni davom ettirish mumkin.
 */
async function findResumableHostSession(hostId) {
  if (isDbConnected()) {
    const session = await GameSession.findOne({
      host: hostId,
      status: { $in: ACTIVE_SESSION_STATUSES },
    })
      .sort({ createdAt: -1 })
      .select("quiz quizSnapshot._id quizSnapshot.title")
      .populate("quiz", "title")
      .lean();
    const quiz = session ? sessionQuizInfo(session, session.quiz) : null;
    return quiz ? { sessionId: session._id, quiz } : null;
  }
  const session = findActiveMemorySessionForHost(hostId);
  const quiz = session
    ? sessionQuizInfo(session, findMemoryQuizById(session.quiz))
    : null;
  return quiz ? { sessionId: session._id, quiz } : null;
}

/**
 * Hostning yakunlanmagan jonli o'yini. Host sahifadan chiqib ketsa sessiya serverda
 * yopilmaydi (host:join holatni tiklaydi), shuning uchun profil va Ommaviy sahifa
 * unga "Davom etish" taklif qiladi.
 */
export async function getActiveHostSession(req, res) {
  try {
    const found = await findResumableHostSession(req.user._id);
    return res.json({
      session: found
        ? {
            sessionId: String(found.sessionId),
            quizId: String(found.quiz._id),
            quizTitle: found.quiz.title,
          }
        : null,
    });
  } catch (err) {
    console.error("getActiveHostSession error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

/** PIN orqali qo'shilishdan oldin o'yinchiga ko'rsatiladigan sessiya ma'lumoti. */
function toJoinInfo(session, quiz, questionsCount, userId = null) {
  return {
    // Shu akkaunt bu o'yinda allaqachon o'yinchi — mijoz ism so'ramay joyiga qaytaradi
    alreadyJoined: isUserInSession(session, session._id, userId),
    sessionId: session._id,
    status: session.status,
    isLocked: Boolean(session.isLocked),
    reactionsEnabled: session.reactionsEnabled !== false,
    quizTitle: quiz?.title || "",
    title: quiz?.title || "",
    questionsCount,
    playersCount: session.players?.length || 0,
  };
}

/** O'yinchilarni ball bo'yicha saralab, natijalar jadvalini tuzadi. */
/**
 * Natijalar jadvali. Javoblar (answers) faqat hostga to'liq ko'rinadi; o'yinchi faqat
 * o'z javoblarini oladi — boshqalarning qaysi variantni tanlagani maxfiy.
 * Bir xil ball to'plaganlar bir xil o'rinni oladi (jonli o'yindagi kabi).
 */
function buildResultsLeaderboard(session, viewerId, getName) {
  const viewer = viewerId ? String(viewerId) : "";
  const hostId = session.host?._id || session.host;
  const isHost = Boolean(viewer) && String(hostId || "") === viewer;
  const sorted = [...(session.players || [])].sort(
    (a, b) => (b.score || 0) - (a.score || 0),
  );
  let prevRank = 0;
  return sorted.map((p, i) => {
    const rank =
      i > 0 && (sorted[i - 1].score || 0) === (p.score || 0) ? prevRank : i + 1;
    prevRank = rank;
    const playerUserId = p.userId?._id || p.userId;
    const isMe = Boolean(playerUserId) && String(playerUserId) === viewer;
    return {
      rank,
      name: getName(p),
      score: p.score || 0,
      ...(isHost || isMe ? { answers: p.answers || [] } : {}),
    };
  });
}

// PIN orqali sessiyaga qo'shilish (REST - dastlabki tekshiruv)
export async function joinByPin(req, res) {
  try {
    const cleanPin = typeof req.params.pin === "string" ? req.params.pin.trim() : "";
    // Format noto'g'ri bo'lsa bazaga murojaat qilinmaydi (PIN har doim 6 ta raqam)
    if (!PIN_RE.test(cleanPin)) {
      return res.status(404).json({ error: PIN_NOT_FOUND });
    }

    // "Bomba" xonasi ham shu PIN maydonidan topiladi — frontend o'yinchini o'sha sahifaga o'tkazadi
    const bombRoom = findBombRoomByPin(cleanPin);
    if (bombRoom) {
      return res.json({ game: "bomb", sessionId: bombRoom.id, pin: cleanPin, quizTitle: bombRoom.quizTitle });
    }

    // Ixtiyoriy: tizimga kirgan bo'lsa, akkaunt shu o'yinda bormi — tekshiriladi
    const token = extractRequestToken(req);
    const viewerId = token
      ? await resolveUserIdFromToken(token).catch(() => null)
      : null;

    if (isDbConnected()) {
      const session = await GameSession.findOne({
        pin: cleanPin,
        status: { $ne: "ended" },
      })
        .select(
          "quiz quizSnapshot.title quizSnapshot.questions._id status isLocked reactionsEnabled players._id players.userId",
        )
        .populate("quiz", "title questionCount questions._id")
        .lean();

      if (!session) {
        return res.status(404).json({ error: PIN_NOT_FOUND });
      }

      // Jonli o'yin holati bazaga 5 s gacha kechikib yoziladi — keshdagi eng so'nggi
      // holat ustun (aks holda endigina boshlangan o'yin "waiting" bo'lib ko'rinardi)
      const live = peekLiveSession(session._id);
      if (live) {
        if (live.status === "ended") {
          return res.status(404).json({ error: PIN_NOT_FOUND });
        }
        session.status = live.status;
        session.isLocked = live.isLocked;
        session.reactionsEnabled = live.reactionsEnabled;
        session.players = live.players;
      }

      // O'yin boshlangandagi nusxa ustun: viktorina keyin o'zgargan/o'chirilgan bo'lishi mumkin
      const snapshot = session.quizSnapshot;
      return res.json(
        toJoinInfo(
          session,
          snapshot?.title !== undefined ? snapshot : session.quiz,
          snapshot?.questions?.length ||
            session.quiz?.questionCount ||
            session.quiz?.questions?.length ||
            0,
          viewerId,
        ),
      );
    }

    const memSession = findMemorySessionByPin(cleanPin);
    if (!memSession) {
      return res.status(404).json({ error: PIN_NOT_FOUND });
    }
    const memQuiz = memSession.quizSnapshot || findMemoryQuizById(memSession.quiz);
    return res.json(
      toJoinInfo(memSession, memQuiz, memQuiz?.questions?.length || 0, viewerId),
    );
  } catch (err) {
    console.error("joinByPin error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

// O'yin natijalarini olish
/** Natijalarni faqat o'yin boshlovchisi va unda ro'yxatdan o'tib qatnashganlar ko'ra oladi. */
function canViewSessionResults(session, userId) {
  if (!session || !userId) return false;
  const uid = String(userId);
  const hostId = session.host?._id || session.host;
  if (hostId && String(hostId) === uid) return true;
  return (session.players || []).some((p) => {
    const playerUserId = p.userId?._id || p.userId;
    return Boolean(playerUserId) && String(playerUserId) === uid;
  });
}

export async function getSessionResults(req, res) {
  try {
    const dbOnline = isDbConnected();
    if (dbOnline && !isValidObjectId(req.params.sessionId)) {
      return res.status(404).json({ error: SESSION_NOT_FOUND });
    }
    if (dbOnline) {
      const session = await GameSession.findById(req.params.sessionId)
        .populate("quiz", "title")
        .lean();

      if (!session || !canViewSessionResults(session, req.user?._id)) {
        return res.status(404).json({ error: SESSION_NOT_FOUND });
      }

      const leaderboard = buildResultsLeaderboard(
        session,
        req.user?._id,
        (p) => p.name,
      );

      return res.json({
        leaderboard,
        quizTitle: session.quizSnapshot?.title || session.quiz?.title,
      });
    }

    const memSession = findMemorySessionById(req.params.sessionId);
    if (!memSession || !canViewSessionResults(memSession, req.user?._id)) {
      return res.status(404).json({ error: SESSION_NOT_FOUND });
    }
    const memQuiz = memSession.quizSnapshot || findMemoryQuizById(memSession.quiz);

    const leaderboard = buildResultsLeaderboard(memSession, req.user?._id, (p) => {
      if (p.name) return p.name;
      const u = p.userId ? findMemoryUserById(p.userId) : null;
      return u ? `${u.firstName} ${u.lastName}`.trim() : "O'yinchi";
    });

    return res.json({ leaderboard, quizTitle: memQuiz?.title });
  } catch (err) {
    console.error("getSessionResults error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

// Jonli o'yin sessiyasini yakunlash (REST zaxira usuli)
export async function endGameSession(req, res) {
  try {
    if (isDbConnected() && !isValidObjectId(req.params.sessionId)) {
      return res.status(404).json({ error: SESSION_NOT_FOUND });
    }
    const result = await endGameByHost(req.params.sessionId, req.user?._id);
    if (!result.ok) {
      return res
        .status(result.status || 400)
        .json({ error: result.msg || "O'yinni yakunlab bo'lmadi" });
    }
    return res.json({
      success: true,
      leaderboard: result.leaderboard || [],
      quizTitle: result.quizTitle || "Hatify Live",
      questionsReview: result.questionsReview || [],
      serverTime: result.serverTime || Date.now(),
    });
  } catch (err) {
    console.error("endGameSession error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}
