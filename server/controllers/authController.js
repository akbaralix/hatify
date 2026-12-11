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
  findMemoryUserByIdentifier,
  findMemoryUserByTelegramId,
  saveMemoryUser,
} from "../db/memoryStore.js";
import { env, JWT_SECRET } from "../config/env.js";
import { getBotUsername } from "../bot/bot.js";
import { sanitizeMediaUrl } from "../utils/safeUrl.js";
import { describeLoginDevice } from "../utils/loginDevice.js";
import { verifyTelegramInitData } from "../utils/telegramInitData.js";
import { escapeRegex, isValidObjectId } from "../utils/validators.js";
import {
  ensureUsername,
  findUsernameConflict,
  getUsernameFormatError,
  normalizeUsernameInput,
  RESERVED_USERNAMES,
} from "../utils/username.js";
import { calculateLevel } from "../utils/levels.js";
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
  delete obj.notificationsSeenAt; // shaxsiy holat — boshqalarga ko'rsatilmaydi
  obj.isPro = hasActivePro(obj);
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

function sendAlreadyRegistered(res) {
  return res.status(409).json({ success: false, message: ALREADY_REGISTERED_MSG });
}

/** Login muvaffaqiyatli yakunlanganda: username, JWT, rank va cookie ni tayyorlaydi. */
async function issueLoginForUser(req, res, user) {
  await ensureUsername(user);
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

// 3. Yangi foydalanuvchi ma'lumotlarini to'ldirib ro'yxatdan o'tishi
export const registerTelegramUser = async (req, res) => {
  try {
    const {
      token,
      secret,
      telegramId,
      firstName,
      lastName,
      profilePic,
      studyPlace,
      course,
    } = req.body;

    if (
      typeof firstName !== "string" ||
      typeof lastName !== "string" ||
      typeof studyPlace !== "string" ||
      typeof course !== "string" ||
      (typeof telegramId !== "string" && typeof telegramId !== "number") ||
      !String(telegramId).trim() ||
      !firstName.trim() ||
      !lastName.trim() ||
      !studyPlace.trim() ||
      !course.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Barcha maydonlarni to'ldirish shart!",
      });
    }

    if (!STUDY_PLACES.includes(studyPlace)) {
      return res.status(400).json({
        success: false,
        message: "Noto'g'ri ta'lim maskani tanlandi.",
      });
    }

    const cleanTelegramId = String(telegramId).trim();
    const cleanFirstName = firstName.trim().slice(0, 50);
    const cleanLastName = lastName.trim().slice(0, 50);
    const cleanProfilePic =
      typeof profilePic === "string" ? sanitizeMediaUrl(profilePic, "") : "";
    const cleanCourse = course.trim().slice(0, 40);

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

    const cleanToken = token.trim();
    const dbOnline = isDbConnected();
    let session = null;

    if (dbOnline) {
      session = await OTP.findOneAndUpdate(
        {
          token: cleanToken,
          secretHash: hashLoginSecret(secret),
          telegramId: cleanTelegramId,
          verified: true,
          isClaimed: { $ne: true },
          expiresAt: { $gt: new Date() },
        },
        { $set: { isClaimed: true } },
        { returnDocument: "after" },
      );
    }

    if (!session) {
      const memSession = findMemoryOtpByToken(cleanToken);
      if (
        memSession &&
        isLoginSecretValid(memSession, secret) &&
        memSession.verified &&
        !memSession.isClaimed &&
        new Date(memSession.expiresAt) > new Date() &&
        String(memSession.telegramId) === cleanTelegramId
      ) {
        memSession.isClaimed = true;
        session = memSession;
      }
    }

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

    let user;
    if (dbOnline) {
      const existingUser = await User.findOne({ telegramId: cleanTelegramId });
      if (existingUser) {
        return sendAlreadyRegistered(res);
      }

      user = new User({
        telegramId: cleanTelegramId,
        telegramUsername: cleanTelegramUsername,
        firstName: cleanFirstName,
        lastName: cleanLastName,
        profilePic: cleanProfilePic,
        studyPlace,
        course: cleanCourse,
      });

      try {
        await user.save();
      } catch (saveErr) {
        if (saveErr?.code === 11000) {
          return sendAlreadyRegistered(res);
        }
        throw saveErr;
      }
    } else {
      const existing = findMemoryUserByTelegramId(cleanTelegramId);
      if (existing) {
        return sendAlreadyRegistered(res);
      }
      user = saveMemoryUser({
        telegramId: cleanTelegramId,
        telegramUsername: cleanTelegramUsername,
        firstName: cleanFirstName,
        lastName: cleanLastName,
        profilePic: cleanProfilePic,
        studyPlace,
        course: cleanCourse,
      });
    }

    const login = await issueLoginForUser(req, res, user);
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

// Foydalanuvchining real reytingdagi o'rnini (rank) hisoblash
export const calculateUserRank = async (user) => {
  if (!user) return 1;
  if (!isDbConnected()) {
    return calculateMemoryUserRank(user);
  }
  try {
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
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Avtorizatsiyadan o'tilmagan.",
      });
    }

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
    if (typeof lastName === "string" && lastName.trim()) {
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
        user.telegramUsername = cleanUsername;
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
    const rawUsername = req.params.username || req.query.username || "";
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
      ((req.user.username &&
        req.user.username.toLowerCase() === cleanUsername) ||
        (req.user.telegramUsername &&
          req.user.telegramUsername.toLowerCase() === cleanUsername))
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

      if (!user) {
        const usernameRegex = new RegExp(
          `^${escapeRegex(cleanUsername)}$`,
          "i",
        );
        user = await User.findOne({
          $or: [
            { username: cleanUsername.toLowerCase() },
            { telegramUsername: usernameRegex },
            { telegramId: cleanUsername },
          ],
        });
      }
    } else {
      user = findMemoryUserByIdentifier(cleanUsername);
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
          isOfficial: { $ne: true },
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
