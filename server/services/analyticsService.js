import crypto from "node:crypto";
import os from "node:os";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../db/User/User.js";
import QuizGame from "../db/Quiz/QuizGame.js";
import GameSession from "../db/Quiz/GameSession.js";
import OTP from "../db/OTP/otp.js";
import VisitLog from "../db/Analytics/VisitLog.js";
import { isDbConnected } from "../db/db.js";
import {
  findMemoryUserById,
  getMemoryOtpStats,
  listMemoryQuizzes,
  listMemorySessions,
  listMemoryUsers,
} from "../db/memoryStore.js";
import { getOctagonStats } from "../socket/octagonSocket.js";
import { JWT_SECRET } from "../utils/jwtSecret.js";
import { extractSocketToken } from "../utils/tokenExtractor.js";

const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

// Socket.IO instansiyasi saqlanadigan joy
let ioInstance = null;

// Real-vaqt Socket.IO ulanishlari: socket.id -> client metadata
const connectedSockets = new Map();

// Foydalanuvchi qisqa profil keshi (userId -> { name, username, fetchedAt })
const userSummaryCache = new Map();

// So'nggi 15 daqiqadagi HTTP/Socket faollik (in-memory)
// key: user:<id> yoki ip:<hash>, value: { lastSeen, ipHash }
const recentActiveClients = new Map();
// IP -> Map<userKey, lastSeen> (O(1) anonim IP dublikat tekshiruvi uchun)
const activeUsersByIpHash = new Map();

// Baza ulanmagan holatda ham kunlik/haftalik/oylik tashriflar statistikasi
// dateStr -> Map<ipHash, { hits, device, lastSeenAt }>
const memoryVisitsByDate = new Map();

function getTashkentDateStr(date = new Date()) {
  return new Date(date.getTime() + TASHKENT_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

function getTashkentStartOfToday() {
  const shifted = new Date(Date.now() + TASHKENT_OFFSET_MS);
  const utcMidnightShifted = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
  return new Date(utcMidnightShifted - TASHKENT_OFFSET_MS);
}

export function formatTashkentTime(date = new Date()) {
  try {
    return date.toLocaleTimeString("uz-UZ", {
      hour12: false,
      timeZone: "Asia/Tashkent",
    });
  } catch {
    return new Date(date.getTime() + TASHKENT_OFFSET_MS)
      .toISOString()
      .slice(11, 19);
  }
}

// Har 1 daqiqada eskirgan faollik va keshlarni tozalash
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  const fifteenMinutesAgo = now - 15 * 60 * 1000;

  for (const [key, info] of recentActiveClients.entries()) {
    if ((info?.lastSeen || 0) < fifteenMinutesAgo) {
      recentActiveClients.delete(key);
      if (key.startsWith("user:") && info?.ipHash) {
        const ipBucket = activeUsersByIpHash.get(info.ipHash);
        if (ipBucket) {
          ipBucket.delete(key);
          if (ipBucket.size === 0) {
            activeUsersByIpHash.delete(info.ipHash);
          }
        }
      }
    }
  }

  for (const [uid, cached] of userSummaryCache.entries()) {
    if (now - (cached?.fetchedAt || 0) > 10 * 60 * 1000) {
      userSummaryCache.delete(uid);
    }
  }

  // O'chirilgan yoki uzilib qolgan socket yozuvlarini tozalash
  if (ioInstance) {
    for (const socketId of connectedSockets.keys()) {
      if (!ioInstance.sockets?.sockets?.has(socketId)) {
        connectedSockets.delete(socketId);
      }
    }
  }
}, 60 * 1000);
cleanupInterval.unref?.();

export function setSocketIO(io) {
  ioInstance = io;
}

export function getSocketIO() {
  return ioInstance;
}

// IP manzilini xavfsiz heshlash (maxfiylikni saqlash maqsadida)
function hashIp(ip = "") {
  return crypto
    .createHash("sha256")
    .update(String(ip || "127.0.0.1"))
    .digest("hex")
    .slice(0, 24);
}

// User-Agent orqali qurilma turini aniqlash
function detectDevice(userAgent = "") {
  const ua = String(userAgent).toLowerCase();
  if (/mobile|android|iphone|ipad|phone|tablet/i.test(ua)) {
    return /ipad|tablet/i.test(ua) ? "tablet" : "mobile";
  }
  return "desktop";
}

function sanitizeVisitorId(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9_-]{4,64}$/.test(trimmed) ? trimmed : "";
}

function sanitizePath(raw) {
  if (typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return "/";
  return trimmed.slice(0, 120);
}

export function getPageLabel(path = "/") {
  const p = String(path || "/").toLowerCase();
  if (p === "/" || p === "") return "Asosiy sahifa";
  if (p.startsWith("/kutubxona")) return "Kutubxona";
  if (p.startsWith("/reytinglar")) return "Reytinglar";
  if (p.startsWith("/profil") || p.startsWith("/@")) return "Profil";
  if (p.startsWith("/quiz/host")) return "Live Quiz (Host)";
  if (p.startsWith("/quiz/builder")) return "Quiz yaratish";
  if (p.startsWith("/live") || p.startsWith("/quiz/live"))
    return "Live Quiz o'yini";
  if (p.startsWith("/oktagon/battle")) return "Oktagon 1v1 jang";
  if (p.startsWith("/oktagon")) return "Oktagon 1v1";
  if (p.startsWith("/oyinlar/baraban")) return "Baraban o'yini";
  if (p.startsWith("/oyinlar")) return "O'yinlar";
  if (p.startsWith("/slayd")) return "Slayd studiyasi";
  if (p.startsWith("/login")) return "Kirish sahifasi";
  return "Saytda";
}

async function resolveUserSummary(userId) {
  if (!userId) return null;
  const uid = String(userId);
  const cached = userSummaryCache.get(uid);
  if (cached && Date.now() - cached.fetchedAt < 5 * 60 * 1000) {
    return cached;
  }

  let userDoc = null;
  try {
    if (isDbConnected() && mongoose.Types.ObjectId.isValid(uid)) {
      userDoc = await User.findById(
        uid,
        "firstName lastName username telegramUsername",
      ).lean();
    } else {
      userDoc = findMemoryUserById(uid);
    }
  } catch {
    userDoc = null;
  }

  if (!userDoc) return null;

  const fullName =
    `${userDoc.firstName || ""} ${userDoc.lastName || ""}`.trim() ||
    "Foydalanuvchi";
  const username = (
    userDoc.username ||
    userDoc.telegramUsername ||
    ""
  ).replace(/^@/, "");
  const summary = {
    name: fullName,
    username,
    fetchedAt: Date.now(),
  };
  userSummaryCache.set(uid, summary);
  return summary;
}

function touchRecentClient({ userId, ipHash }) {
  const now = Date.now();
  if (userId) {
    const uidKey = `user:${userId}`;
    // Shu IP dan oldingi anonim yozuv bo'lsa o'chiramiz, ikki marta sanalmasin
    if (ipHash) {
      recentActiveClients.delete(`ip:${ipHash}`);
      let ipBucket = activeUsersByIpHash.get(ipHash);
      if (!ipBucket) {
        ipBucket = new Map();
        activeUsersByIpHash.set(ipHash, ipBucket);
      }
      ipBucket.set(uidKey, now);
    }
    recentActiveClients.set(uidKey, { lastSeen: now, ipHash });
  } else if (ipHash) {
    // Agar shu IP da allaqachon login bo'lgan aktiv foydalanuvchi bo'lsa, ip: qo'shmaymiz
    let hasUserOnSameIp = false;
    const ipBucket = activeUsersByIpHash.get(ipHash);
    if (ipBucket) {
      for (const [uidKey, lastSeen] of ipBucket.entries()) {
        if (now - lastSeen < 5 * 60 * 1000) {
          hasUserOnSameIp = true;
          break;
        } else {
          ipBucket.delete(uidKey);
        }
      }
      if (ipBucket.size === 0) {
        activeUsersByIpHash.delete(ipHash);
      }
    }
    if (!hasUserOnSameIp) {
      recentActiveClients.set(`ip:${ipHash}`, { lastSeen: now, ipHash });
    }
  }
}

export function initPresenceSocket(io) {
  ioInstance = io;

  io.on("connection", (socket) => {
    const rawIp =
      socket.handshake.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
      socket.handshake.headers["x-real-ip"]?.trim() ||
      socket.handshake.address ||
      "127.0.0.1";
    const ipHash = hashIp(rawIp);
    const device = detectDevice(socket.handshake.headers["user-agent"] || "");
    const visitorId = sanitizeVisitorId(socket.handshake.auth?.visitorId);
    const initialPath = sanitizePath(socket.handshake.auth?.path);
    const clientType =
      socket.handshake.auth?.clientType === "presence" ? "presence" : "game";

    let userId = socket.userId ? String(socket.userId) : null;
    if (!userId) {
      const token = extractSocketToken(socket);
      if (token) {
        try {
          const decoded = jwt.verify(token, JWT_SECRET);
          const uid = decoded?.userId || decoded?.id || decoded?._id;
          if (uid) {
            userId = String(uid);
            socket.userId = userId;
          }
        } catch {
          userId = null;
        }
      }
    }

    const entry = {
      socketId: socket.id,
      userId,
      visitorId,
      ipHash,
      device,
      path: initialPath,
      clientType,
      userName: "",
      username: "",
      connectedAt: Date.now(),
      lastSeenAt: Date.now(),
    };

    connectedSockets.set(socket.id, entry);
    touchRecentClient({ userId, ipHash });

    if (userId) {
      if (isDbConnected() && mongoose.Types.ObjectId.isValid(userId)) {
        User.updateOne({ _id: userId }, { lastActiveAt: new Date() }).catch(
          () => {},
        );
      }
      resolveUserSummary(userId).then((summary) => {
        const current = connectedSockets.get(socket.id);
        if (current && summary && current.userId === userId) {
          current.userName = summary.name;
          current.username = summary.username;
        }
      });
    }

    socket.on("presence:update", async (payload = {}) => {
      const current = connectedSockets.get(socket.id);
      if (!current) return;

      current.lastSeenAt = Date.now();
      if (typeof payload.path === "string") {
        current.path = sanitizePath(payload.path);
      }
      const nextVisitorId = sanitizeVisitorId(payload.visitorId);
      if (nextVisitorId) {
        current.visitorId = nextVisitorId;
      }

      if (payload.token !== undefined) {
        const rawTok = typeof payload.token === "string" ? payload.token.trim() : "";
        if (!rawTok) {
          current.userId = null;
          current.userName = "";
          current.username = "";
          socket.userId = null;
        } else {
          try {
            const decoded = jwt.verify(rawTok, JWT_SECRET);
            const uid = decoded?.userId || decoded?.id || decoded?._id;
            if (uid) {
              const uidStr = String(uid);
              current.userId = uidStr;
              socket.userId = uidStr;
              const summary = await resolveUserSummary(uidStr);
              if (summary && connectedSockets.get(socket.id)) {
                current.userName = summary.name;
                current.username = summary.username;
              }
            }
          } catch {
            // Ignore invalid token update
          }
        }
      }

      touchRecentClient({ userId: current.userId, ipHash: current.ipHash });
      if (
        current.userId &&
        isDbConnected() &&
        mongoose.Types.ObjectId.isValid(current.userId)
      ) {
        User.updateOne(
          { _id: current.userId },
          { lastActiveAt: new Date() },
        ).catch(() => {});
      }
    });

    socket.on("presence:heartbeat", (payload = {}) => {
      const current = connectedSockets.get(socket.id);
      if (!current) return;
      current.lastSeenAt = Date.now();
      if (typeof payload.path === "string") {
        current.path = sanitizePath(payload.path);
      }
      touchRecentClient({ userId: current.userId, ipHash: current.ipHash });
    });

    socket.on("disconnect", () => {
      connectedSockets.delete(socket.id);
    });
  });
}

// Tashrifni qayd qilish (Express middleware orqali chaqiriladi)
export async function recordVisit(req, { userId: explicitUserId = null } = {}) {
  try {
    const rawIp =
      req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
      req.socket?.remoteAddress ||
      req.ip ||
      "127.0.0.1";
    const ipHash = hashIp(rawIp);
    const userAgent = req.headers["user-agent"] || "";
    const device = detectDevice(userAgent);
    const path = sanitizePath(req.originalUrl || req.url || "/");
    const now = new Date();
    const todayStr = getTashkentDateStr(now);
    const resolvedId = explicitUserId || req.user?._id;
    const userId = resolvedId ? String(resolvedId) : null;

    // In-memory active tracker yangilash
    touchRecentClient({ userId, ipHash });

    // In-memory visit log (MongoDB offline bo'lganda ham aniq hisob yuritish uchun)
    let dayMap = memoryVisitsByDate.get(todayStr);
    if (!dayMap) {
      dayMap = new Map();
      memoryVisitsByDate.set(todayStr, dayMap);
      // 45 kundan eski kunlarni tozalab boramiz
      if (memoryVisitsByDate.size > 45) {
        const oldestKey = memoryVisitsByDate.keys().next().value;
        if (oldestKey) memoryVisitsByDate.delete(oldestKey);
      }
    }
    const prevMemVisit = dayMap.get(ipHash);
    dayMap.set(ipHash, {
      hits: (prevMemVisit?.hits || 0) + 1,
      device,
      lastSeenAt: now,
    });

    if (mongoose.connection.readyState !== 1) {
      return;
    }

    // Foydalanuvchining lastActiveAt maydonini yangilash
    if (userId && mongoose.Types.ObjectId.isValid(userId)) {
      User.updateOne({ _id: userId }, { lastActiveAt: now }).catch(() => {});
    }

    // Bazaga asinxron upsert (kutmasdan orqa fonda bajariladi)
    VisitLog.findOneAndUpdate(
      { date: todayStr, ipHash },
      {
        $inc: { hits: 1 },
        $set: {
          lastSeenAt: now,
          device,
          path,
          ...(userId && mongoose.Types.ObjectId.isValid(userId)
            ? { userId }
            : {}),
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    ).catch((err) => {
      if (err.code !== 11000) {
        console.error("VisitLog upsert xatosi:", err.message);
      }
    });
  } catch {
    // Analytics xatosi asosiy so'rovga xalal bermasligi kerak
  }
}

// Real-vaqt onlayn statistikasi
export function getOnlineStats() {
  const now = Date.now();
  const fiveMinAgo = now - 5 * 60 * 1000;
  const fifteenMinAgo = now - 15 * 60 * 1000;

  let active5m = 0;
  let active15m = 0;
  let loggedInActive5m = 0;

  for (const [key, info] of recentActiveClients.entries()) {
    const lastSeen = info?.lastSeen || 0;
    if (lastSeen >= fiveMinAgo) {
      active5m++;
      if (key.startsWith("user:")) loggedInActive5m++;
    }
    if (lastSeen >= fifteenMinAgo) {
      active15m++;
    }
  }

  // Real-time Socket.IO ulanishlarini tozalash va bir xil odamlarni birlashtirish
  const visitorToUser = new Map();
  const liveEntries = [];

  for (const [socketId, entry] of connectedSockets.entries()) {
    if (ioInstance && !ioInstance.sockets?.sockets?.has(socketId)) {
      connectedSockets.delete(socketId);
      continue;
    }
    liveEntries.push(entry);
    if (entry.visitorId && entry.userId) {
      visitorToUser.set(entry.visitorId, entry.userId);
    }
  }

  const uniquePeople = new Map();
  for (const entry of liveEntries) {
    const resolvedUserId =
      entry.userId ||
      (entry.visitorId ? visitorToUser.get(entry.visitorId) : null) ||
      null;
    const personKey = resolvedUserId
      ? `user:${resolvedUserId}`
      : entry.visitorId
        ? `visitor:${entry.visitorId}`
        : `ip:${entry.ipHash}`;

    const existing = uniquePeople.get(personKey);
    if (!existing) {
      uniquePeople.set(personKey, {
        isLoggedIn: Boolean(resolvedUserId),
        userId: resolvedUserId,
        name: entry.userName || "",
        username: entry.username || "",
        device: entry.device || "desktop",
        path: entry.path || "/",
        clientType: entry.clientType || "presence",
        lastSeenAt: entry.lastSeenAt || entry.connectedAt,
        tabs: 1,
      });
    } else {
      existing.tabs += 1;
      if (resolvedUserId) {
        existing.isLoggedIn = true;
        existing.userId = resolvedUserId;
        if (!existing.name && entry.userName) existing.name = entry.userName;
        if (!existing.username && entry.username)
          existing.username = entry.username;
      }
      // "presence" socketi (yoki eng so'nggi harakat) yo'nalishini ustun qo'yamiz
      if (
        entry.clientType === "presence" &&
        (existing.clientType !== "presence" ||
          entry.lastSeenAt >= existing.lastSeenAt)
      ) {
        existing.path = entry.path || existing.path;
        existing.clientType = "presence";
        existing.lastSeenAt = entry.lastSeenAt;
      } else if (entry.lastSeenAt > existing.lastSeenAt) {
        existing.path = entry.path || existing.path;
        existing.lastSeenAt = entry.lastSeenAt;
      }
    }
  }

  const devices = { mobile: 0, desktop: 0, tablet: 0 };
  const pageBreakdown = {};
  const activeUsers = [];
  let loggedInOnline = 0;

  for (const person of uniquePeople.values()) {
    if (devices[person.device] !== undefined) {
      devices[person.device] += 1;
    } else {
      devices.desktop += 1;
    }

    const pageLabel = getPageLabel(person.path);
    pageBreakdown[pageLabel] = (pageBreakdown[pageLabel] || 0) + 1;

    if (person.isLoggedIn) {
      loggedInOnline += 1;
      activeUsers.push({
        name: person.name || "Foydalanuvchi",
        username: person.username || "",
        pageLabel,
        device: person.device,
        tabs: person.tabs,
        lastSeenAt: person.lastSeenAt,
      });
    }
  }

  activeUsers.sort((a, b) => b.lastSeenAt - a.lastSeenAt);

  const socketCount = liveEntries.length;
  const totalOnline = uniquePeople.size;
  const guestOnline = Math.max(0, totalOnline - loggedInOnline);
  const octagon = getOctagonStats();

  return {
    socketCount,
    totalOnline,
    loggedInOnline,
    guestOnline,
    active5m,
    active15m,
    loggedInActive5m,
    devices,
    pageBreakdown,
    activeUsers: activeUsers.slice(0, 12),
    octagon,
  };
}

// Tashriflar (Saytga kirganlar) statistikasi
export async function getTrafficStats() {
  const now = new Date();
  const todayStr = getTashkentDateStr(now);

  if (!isDbConnected()) {
    const todayMap = memoryVisitsByDate.get(todayStr) || new Map();
    let todayHits = 0;
    let mobile = 0;
    let desktop = 0;
    let tablet = 0;

    for (const v of todayMap.values()) {
      todayHits += v.hits || 0;
      if (v.device === "mobile") mobile++;
      else if (v.device === "tablet") tablet++;
      else desktop++;
    }

    const weekIps = new Set();
    const monthIps = new Set();
    let monthHits = 0;
    let allTimeHits = 0;
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

    for (const [dateKey, dayMap] of memoryVisitsByDate.entries()) {
      const ageMs = now.getTime() - new Date(`${dateKey}T00:00:00Z`).getTime();
      for (const [ipHash, v] of dayMap.entries()) {
        allTimeHits += v.hits || 0;
        if (ageMs <= thirtyDaysMs) {
          monthIps.add(ipHash);
          monthHits += v.hits || 0;
        }
        if (ageMs <= sevenDaysMs) {
          weekIps.add(ipHash);
        }
      }
    }

    return {
      today: {
        uniqueVisitors: todayMap.size,
        totalHits: todayHits,
        mobile,
        desktop,
        tablet,
      },
      thisWeek: { uniqueVisitors: weekIps.size },
      thisMonth: { uniqueVisitors: monthIps.size, totalHits: monthHits },
      allTimeHits,
    };
  }

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [todayAggregation, weekVisitors, monthAggregation, totalAllHits] =
    await Promise.all([
      VisitLog.aggregate([
        { $match: { date: todayStr } },
        {
          $group: {
            _id: null,
            uniqueVisitors: { $sum: 1 },
            totalHits: { $sum: "$hits" },
            mobile: {
              $sum: { $cond: [{ $eq: ["$device", "mobile"] }, 1, 0] },
            },
            desktop: {
              $sum: { $cond: [{ $eq: ["$device", "desktop"] }, 1, 0] },
            },
            tablet: {
              $sum: { $cond: [{ $eq: ["$device", "tablet"] }, 1, 0] },
            },
          },
        },
      ]),
      VisitLog.distinct("ipHash", {
        createdAt: { $gte: sevenDaysAgo },
      }),
      VisitLog.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: null,
            totalHits: { $sum: "$hits" },
            uniqueIps: { $addToSet: "$ipHash" },
          },
        },
      ]),
      VisitLog.aggregate([
        { $group: { _id: null, total: { $sum: "$hits" } } },
      ]),
    ]);

  const todayData = todayAggregation[0] || {
    uniqueVisitors: 0,
    totalHits: 0,
    mobile: 0,
    desktop: 0,
    tablet: 0,
  };

  return {
    today: {
      uniqueVisitors: todayData.uniqueVisitors,
      totalHits: todayData.totalHits,
      mobile: todayData.mobile,
      desktop: todayData.desktop,
      tablet: todayData.tablet || 0,
    },
    thisWeek: {
      uniqueVisitors: weekVisitors.length,
    },
    thisMonth: {
      uniqueVisitors: monthAggregation[0]?.uniqueIps?.length || 0,
      totalHits: monthAggregation[0]?.totalHits || 0,
    },
    allTimeHits: totalAllHits[0]?.total || 0,
  };
}

// Foydalanuvchilar statistikasi
export async function getUserStats() {
  const startOfToday = getTashkentStartOfToday();
  const startOfWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const startOfMonth = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  if (!isDbConnected()) {
    const allUsers = listMemoryUsers();
    const places = { maktab: 0, institut: 0, ustoz: 0 };
    let totalXp = 0;
    let activeReaders = 0;
    let todayUsers = 0;
    let weekUsers = 0;
    let monthUsers = 0;

    for (const u of allUsers) {
      totalXp += u.xp || 0;
      if (u.readingBook?.bookId) activeReaders++;
      if (u.studyPlace && places[u.studyPlace] !== undefined) {
        places[u.studyPlace]++;
      }
      const createdAt = u.createdAt ? new Date(u.createdAt) : null;
      if (createdAt && !Number.isNaN(createdAt.getTime())) {
        if (createdAt >= startOfToday) todayUsers++;
        if (createdAt >= startOfWeek) weekUsers++;
        if (createdAt >= startOfMonth) monthUsers++;
      }
    }
    const topUsers = [...allUsers]
      .sort((a, b) => (b.xp || 0) - (a.xp || 0))
      .slice(0, 5);
    const recentUsers = [...allUsers]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 5);
    return {
      totalUsers: allUsers.length,
      todayUsers,
      weekUsers,
      monthUsers,
      studyPlaces: places,
      activeReaders,
      totalXp,
      avgXp: allUsers.length ? Math.round(totalXp / allUsers.length) : 0,
      topUsers,
      recentUsers,
    };
  }

  const [
    totalUsers,
    todayUsers,
    weekUsers,
    monthUsers,
    studyPlaces,
    activeReaders,
    totalXpData,
    topUsers,
    recentUsers,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ createdAt: { $gte: startOfToday } }),
    User.countDocuments({ createdAt: { $gte: startOfWeek } }),
    User.countDocuments({ createdAt: { $gte: startOfMonth } }),
    User.aggregate([
      {
        $group: {
          _id: "$studyPlace",
          count: { $sum: 1 },
        },
      },
    ]),
    User.countDocuments({ "readingBook.bookId": { $exists: true, $ne: "" } }),
    User.aggregate([
      {
        $group: {
          _id: null,
          totalXp: { $sum: "$xp" },
          avgXp: { $avg: "$xp" },
        },
      },
    ]),
    User.find({}, "firstName lastName username telegramUsername xp rank studyPlace isPro proUntil")
      .sort({ xp: -1 })
      .limit(5)
      .lean(),
    User.find({}, "firstName lastName username telegramUsername studyPlace createdAt isPro proUntil")
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
  ]);

  const places = { maktab: 0, institut: 0, ustoz: 0 };
  for (const item of studyPlaces) {
    if (item._id && places[item._id] !== undefined) {
      places[item._id] = item.count;
    }
  }

  return {
    totalUsers,
    todayUsers,
    weekUsers,
    monthUsers,
    studyPlaces: places,
    activeReaders,
    totalXp: totalXpData[0]?.totalXp || 0,
    avgXp: Math.round(totalXpData[0]?.avgXp || 0),
    topUsers,
    recentUsers,
  };
}

// Quizlar statistikasi
export async function getQuizStats() {
  const octagon = getOctagonStats();

  if (!isDbConnected()) {
    const allQuizzes = listMemoryQuizzes();
    const allSessions = listMemorySessions();
    const totalPlays = allQuizzes.reduce((acc, q) => acc + (q.playCount || 0), 0);
    const activeSessions = allSessions.filter((s) =>
      ["waiting", "active", "question", "answer"].includes(s.status),
    ).length;
    return {
      totalQuizzes: allQuizzes.length,
      publicQuizzes: allQuizzes.filter((q) => q.isPublic).length,
      privateQuizzes: allQuizzes.filter((q) => !q.isPublic).length,
      totalPlays,
      avgQuestions: allQuizzes.length
        ? Math.round(
            allQuizzes.reduce((acc, q) => acc + (q.questions?.length || 0), 0) /
              allQuizzes.length,
          )
        : 0,
      totalSessions: allSessions.length,
      activeSessions,
      octagon,
      topQuizzes: [...allQuizzes]
        .sort((a, b) => (b.playCount || 0) - (a.playCount || 0))
        .slice(0, 5),
      recentQuizzes: allQuizzes.slice(0, 3),
    };
  }

  const [
    totalQuizzes,
    publicQuizzes,
    privateQuizzes,
    playCountData,
    totalSessions,
    activeSessions,
    topQuizzes,
    recentQuizzes,
  ] = await Promise.all([
    QuizGame.countDocuments(),
    QuizGame.countDocuments({ isPublic: true }),
    QuizGame.countDocuments({ isPublic: false }),
    QuizGame.aggregate([
      {
        $group: {
          _id: null,
          totalPlays: { $sum: "$playCount" },
          avgQuestions: { $avg: { $size: "$questions" } },
        },
      },
    ]),
    GameSession.countDocuments(),
    GameSession.countDocuments({
      status: { $in: ["waiting", "active", "question", "answer"] },
    }),
    QuizGame.find({}, "title playCount questions isPublic")
      .sort({ playCount: -1 })
      .limit(5)
      .lean(),
    QuizGame.find({}, "title host createdAt")
      .populate("host", "firstName lastName")
      .sort({ createdAt: -1 })
      .limit(3)
      .lean(),
  ]);

  return {
    totalQuizzes,
    publicQuizzes,
    privateQuizzes,
    totalPlays: playCountData[0]?.totalPlays || 0,
    avgQuestions: Math.round(playCountData[0]?.avgQuestions || 0),
    totalSessions,
    activeSessions,
    octagon,
    topQuizzes,
    recentQuizzes,
  };
}

// OTP / Login statistikasi
export async function getOtpStats() {
  if (!isDbConnected()) {
    return getMemoryOtpStats();
  }
  const now = new Date();
  const startOfToday = getTashkentStartOfToday();
  const startOfMonth = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [
    totalOtps,
    verifiedOtps,
    claimedOtps,
    pendingOtps,
    expiredOtps,
    todayOtps,
    monthOtps,
  ] = await Promise.all([
    OTP.countDocuments(),
    OTP.countDocuments({ verified: true }),
    OTP.countDocuments({ isClaimed: true }),
    OTP.countDocuments({ verified: false, expiresAt: { $gt: now } }),
    OTP.countDocuments({ verified: false, expiresAt: { $lte: now } }),
    OTP.countDocuments({ createdAt: { $gte: startOfToday } }),
    OTP.countDocuments({ createdAt: { $gte: startOfMonth } }),
  ]);

  const conversionRate =
    totalOtps > 0 ? Math.round((verifiedOtps / totalOtps) * 100) : 0;

  return {
    totalOtps,
    verifiedOtps,
    claimedOtps,
    pendingOtps,
    expiredOtps,
    todayOtps,
    monthOtps,
    conversionRate,
  };
}

// Server va tizim parametrlari
export function getServerStats() {
  const uptimeSeconds = Math.floor(process.uptime());
  const days = Math.floor(uptimeSeconds / (24 * 3600));
  const hours = Math.floor((uptimeSeconds % (24 * 3600)) / 3600);
  const minutes = Math.floor((uptimeSeconds % 3600) / 60);
  const seconds = uptimeSeconds % 60;

  const mem = process.memoryUsage();
  const heapUsedMB = (mem.heapUsed / 1024 / 1024).toFixed(1);
  const heapTotalMB = (mem.heapTotal / 1024 / 1024).toFixed(1);
  const rssMB = (mem.rss / 1024 / 1024).toFixed(1);
  const totalSystemMemGB = (os.totalmem() / 1024 / 1024 / 1024).toFixed(1);
  const freeSystemMemGB = (os.freemem() / 1024 / 1024 / 1024).toFixed(1);

  const dbStateMap = {
    0: "🔴 Uzilgan (Disconnected)",
    1: "🟢 Bog'langan (Connected)",
    2: "🟡 Ulanmoqda (Connecting)",
    3: "🟠 Uzilmoqda (Disconnecting)",
  };

  return {
    uptime: `${days > 0 ? `${days}k ` : ""}${hours}s ${minutes}m ${seconds}s`,
    memory: {
      heapUsedMB,
      heapTotalMB,
      rssMB,
      totalSystemMemGB,
      freeSystemMemGB,
    },
    nodeVersion: process.version,
    platform: `${process.platform} (${process.arch})`,
    dbStatus: dbStateMap[mongoose.connection.readyState] || "Noma'lum",
    timestamp: formatTashkentTime(new Date()),
  };
}

// Barcha asosiy ko'rsatkichlarni bitta umumiy ob'ektga yig'ish (Dashboard)
export async function getFullDashboardStats() {
  const [online, traffic, users, quizzes, otp, server] = await Promise.all([
    getOnlineStats(),
    getTrafficStats(),
    getUserStats(),
    getQuizStats(),
    getOtpStats(),
    getServerStats(),
  ]);

  return {
    online,
    traffic,
    users,
    quizzes,
    otp,
    server,
  };
}
