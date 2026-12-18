import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import OTP from "../db/OTP/otp.js";
import QuizGame from "../db/Quiz/QuizGame.js";
import User, { hasActivePro } from "../db/User/User.js";
import { isDbConnected } from "../db/db.js";
import {
  calculateMemoryUserRank,
  createMemoryOtpSession,
  findMemoryOtpByToken,
  findMemoryQuizzesByHost,
  findMemoryUserByGoogleId,
  findMemoryUserByIdentifier,
  findMemoryUserByTelegramId,
  saveMemoryUser,
} from "../db/memoryStore.js";
import { env, JWT_SECRET } from "../config/env.js";
import { getBotUsername } from "../bot/bot.js";
import { sanitizeMediaUrl } from "../utils/safeUrl.js";
import { describeLoginDevice } from "../utils/loginDevice.js";
import { verifyTelegramInitData } from "../utils/telegramInitData.js";
import { verifyGoogleAccessToken } from "../utils/googleAuth.js";
import { isValidObjectId } from "../utils/validators.js";
import {
  ensureUsername,
  findUsernameConflict,
  getUsernameFormatError,
  normalizeUsernameInput,
  RESERVED_USERNAMES,
} from "../utils/username.js";
import { calculateLevel } from "../utils/levels.js";
import { getRankFromSnapshot } from "../services/rankService.js";
import { AUTH_COOKIE_NAME, DAY_MS, MINUTE_MS, STUDY_PLACES } from "../config/constants.js";

const JWT_TTL = "30d";
const AUTH_COOKIE_MAX_AGE_MS = 30 * DAY_MS;
const LOGIN_SESSION_TTL_MS = 10 * MINUTE_MS;
const ALREADY_REGISTERED_MSG = "Bu Telegram hisob allaqachon ro'yxatdan o'tgan.";
const LOGIN_LINK_USED_RESPONSE = Object.freeze({
  success: false,
  verified: false,
  expired: true,
  message: "Login havolasi allaqachon ishlatilgan.",
});

/** Mijozga yuborishdan oldin ichki (maxfiy) maydonlarsiz oddiy obyekt nusxasi. */
function toPlainUser(user) {
  const obj = user.toObject ? user.toObject() : { ...user };
  delete obj.recentQuizSessions;
  delete obj.coverImage; // muqova funksiyasi olib tashlangan — eski yozuvlardagi qiymat yuborilmaydi
  delete obj.__v;
  return obj;
}

function sanitizePublicUser(user, rank) {
  const obj = toPlainUser(user);
  delete obj.telegramId;
  delete obj.googleId; // kirish identifikatorlari va pochta boshqalarga ko'rsatilmaydi
  delete obj.email;
  delete obj.notificationsSeenAt; // shaxsiy holat — boshqalarga ko'rsatilmaydi
  // Faollik vaqti va obuna muddati ham shaxsiy: boshqalarga faqat "PRO bor/yo'q" ko'rinadi
  obj.isPro = hasActivePro(obj);
  delete obj.proUntil;
  delete obj.lastActiveAt;
  delete obj.updatedAt;
  obj.level = calculateLevel(obj.xp || 0);
  if (rank !== undefined) obj.rank = rank;
  return obj;
}

function sanitizeSelfUser(user, rank) {
  const obj = toPlainUser(user);
  const activePro = hasActivePro(obj);
  obj.isPro = activePro;
  obj.proUntil = activePro ? obj.proUntil || null : null;
  obj.level = calculateLevel(obj.xp || 0);
  if (rank !== undefined) obj.rank = rank;
  return obj;
}

const generateJwtToken = (user) => {
  return jwt.sign(
    {
      userId: user._id,
      telegramId: user.telegramId,
    },
    JWT_SECRET,
    { expiresIn: JWT_TTL },
  );
};

function isSecureRequest(req) {
  return (
    req?.secure ||
    req?.headers?.["x-forwarded-proto"] === "https" ||
    env.isProduction
  );
}

function getAuthCookieOptions(req) {
  const isHttps = isSecureRequest(req);
  return {
    httpOnly: true,
    sameSite: isHttps ? "none" : "lax",
    secure: isHttps,
    path: "/",
  };
}

function setAuthCookie(req, res, token) {
  if (!token) return;
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...getAuthCookieOptions(req),
    maxAge: AUTH_COOKIE_MAX_AGE_MS,
  });
}

function clearAuthCookie(req, res) {
  res.clearCookie(AUTH_COOKIE_NAME, getAuthCookieOptions(req));
}

/** Brauzer maxfiy kaliti bazada ochiq holda saqlanmaydi — faqat SHA-256 xeshi. */
function hashLoginSecret(secret) {
  return crypto.createHash("sha256").update(secret).digest("hex");
}

/**
 * So'rov login sessiyasini boshlagan brauzerdan kelganini tekshiradi.
 * Havoladagi token ochiq (botga yuboriladi), kalit esa faqat o'sha brauzerda bo'ladi —
 * havolani ko'rgan yoki qo'lga kiritgan boshqa odam login natijasini ololmaydi.
 */
function isLoginSecretValid(session, secret) {
  if (typeof secret !== "string" || !secret || secret.length > 128) return false;
  if (typeof session?.secretHash !== "string" || !session.secretHash) return false;
  const expected = Buffer.from(session.secretHash, "hex");
  const actual = Buffer.from(hashLoginSecret(secret), "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/** Admin panel bloklagan hisobga token berilmaydi. */
function sendBanned(res) {
  return res.status(403).json({
    success: false,
    code: "ACCOUNT_BANNED",
    message: "Hisobingiz administrator tomonidan bloklangan.",
  });
}

function sendAlreadyRegistered(res) {
  return res.status(409).json({ success: false, message: ALREADY_REGISTERED_MSG });
}

/** Login muvaffaqiyatli yakunlanganda: username, JWT, rank va cookie ni tayyorlaydi. */
async function issueLoginForUser(req, res, user, usernameHint) {
  await ensureUsername(user, usernameHint);
  const token = generateJwtToken(user);
  const rank = await calculateUserRank(user);
  setAuthCookie(req, res, token);
  return { token, user: sanitizeSelfUser(user, rank) };
}

// 1. Telegram login sessiyasini boshlash
export const initTelegramSession = async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    const rawToken = crypto.randomBytes(20).toString("hex");
    const loginSecret = crypto.randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + LOGIN_SESSION_TTL_MS);
    const sessionData = {
      token: rawToken,
      secretHash: hashLoginSecret(loginSecret),
      requestDevice: describeLoginDevice(req.headers["user-agent"]),
      expiresAt,
    };

    if (isDbConnected()) {
      await new OTP(sessionData).save();
    } else {
      createMemoryOtpSession(sessionData);
    }

    const botUsername = getBotUsername();
    if (!botUsername) {
      return res.status(500).json({
        success: false,
        message: "TELEGRAM_BOT_USERNAME muhit o'zgaruvchisi belgilanmagan.",
      });
    }
    const botUrl = `https://t.me/${botUsername}?start=${rawToken}`;

    return res.status(201).json({
      success: true,
      token: rawToken,
      // Faqat shu brauzerga beriladi: tekshirish va ro'yxatdan o'tishda talab qilinadi
      secret: loginSecret,
      botUrl,
      expiresAt,
    });
  } catch (error) {
    console.error("Init Telegram session xatosi:", error);
    return res.status(500).json({
      success: false,
      message: "Telegram sessiyasini yaratishda xatolik yuz berdi.",
    });
  }
};

// 2. Telegram sessiyasini tekshirish (Polling)
export const checkTelegramSession = async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    const { token, secret } = req.body || {};

    if (!token || typeof token !== "string" || token.length > 128) {
      return res.status(400).json({
        success: false,
        message: "Sessiya tokeni ko'rsatilmadi.",
      });
    }

    const dbOnline = isDbConnected();
    let session = null;
    let isDbSession = false;

    if (dbOnline) {
      session = await OTP.findOne({ token });
      if (session) {
        isDbSession = true;
      }
    }
    if (!session) {
      session = findMemoryOtpByToken(token);
    }

    // Kalit mos kelmasa — sessiya umuman yo'qdek javob (mavjudligini ham oshkor qilmaymiz)
    if (!session || !isLoginSecretValid(session, secret)) {
      return res.json({
        success: false,
        verified: false,
        notFound: true,
        expired: true,
        message: "Login sessiyasi topilmadi.",
      });
    }

    if (new Date(session.expiresAt) < new Date()) {
      return res.json({
        success: false,
        verified: false,
        expired: true,
        message: "Login havolasining muddati tugagan.",
      });
    }

    // Hali botda start bosilmagan
    if (!session.verified || !session.telegramId) {
      return res.json({
        success: true,
        verified: false,
        status: "waiting",
      });
    }

    if (session.isClaimed) {
      return res.json(LOGIN_LINK_USED_RESPONSE);
    }

    const cleanTelegramId = String(session.telegramId);

    // Botda tasdiqlangan: Foydalanuvchini bazadan qidiramiz
    const user = dbOnline
      ? await User.findOne({ telegramId: cleanTelegramId })
      : findMemoryUserByTelegramId(cleanTelegramId);

    if (user) {
      // Mavjud foydalanuvchi -> OTP sessiyasini atomik tarzda band qilamiz va JWT beramiz
      if (isDbSession) {
        const claimed = await OTP.findOneAndUpdate(
          { _id: session._id, isClaimed: { $ne: true } },
          { $set: { isClaimed: true } },
          { returnDocument: "after" },
        );
        if (!claimed) {
          return res.json(LOGIN_LINK_USED_RESPONSE);
        }
      } else {
        session.isClaimed = true;
      }

      if (user.isBanned === true) return sendBanned(res);
      const login = await issueLoginForUser(req, res, user);
      return res.json({
        success: true,
        verified: true,
        isNewUser: false,
        ...login,
      });
    }

    // Yangi foydalanuvchi -> Steplardan o'tishi kerak
    return res.json({
      success: true,
      verified: true,
      isNewUser: true,
      telegramData: {
        telegramId: cleanTelegramId,
        firstName: session.telegramFirstName,
        lastName: session.telegramLastName,
        username: session.telegramUsername,
      },
    });
  } catch (error) {
    console.error("Check Telegram session xatosi:", error);
    return res.status(500).json({
      success: false,
      message: "Sessiyani tekshirishda xatolik.",
    });
  }
};

// 2.1 Telegram Mini App orqali kirish: Telegram imzolagan initData bilan
export const loginWithTelegramWebApp = async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    const verified = verifyTelegramInitData(req.body?.initData, env.telegram.botToken);
    if (!verified) {
      return res.status(401).json({
        success: false,
        message: "Telegram ma'lumotlari tasdiqlanmadi. Ilovani qaytadan oching.",
      });
    }

    const tgUser = verified.user;
    const telegramId = String(tgUser.id);
    const dbOnline = isDbConnected();
    const user = dbOnline
      ? await User.findOne({ telegramId })
      : findMemoryUserByTelegramId(telegramId);

    if (user) {
      if (user.isBanned === true) return sendBanned(res);
      const login = await issueLoginForUser(req, res, user);
      return res.json({ success: true, isNewUser: false, ...login });
    }

    // Yangi foydalanuvchi: Telegram allaqachon tasdiqlagan — tayyor (tasdiqlangan) login
    // sessiyasi ochiladi va oddiy ro'yxatdan o'tish bosqichlari shu bilan yakunlanadi.
    const rawToken = crypto.randomBytes(20).toString("hex");
    const loginSecret = crypto.randomBytes(32).toString("base64url");
    const now = new Date();
    const sessionData = {
      token: rawToken,
      secretHash: hashLoginSecret(loginSecret),
      requestDevice: "Telegram Mini App",
      expiresAt: new Date(now.getTime() + LOGIN_SESSION_TTL_MS),
      telegramId,
      pendingTelegramId: telegramId,
      telegramUsername: typeof tgUser.username === "string" ? tgUser.username : "",
      telegramFirstName: typeof tgUser.first_name === "string" ? tgUser.first_name : "",
      telegramLastName: typeof tgUser.last_name === "string" ? tgUser.last_name : "",
      verified: true,
      verifiedAt: now,
    };
    if (dbOnline) {
      await new OTP(sessionData).save();
    } else {
      Object.assign(createMemoryOtpSession(sessionData), sessionData);
    }

    return res.json({
      success: true,
      isNewUser: true,
      token: rawToken,
      secret: loginSecret,
      telegramData: {
        telegramId,
        firstName: sessionData.telegramFirstName,
        lastName: sessionData.telegramLastName,
        username: sessionData.telegramUsername,
      },
    });
  } catch (error) {
    console.error("Telegram Web App login xatosi:", error);
    return res.status(500).json({
      success: false,
      message: "Telegram orqali kirishda xatolik yuz berdi.",
    });
  }
};

/**
 * Ro'yxatdan o'tish formasi — Telegram va Google uchun bir xil.
 * Xato bo'lsa { error }, aks holda tozalangan { profile } qaytaradi.
 */
function parseRegistrationProfile(body) {
  const { firstName, lastName, profilePic, studyPlace, course } = body || {};
  if (
    typeof firstName !== "string" ||
    typeof studyPlace !== "string" ||
    typeof course !== "string" ||
    !firstName.trim() ||
    !studyPlace.trim() ||
    !course.trim()
  ) {
    return { error: "Barcha maydonlarni to'ldirish shart!" };
  }

  if (!STUDY_PLACES.includes(studyPlace)) {
    return { error: "Noto'g'ri ta'lim maskani tanlandi." };
  }

  return {
    profile: {
      firstName: firstName.trim().slice(0, 50),
      // Familiya ixtiyoriy
      lastName: typeof lastName === "string" ? lastName.trim().slice(0, 50) : "",
      profilePic: typeof profilePic === "string" ? sanitizeMediaUrl(profilePic, "") : "",
      studyPlace,
      course: course.trim().slice(0, 40),
    },
  };
}

/**
 * Tasdiqlangan, ishlatilmagan va muddati o'tmagan login sessiyasini atomik band qiladi.
 * dbFilter / matchesMemory sessiya qaysi kirish usuliga tegishli ekanini tekshiradi.
 */
async function claimVerifiedSession({ token, secret, dbFilter, matchesMemory }) {
  const cleanToken = token.trim();

  if (isDbConnected()) {
    const session = await OTP.findOneAndUpdate(
      {
        token: cleanToken,
        secretHash: hashLoginSecret(secret),
        verified: true,
        isClaimed: { $ne: true },
        expiresAt: { $gt: new Date() },
        ...dbFilter,
      },
      { $set: { isClaimed: true } },
      { returnDocument: "after" },
    );
    if (session) return session;
  }

  const memSession = findMemoryOtpByToken(cleanToken);
  if (
    memSession &&
    isLoginSecretValid(memSession, secret) &&
    memSession.verified &&
    !memSession.isClaimed &&
    new Date(memSession.expiresAt) > new Date() &&
    matchesMemory(memSession)
  ) {
    memSession.isClaimed = true;
    return memSession;
  }
  return null;
}

/**
 * Yangi foydalanuvchini yaratadi. identity — { telegramId, ... } yoki { googleId, ... }.
 * Shu hisob allaqachon ro'yxatdan o'tgan bo'lsa null qaytaradi.
 */
async function createRegisteredUser(identity, profile) {
  const byGoogle = Boolean(identity.googleId);
  const data = { ...identity, ...profile };

  if (isDbConnected()) {
    const existing = await User.findOne(
      byGoogle ? { googleId: identity.googleId } : { telegramId: identity.telegramId },
    );
    if (existing) return null;

    const user = new User(data);
    try {
      await user.save();
    } catch (saveErr) {
      if (saveErr?.code === 11000) return null;
      throw saveErr;
    }
    return user;
  }

  const existing = byGoogle
    ? findMemoryUserByGoogleId(identity.googleId)
    : findMemoryUserByTelegramId(identity.telegramId);
  if (existing) return null;
  return saveMemoryUser(data);
}

// 3. Yangi foydalanuvchi ma'lumotlarini to'ldirib ro'yxatdan o'tishi
export const registerTelegramUser = async (req, res) => {
  try {
    const { token, secret, telegramId } = req.body || {};

    if (
      (typeof telegramId !== "string" && typeof telegramId !== "number") ||
      !String(telegramId).trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Barcha maydonlarni to'ldirish shart!",
      });
    }

    const { error, profile } = parseRegistrationProfile(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    const cleanTelegramId = String(telegramId).trim();

    // Sessiya tokeni majburiy: faqat botda tasdiqlangan, ishlatilmagan va muddati o'tmagan sessiya qabul qilinadi
    if (typeof token !== "string" || !token.trim()) {
      return res.status(400).json({
        success: false,
        message: "Tasdiqlangan Telegram sessiya tokeni talab qilinadi.",
      });
    }

    if (typeof secret !== "string" || !secret || secret.length > 128) {
      return res.status(400).json({
        success: false,
        message: "Tasdiqlangan va faol Telegram sessiyasi topilmadi.",
      });
    }

    const session = await claimVerifiedSession({
      token,
      secret,
      dbFilter: { telegramId: cleanTelegramId },
      matchesMemory: (s) => String(s.telegramId) === cleanTelegramId,
    });

    if (!session) {
      return res.status(400).json({
        success: false,
        message: "Tasdiqlangan va faol Telegram sessiyasi topilmadi.",
      });
    }

    const cleanTelegramUsername =
      typeof session.telegramUsername === "string"
        ? session.telegramUsername.replace(/^@/, "").trim().slice(0, 64)
        : "";

    const user = await createRegisteredUser({ telegramId: cleanTelegramId }, profile);
    if (!user) {
      return sendAlreadyRegistered(res);
    }

    // Telegram @nomi bo'sh bo'lmasa, sayt username'i shundan yasaladi (band bo'lsa ismdan)
    const login = await issueLoginForUser(req, res, user, {
      telegramUsername: cleanTelegramUsername,
    });
    return res.status(201).json({
      success: true,
      message: "Muvaffaqiyatli ro'yxatdan o'tdingiz!",
      ...login,
    });
  } catch (error) {
    console.error("Register telegram user xatosi:", error);
    return res.status(500).json({
      success: false,
      message: "Foydalanuvchini ro'yxatdan o'tkazishda xatolik.",
    });
  }
};

// ===================== GOOGLE =====================

const GOOGLE_NOT_CONFIGURED_MSG = "Google orqali kirish hozircha sozlanmagan.";
const GOOGLE_ALREADY_REGISTERED_MSG = "Bu Google hisob allaqachon ro'yxatdan o'tgan.";
const GOOGLE_SESSION_MISSING_MSG =
  "Google sessiyasi topilmadi yoki muddati tugagan. Qaytadan Google orqali kiring.";

// Frontend Google oynasini shu Client ID bilan ochadi
export const getGoogleAuthConfig = (req, res) => {
  res.set("Cache-Control", "no-store");
  return res.json({ success: true, clientId: env.google.clientId || "" });
};

// 4. Google orqali kirish: Google OAuth oynasi bergan access token bilan
export const loginWithGoogle = async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    if (!env.google.clientId) {
      return res.status(503).json({ success: false, message: GOOGLE_NOT_CONFIGURED_MSG });
    }

    const google = await verifyGoogleAccessToken(req.body?.accessToken, env.google.clientId);
    if (!google) {
      return res.status(401).json({
        success: false,
        message: "Google hisobi tasdiqlanmadi. Qaytadan urinib ko'ring.",
      });
    }

    const dbOnline = isDbConnected();
    const user = dbOnline
      ? await User.findOne({ googleId: google.googleId })
      : findMemoryUserByGoogleId(google.googleId);

    if (user) {
      if (user.isBanned === true) return sendBanned(res);
      const login = await issueLoginForUser(req, res, user);
      return res.json({ success: true, isNewUser: false, ...login });
    }

    // Yangi foydalanuvchi: Google tasdiqlagan — Telegram Mini App'dagidek tayyor (tasdiqlangan)
    // sessiya ochiladi, ro'yxatdan o'tish bosqichlari shu sessiya bilan yakunlanadi.
    // Google hisobi faqat sessiyada saqlanadi — mijoz uni ro'yxatdan o'tishda almashtira olmaydi.
    const rawToken = crypto.randomBytes(20).toString("hex");
    const loginSecret = crypto.randomBytes(32).toString("base64url");
    const now = new Date();
    const sessionData = {
      token: rawToken,
      secretHash: hashLoginSecret(loginSecret),
      requestDevice: "Google",
      expiresAt: new Date(now.getTime() + LOGIN_SESSION_TTL_MS),
      googleId: google.googleId,
      googleEmail: google.email,
      verified: true,
      verifiedAt: now,
    };
    if (dbOnline) {
      await new OTP(sessionData).save();
    } else {
      Object.assign(createMemoryOtpSession(sessionData), sessionData);
    }

    return res.json({
      success: true,
      isNewUser: true,
      token: rawToken,
      secret: loginSecret,
      googleData: {
        firstName: google.firstName,
        lastName: google.lastName,
        email: google.email,
      },
    });
  } catch (error) {
    console.error("Google login xatosi:", error);
    return res.status(500).json({
      success: false,
      message: "Google orqali kirishda xatolik yuz berdi.",
    });
  }
};

// 4.1 Google bilan kelgan yangi foydalanuvchi bosqichlarni to'ldirib ro'yxatdan o'tadi
export const registerGoogleUser = async (req, res) => {
  try {
    const { token, secret } = req.body || {};

    const { error, profile } = parseRegistrationProfile(req.body);
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    if (
      typeof token !== "string" ||
      !token.trim() ||
      typeof secret !== "string" ||
      !secret ||
      secret.length > 128
    ) {
      return res.status(400).json({ success: false, message: GOOGLE_SESSION_MISSING_MSG });
    }

    const session = await claimVerifiedSession({
      token,
      secret,
      dbFilter: { googleId: { $type: "string", $ne: "" } },
      matchesMemory: (s) => typeof s.googleId === "string" && s.googleId !== "",
    });
    if (!session) {
      return res.status(400).json({ success: false, message: GOOGLE_SESSION_MISSING_MSG });
    }

    const identity = { googleId: String(session.googleId) };
    if (session.googleEmail) identity.email = session.googleEmail;

    const user = await createRegisteredUser(identity, profile);
    if (!user) {
      return res.status(409).json({ success: false, message: GOOGLE_ALREADY_REGISTERED_MSG });
    }

    const login = await issueLoginForUser(req, res, user);
    return res.status(201).json({
      success: true,
      message: "Muvaffaqiyatli ro'yxatdan o'tdingiz!",
      ...login,
    });
  } catch (error) {
    console.error("Register google user xatosi:", error);
    return res.status(500).json({
      success: false,
      message: "Foydalanuvchini ro'yxatdan o'tkazishda xatolik.",
    });
  }
};

// Foydalanuvchining real reytingdagi o'rnini (rank) hisoblash
export const calculateUserRank = async (user) => {
  if (!user) return 1;
  if (!isDbConnected()) {
    return calculateMemoryUserRank(user);
  }
  try {
    // Tezkor yo'l: xotiradagi saralangan nusxadan binar qidiruv (rankService.js)
    const fastRank = await getRankFromSnapshot(user);
    if (fastRank !== null) return fastRank;

    const curXp = user.xp || 0;
    const curSolved = user.solvedQuizzes || 0;

    const higherCount = await User.countDocuments({
      $or: [
        { xp: { $gt: curXp } },
        {
          xp: curXp,
          solvedQuizzes: { $gt: curSolved },
        },
        {
          xp: curXp,
          solvedQuizzes: curSolved,
          createdAt: { $lt: user.createdAt },
        },
      ],
    });
    return higherCount + 1;
  } catch (err) {
    console.error("calculateUserRank xatosi:", err);
    return 1;
  }
};

// 4. Joriy tizimga kirgan foydalanuvchi ma'lumotlarini olish (JWT orqali)
export const getMe = async (req, res) => {
  try {
    const user = req.user;
    const rank = await calculateUserRank(user);
    const userObj = sanitizeSelfUser(user, rank);

    if (req.authToken) {
      setAuthCookie(req, res, req.authToken);
    }

    // Token faqat cookie orqali kelganda qaytariladi: localStorage tozalangan bo'lsa
    // frontend uni qayta tiklaydi (socket va Authorization header uchun).
    // Bearer bilan kelganda mijozda token allaqachon bor — qayta yuborilmaydi.
    const shouldReturnToken = req.authToken && req.authTokenSource === "cookie";

    return res.json({
      success: true,
      user: userObj,
      ...(shouldReturnToken ? { token: req.authToken } : {}),
    });
  } catch (error) {
    console.error("getProfile error:", error);
    return res.status(500).json({
      success: false,
      message: "Profil ma'lumotlarini olishda xatolik.",
    });
  }
};

export const logoutSession = (req, res) => {
  clearAuthCookie(req, res);
  return res.json({ success: true });
};

// 5. Profilni tahrirlash
export const updateProfile = async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      username,
      profilePic,
      bio,
      studyPlace,
      course,
    } = req.body;
    const user = req.user;
    const dbOnline = isDbConnected();

    if (typeof firstName === "string" && firstName.trim()) {
      user.firstName = firstName.trim().slice(0, 50);
    }
    // Familiya ixtiyoriy: bo'sh yuborilsa o'chiriladi
    if (typeof lastName === "string") {
      user.lastName = lastName.trim().slice(0, 50);
    }
    if (typeof profilePic === "string" && profilePic.trim()) {
      const safePic = sanitizeMediaUrl(profilePic, null);
      if (safePic === null) {
        return res.status(400).json({
          success: false,
          message: "Profil rasmi URL manzili noto'g'ri formatda.",
        });
      }
      user.profilePic = safePic;
    }

    if (username !== undefined) {
      if (typeof username !== "string") {
        return res.status(400).json({
          success: false,
          message: "Username noto'g'ri formatda.",
        });
      }
      const cleanUsername = normalizeUsernameInput(username);
      // Bo'sh bo'lmagan, lekin tozalangach hech narsa qolmagan qiymat (masalan, "@@" yoki
      // faqat ruxsat etilmagan belgilar) avval jimgina e'tiborsiz qoldirilardi
      if (!cleanUsername && username.replace(/^@+/, "").trim()) {
        return res.status(400).json({
          success: false,
          message: getUsernameFormatError(cleanUsername) || "Username noto'g'ri formatda.",
        });
      }
      if (cleanUsername) {
        const formatError = getUsernameFormatError(cleanUsername);
        if (formatError) {
          return res.status(400).json({ success: false, message: formatError });
        }
        if (
          RESERVED_USERNAMES.has(cleanUsername) ||
          (await findUsernameConflict(cleanUsername, user._id))
        ) {
          return res.status(400).json({
            success: false,
            message: "Bu username band!",
          });
        }

        user.username = cleanUsername;
      }
    }

    if (typeof bio === "string") user.bio = bio.trim().slice(0, 300);
    if (typeof studyPlace === "string" && STUDY_PLACES.includes(studyPlace)) {
      user.studyPlace = studyPlace;
    }
    if (typeof course === "string" && course.trim()) {
      user.course = course.trim().slice(0, 40);
    }

    if (dbOnline && typeof user.save === "function") {
      await user.save();
    } else {
      saveMemoryUser(user);
    }

    const rank = await calculateUserRank(user);
    const userObj = sanitizeSelfUser(user, rank);

    return res.json({
      success: true,
      message: "Profil muvaffaqiyatli yangilandi",
      user: userObj,
    });
  } catch (error) {
    // Tekshiruv va saqlash orasida boshqa foydalanuvchi shu username'ni olib qo'ygan
    if (error?.code === 11000 && error?.keyPattern?.username) {
      return res.status(400).json({ success: false, message: "Bu username band!" });
    }
    console.error("updateProfile xatosi:", error);
    return res.status(500).json({
      success: false,
      message: "Profilni yangilashda xatolik yuz berdi.",
    });
  }
};

// 5.1 Username mavjudligini real vaqtda tekshirish
export const checkUsernameAvailability = async (req, res) => {
  try {
    const rawUsername = req.params.username || "";
    if (typeof rawUsername !== "string") {
      return res.status(400).json({
        success: false,
        available: false,
        message: "Username noto'g'ri formatda.",
      });
    }
    const cleanUsername = normalizeUsernameInput(rawUsername);
    const formatError = getUsernameFormatError(cleanUsername);
    if (formatError) {
      return res.status(400).json({
        success: false,
        available: false,
        message: formatError,
      });
    }

    if (RESERVED_USERNAMES.has(cleanUsername)) {
      return res.json({
        success: true,
        available: false,
        message: "Bu band",
      });
    }

    // Foydalanuvchining o'z joriy username-i bo'lsa
    if (
      req.user &&
      req.user.username &&
      req.user.username.toLowerCase() === cleanUsername
    ) {
      return res.json({
        success: true,
        available: true,
        isSelf: true,
        message: "Bu sizning joriy username-ingiz.",
      });
    }

    const existingUser = await findUsernameConflict(cleanUsername, req.user?._id);
    if (existingUser) {
      return res.json({
        success: true,
        available: false,
        message: "Bu band",
      });
    }

    return res.json({
      success: true,
      available: true,
      message: "Username bo'sh",
    });
  } catch (error) {
    console.error("checkUsernameAvailability xatosi:", error);
    return res.status(500).json({
      success: false,
      message: "Server xatosi.",
    });
  }
};

// 6. Boshqa foydalanuvchi profilini olish (ID yoki username orqali)
export const getUserProfileById = async (req, res) => {
  try {
    const { idOrUsername } = req.params;
    if (!idOrUsername || typeof idOrUsername !== "string") {
      return res.status(400).json({
        success: false,
        message: "Foydalanuvchi identifikatori ko'rsatilmadi.",
      });
    }

    let user = null;
    const cleanUsername = idOrUsername.replace(/^@/, "").trim();

    if (isDbConnected()) {
      if (isValidObjectId(cleanUsername)) {
        user = await User.findById(cleanUsername);
      }

      // Faqat username bo'yicha: telegramId orqali qidirish begona odamga istalgan Telegram
      // hisobi saytda ro'yxatdan o'tganini tekshirish imkonini berardi (maxfiylik)
      if (!user) {
        user = await User.findOne({ username: cleanUsername.toLowerCase() });
      }
    } else {
      user = findMemoryUserByIdentifier(cleanUsername, { includeTelegramId: false });
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Foydalanuvchi topilmadi.",
      });
    }

    const rank = await calculateUserRank(user);
    const userObj = sanitizePublicUser(user, rank);
    // Boshqalarga faqat ommaviy o'yinlar soni ko'rsatiladi
    const isOwner = req.user && String(req.user._id) === String(user._id);
    userObj.createdGamesCount = isDbConnected()
      ? await QuizGame.countDocuments({
          host: user._id,
          ...(isOwner ? {} : { isPublic: true }),
        })
      : findMemoryQuizzesByHost(user._id).filter(
          (q) => isOwner || q.isPublic !== false,
        ).length;

    return res.json({
      success: true,
      user: userObj,
    });
  } catch (error) {
    console.error("getUserProfileById xatosi:", error);
    return res.status(500).json({
      success: false,
      message: "Foydalanuvchi ma'lumotlarini olishda xatolik yuz berdi.",
    });
  }
};
