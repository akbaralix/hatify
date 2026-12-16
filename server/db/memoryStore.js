import crypto from "node:crypto";
import { deriveGameMode } from "../utils/quizRules.js";
import { buildQuizAuthor } from "../utils/userFormat.js";
import { ACTIVE_SESSION_STATUSES, DAY_MS, MINUTE_MS } from "../config/constants.js";
import { OTP_RETENTION_SEC } from "./OTP/otp.js";

// In-memory fallback store used only when MongoDB is disconnected (readyState !== 1)
const otpSessions = new Map();
const users = new Map();
const quizzes = new Map();
const gameSessions = new Map();
const slideDecks = new Map();

export function generateMemoryId() {
  return crypto.randomBytes(12).toString("hex");
}

// Muddati o'tgan OTP sessiyalari bazadagidek saqlash muddatidan keyin o'chiriladi
// (aks holda admin statistikasi faqat oxirgi daqiqalarni ko'rsatadi)
const OTP_RETENTION_MS = OTP_RETENTION_SEC * 1000;
setInterval(() => {
  const now = Date.now();
  for (const [token, session] of otpSessions.entries()) {
    if (
      session.expiresAt &&
      new Date(session.expiresAt).getTime() + OTP_RETENTION_MS <= now
    ) {
      otpSessions.delete(token);
    }
  }
}, MINUTE_MS).unref?.();

// ===================== OTP SESSIONS =====================

export function createMemoryOtpSession({
  token,
  secretHash = "",
  requestDevice = "",
  expiresAt,
}) {
  const session = {
    _id: generateMemoryId(),
    token,
    secretHash,
    pendingTelegramId: null,
    requestDevice,
    expiresAt: new Date(expiresAt),
    telegramId: null,
    telegramUsername: "",
    telegramFirstName: "",
    telegramLastName: "",
    googleId: null,
    googleEmail: "",
    verifiedAt: null,
    verified: false,
    isClaimed: false,
    createdAt: new Date(),
  };
  otpSessions.set(token, session);
  return session;
}

export function findMemoryOtpByToken(token) {
  if (!token) return null;
  return otpSessions.get(token) || null;
}

export function findMemoryOtpById(id) {
  if (!id) return null;
  for (const session of otpSessions.values()) {
    if (session._id === id) return session;
  }
  return null;
}

export function getMemoryOtpStats() {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  const startOfMonth = new Date(Date.now() - 30 * DAY_MS);
  const all = Array.from(otpSessions.values());

  const totalOtps = all.length;
  const verifiedOtps = all.filter((s) => s.verified).length;
  const claimedOtps = all.filter((s) => s.isClaimed).length;
  const pendingOtps = all.filter(
    (s) => !s.verified && new Date(s.expiresAt) > now,
  ).length;
  const expiredOtps = all.filter(
    (s) => !s.verified && new Date(s.expiresAt) <= now,
  ).length;
  const todayOtps = all.filter(
    (s) => new Date(s.createdAt) >= startOfToday,
  ).length;
  const monthOtps = all.filter(
    (s) => new Date(s.createdAt) >= startOfMonth,
  ).length;

  return {
    totalOtps,
    verifiedOtps,
    claimedOtps,
    pendingOtps,
    expiredOtps,
    todayOtps,
    monthOtps,
    conversionRate:
      totalOtps > 0 ? Math.round((verifiedOtps / totalOtps) * 100) : 0,
  };
}

// ===================== USERS =====================

export function findMemoryUserById(id) {
  if (!id) return null;
  return users.get(String(id)) || null;
}

export function findMemoryUserByTelegramId(telegramId) {
  if (!telegramId) return null;
  const target = String(telegramId);
  for (const user of users.values()) {
    if (String(user.telegramId) === target) {
      return user;
    }
  }
  return null;
}

export function findMemoryUserByGoogleId(googleId) {
  if (!googleId) return null;
  const target = String(googleId);
  for (const user of users.values()) {
    if (user.googleId && String(user.googleId) === target) {
      return user;
    }
  }
  return null;
}

/**
 * ID, username yoki (includeTelegramId bo'lsa) telegramId bo'yicha qidiradi.
 * Ochiq profil uchun includeTelegramId: false — bazadagi maxfiylik qoidasi bilan bir xil.
 */
export function findMemoryUserByIdentifier(identifier, { includeTelegramId = true } = {}) {
  if (!identifier) return null;
  const clean = String(identifier).replace(/^@/, "").trim();
  const byId = users.get(clean);
  if (byId) return byId;

  const lower = clean.toLowerCase();
  for (const user of users.values()) {
    if (
      (user.username && user.username.toLowerCase() === lower) ||
      (includeTelegramId && user.telegramId && String(user.telegramId) === clean)
    ) {
      return user;
    }
  }
  return null;
}

export function findMemoryUsernameConflict(cleanUsername, excludeUserId) {
  const lower = String(cleanUsername).toLowerCase();
  for (const user of users.values()) {
    if (excludeUserId && String(user._id) === String(excludeUserId)) {
      continue;
    }
    if (user.username && user.username.toLowerCase() === lower) {
      return user;
    }
  }
  return null;
}

export function saveMemoryUser(userData) {
  const id = userData._id ? String(userData._id) : generateMemoryId();
  const existing = users.get(id);
  const now = new Date();
  const record = {
    xp: 0,
    solvedQuizzes: 0,
    bio: "",
    username: "",
    profilePic: "",
    isPro: false,
    proUntil: null,
    createdAt: existing?.createdAt || now,
    ...existing,
    ...userData,
    _id: id,
    updatedAt: now,
  };
  users.set(id, record);
  return record;
}

export function listMemoryUsers() {
  return Array.from(users.values());
}

export function calculateMemoryUserRank(targetUser) {
  if (!targetUser) return 1;
  const curXp = targetUser.xp || 0;
  const curSolved = targetUser.solvedQuizzes || 0;
  const curCreated = targetUser.createdAt
    ? new Date(targetUser.createdAt).getTime()
    : Date.now();

  let higherCount = 0;
  for (const u of users.values()) {
    const xp = u.xp || 0;
    const solved = u.solvedQuizzes || 0;
    const created = u.createdAt ? new Date(u.createdAt).getTime() : Date.now();

    if (
      xp > curXp ||
      (xp === curXp && solved > curSolved) ||
      (xp === curXp && solved === curSolved && created < curCreated)
    ) {
      higherCount += 1;
    }
  }
  return higherCount + 1;
}

// ===================== QUIZZES =====================

export function createMemoryQuiz({
  host,
  title,
  description = "",
  gameMode,
  questionCount,
  questions,
  isPublic = true,
}) {
  const _id = generateMemoryId();
  const now = new Date();
  const mappedQuestions = questions.map((q) => ({
    ...q,
    _id: q._id || generateMemoryId(),
    type: q.type === "true_false" ? "true_false" : "quiz",
    timeLimit: Number(q.timeLimit) || 20,
    points: Number(q.points) || 100,
  }));
  const derivedMode = gameMode || deriveGameMode(mappedQuestions);
  const quiz = {
    _id,
    host: String(host),
    title,
    description,
    gameMode: derivedMode,
    questionCount: questionCount ?? mappedQuestions.length,
    questions: mappedQuestions,
    isPublic: isPublic !== false,
    playCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  quizzes.set(_id, quiz);
  return quiz;
}

export function findMemoryQuizzesByHost(hostId) {
  const target = String(hostId);
  return Array.from(quizzes.values())
    .filter((q) => String(q.host) === target)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(({ questions: _q, ...rest }) => ({
      ...rest,
      isPublic: rest.isPublic !== false,
      gameMode: rest.gameMode || "quiz",
      questionCount: rest.questionCount ?? (_q ? _q.length : 0),
    }));
}

export function findMemoryQuizByIdAndHost(id, hostId) {
  const q = quizzes.get(String(id));
  if (!q || String(q.host) !== String(hostId)) return null;
  return q;
}

export function findMemoryQuizById(id) {
  return quizzes.get(String(id)) || null;
}

export function updateMemoryQuizByIdAndHost(id, hostId, updates) {
  const q = findMemoryQuizByIdAndHost(id, hostId);
  if (!q) return null;
  if (updates.title !== undefined) q.title = updates.title;
  if (updates.description !== undefined) q.description = updates.description;
  if (updates.isPublic !== undefined) q.isPublic = Boolean(updates.isPublic);
  if (updates.questions !== undefined) {
    q.questions = updates.questions;
    q.questionCount = updates.questions.length;
  }
  if (updates.gameMode !== undefined) q.gameMode = updates.gameMode;
  if (updates.questionCount !== undefined) q.questionCount = updates.questionCount;
  q.updatedAt = new Date();
  return q;
}

export function toggleMemoryQuizVisibility(id, hostId, nextPublic) {
  const q = findMemoryQuizByIdAndHost(id, hostId);
  if (!q) return null;
  q.isPublic =
    typeof nextPublic === "boolean" ? nextPublic : q.isPublic === false;
  q.updatedAt = new Date();
  return q;
}

export function listPublicMemoryQuizzes() {
  return Array.from(quizzes.values())
    .filter((q) => q.isPublic !== false)
    .sort((a, b) => {
      const playDiff = (b.playCount || 0) - (a.playCount || 0);
      if (playDiff !== 0) return playDiff;
      return new Date(b.createdAt) - new Date(a.createdAt);
    })
    .map(({ questions: _q, ...rest }) => ({
      ...rest,
      isPublic: true,
      gameMode: rest.gameMode || "quiz",
      questionCount: rest.questionCount ?? (_q ? _q.length : 0),
      author: buildQuizAuthor(findMemoryUserById(rest.host), rest.host),
    }));
}

export function deleteMemoryQuizByIdAndHost(id, hostId) {
  const q = findMemoryQuizByIdAndHost(id, hostId);
  if (!q) return null;
  quizzes.delete(String(id));
  return q;
}

export function listMemoryQuizzes() {
  return Array.from(quizzes.values());
}

// ===================== GAME SESSIONS =====================

// Tugagan o'yinlar xotirada abadiy qolmasin (zaxira rejimi uzoq ishlasa xotira to'lib borardi).
// Natijani ko'rish va "keyingi o'yin" uchun bir muncha vaqt saqlanadi.
const ENDED_SESSION_RETENTION_MS = 6 * 60 * 60 * 1000;
const MAX_MEMORY_SESSIONS = 5000;

function pruneEndedMemorySessions(now = Date.now()) {
  for (const [id, s] of gameSessions) {
    const endedAt = s.endedAt ? new Date(s.endedAt).getTime() : 0;
    if (s.status === "ended" && endedAt && now - endedAt > ENDED_SESSION_RETENTION_MS) {
      gameSessions.delete(id);
    }
  }
  // Juda ko'p bo'lsa — eng eskilaridan boshlab tugaganlari o'chiriladi (Map qo'shilish tartibida)
  if (gameSessions.size > MAX_MEMORY_SESSIONS) {
    for (const [id, s] of gameSessions) {
      if (gameSessions.size <= MAX_MEMORY_SESSIONS) break;
      if (s.status === "ended") gameSessions.delete(id);
    }
  }
}

export function createMemoryGameSession({ quiz, host, pin, quizSnapshot = null }) {
  pruneEndedMemorySessions();
  const _id = generateMemoryId();
  const now = new Date();
  const session = {
    _id,
    quiz: String(quiz),
    quizSnapshot,
    host: String(host),
    pin,
    status: "waiting",
    currentQuestion: -1,
    countdownEndsAt: null,
    questionStartedAt: null,
    questionEndsAt: null,
    startedAt: null,
    endedAt: null,
    reactionsEnabled: true,
    isLocked: false,
    hideTextOnPlayers: false,
    backgroundTheme: "default",
    nextSession: null,
    players: [],
    createdAt: now,
    updatedAt: now,
  };
  gameSessions.set(_id, session);
  return session;
}

export function endMemorySessionsForHost(hostId) {
  const target = String(hostId);
  const now = new Date();
  const endedIds = [];
  for (const s of gameSessions.values()) {
    if (String(s.host) === target && ACTIVE_SESSION_STATUSES.includes(s.status)) {
      s.status = "ended";
      s.endedAt = now;
      endedIds.push(String(s._id));
    }
  }
  return endedIds;
}

/** Hostning barcha yakunlanmagan sessiyalari identifikatorlari. */
export function listActiveMemorySessionIdsForHost(hostId) {
  const target = String(hostId);
  return Array.from(gameSessions.values())
    .filter((s) => String(s.host) === target && ACTIVE_SESSION_STATUSES.includes(s.status))
    .map((s) => String(s._id));
}

/** Hostning eng so'nggi yakunlanmagan sessiyasi (bo'lmasa null). */
export function findActiveMemorySessionForHost(hostId) {
  const target = String(hostId);
  let latest = null;
  for (const s of gameSessions.values()) {
    if (
      String(s.host) === target &&
      ACTIVE_SESSION_STATUSES.includes(s.status) &&
      (!latest || s.createdAt > latest.createdAt)
    ) {
      latest = s;
    }
  }
  return latest;
}

export function findMemorySessionByPin(pin) {
  for (const s of gameSessions.values()) {
    if (s.pin === pin && s.status !== "ended") {
      return s;
    }
  }
  return null;
}

export function findMemorySessionById(id) {
  return gameSessions.get(String(id)) || null;
}

export function listMemorySessions() {
  return Array.from(gameSessions.values());
}

// ===================== SLIDE DECKS =====================

export function createMemorySlideDeck({ owner, title, themeId, slides }) {
  const _id = generateMemoryId();
  const now = new Date();
  const deck = {
    _id,
    owner: String(owner),
    title,
    themeId: themeId || "hatify-purple",
    slideCount: slides.length,
    slides,
    createdAt: now,
    updatedAt: now,
  };
  slideDecks.set(_id, deck);
  return deck;
}

/** Egasining so'nggi yangilangan (ko'pi bilan `limit` ta) taqdimotlari — eng yangisi birinchi. */
export function findMemorySlideDecksByOwner(ownerId, limit = 50) {
  const target = String(ownerId);
  return Array.from(slideDecks.values())
    .filter((d) => String(d.owner) === target)
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    .slice(0, limit);
}

export function findMemorySlideDeckByIdAndOwner(id, ownerId) {
  const deck = slideDecks.get(String(id));
  if (!deck || String(deck.owner) !== String(ownerId)) return null;
  return deck;
}

export function updateMemorySlideDeckByIdAndOwner(id, ownerId, updates) {
  const deck = findMemorySlideDeckByIdAndOwner(id, ownerId);
  if (!deck) return null;
  if (updates.title !== undefined) deck.title = updates.title;
  if (updates.themeId !== undefined) deck.themeId = updates.themeId;
  if (updates.slides !== undefined) {
    deck.slides = updates.slides;
    deck.slideCount = updates.slides.length;
  }
  deck.updatedAt = new Date();
  return deck;
}

export function deleteMemorySlideDeckByIdAndOwner(id, ownerId) {
  const deck = findMemorySlideDeckByIdAndOwner(id, ownerId);
  if (!deck) return null;
  slideDecks.delete(String(id));
  return deck;
}
