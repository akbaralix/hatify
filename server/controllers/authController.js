import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import OTP from "../db/OTP/otp.js";
import QuizGame from "../db/Quiz/QuizGame.js";
import User, { hasActivePro } from "../db/User/User.js";
import { env, JWT_SECRET } from "../config/env.js";
import { getBotUsername, notifyAdminGoogleLogin } from "../bot/bot.js";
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
import { AUTH_COOKIE_NAME, DAY_MS, MINUTE_MS, STUDY_COURSES, STUDY_PLACES } from "../config/constants.js";

const JWT_TTL = "30d";
const AUTH_COOKIE_MAX_AGE_MS = 30 * DAY_MS;
const LOGIN_SESSION_TTL_MS = 10 * MINUTE_MS;
// Hisob tasdiqlangach, ro'yxatdan o'tish bosqichlarini shoshilmasdan to'ldirish uchun
const REGISTRATION_TTL_MS = 30 * MINUTE_MS;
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
    await new OTP({
      token: rawToken,
      secretHash: hashLoginSecret(loginSecret),
      requestDevice: describeLoginDevice(req.headers["user-agent"]),
      expiresAt,
    }).save();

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

    const session = await OTP.findOne({ token });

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
    const user = await User.findOne({ telegramId: cleanTelegramId });

    if (user) {
      // Mavjud foydalanuvchi -> OTP sessiyasini atomik tarzda band qilamiz va JWT beramiz
      const claimed = await OTP.findOneAndUpdate(
        { _id: session._id, isClaimed: { $ne: true } },
        { $set: { isClaimed: true } },
        { returnDocument: "after" },
      );
      if (!claimed) {
        return res.json(LOGIN_LINK_USED_RESPONSE);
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

    // Yangi foydalanuvchi -> Steplardan o'tishi kerak. Muddat tasdiqlangan paytdan hisoblanadi:
    // qayta-qayta tekshirish uni cheksiz uzaytirmaydi
    const verifiedAt = new Date(session.verifiedAt || Date.now()).getTime();
    await OTP.updateOne(
      { _id: session._id },
      { $set: { expiresAt: new Date(verifiedAt + REGISTRATION_TTL_MS) } },
    );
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
    const user = await User.findOne({ telegramId });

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
      expiresAt: new Date(now.getTime() + REGISTRATION_TTL_MS),
      telegramId,
      pendingTelegramId: telegramId,
      telegramUsername: typeof tgUser.username === "string" ? tgUser.username : "",
      telegramFirstName: typeof tgUser.first_name === "string" ? tgUser.first_name : "",
      telegramLastName: typeof tgUser.last_name === "string" ? tgUser.last_name : "",
      verified: true,
      verifiedAt: now,
    };
    await new OTP(sessionData).save();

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

const COURSE_REQUIRED_MSG = "Sinf yoki kursingizni tanlang.";

/**
 * Ro'yxatdan o'tish formasi — Telegram va Google uchun bir xil.
 * Xato bo'lsa { error }, aks holda tozalangan { profile } qaytaradi.
 */
function parseRegistrationProfile(body) {
  const { firstName, lastName, profilePic, studyPlace, course } = body || {};
  if (
    typeof firstName !== "string" ||
    typeof studyPlace !== "string" ||
    !firstName.trim() ||
    !studyPlace.trim()
  ) {
    return { error: "Barcha maydonlarni to'ldirish shart!" };
  }

  if (!STUDY_PLACES.includes(studyPlace)) {
    return { error: "Noto'g'ri ta'lim maskani tanlandi." };
  }
  const isCourseValid = STUDY_COURSES[studyPlace].includes(course);
  // Ustozning dars beradigan joyi majburiy emas: sahifaning eski nusxasi uni yubormaydi
  if (studyPlace !== "ustoz" && !isCourseValid) {
    return { error: COURSE_REQUIRED_MSG };
  }

  return {
    profile: {
      firstName: firstName.trim().slice(0, 50),
      // Familiya ixtiyoriy
      lastName: typeof lastName === "string" ? lastName.trim().slice(0, 50) : "",
      profilePic: typeof profilePic === "string" ? sanitizeMediaUrl(profilePic, "") : "",
      studyPlace,
      course: isCourseValid ? course : "",
    },
  };
}

/** Shu Telegram yoki Google hisobidagi foydalanuvchi; bo'lmasa yaratiladi. */
async function findOrCreateUser(identity, account, profile) {
  const existing = await User.findOne(identity);
  if (existing) return { user: existing, created: false };
  try {
    return { user: await new User({ ...identity, ...account, ...profile }).save(), created: true };
  } catch (err) {
    // Parallel so'rov ulgurib yaratgan (noyob indeks) — o'sha hisobga kiriladi
    const winner = err?.code === 11000 ? await User.findOne(identity) : null;
    if (!winner) throw err;
    return { user: winner, created: false };
  }
}

/**
 * Bosqichlar to'ldirilgach ro'yxatdan o'tkazadi va tizimga kiritadi.
 * Kimligi faqat tasdiqlangan sessiyadan olinadi, mijoz yuborgan ID ga ishonilmaydi.
 * Takrorlash xavfsiz: server xatosi yoki yetib kelmagan javobdan keyin shu sessiya bilan qayta
 * yuborilsa, ikkinchi hisob ochilmaydi — mavjudiga kiriladi.
 * @param {"telegramId"|"googleId"} idField
 * @param {(session: object) => object} accountOf  hisobga qo'shiladigan maydonlar
 * @param {(session: object) => object} [usernameHintOf]
 */
async function completeRegistration(req, res, { idField, accountOf, usernameHintOf }) {
  res.set("Cache-Control", "no-store");
  const { error, profile } = parseRegistrationProfile(req.body);
  if (error) return res.status(400).json({ success: false, message: error });

  const { token, secret } = req.body;
  const isUsable = [token, secret].every((v) => typeof v === "string" && v && v.length <= 128);
  const session =
    isUsable &&
    (await OTP.findOne({
      token,
      secretHash: hashLoginSecret(secret),
      verified: true,
      expiresAt: { $gt: new Date() },
      [idField]: { $type: "string", $ne: "" },
    }));
  if (!session) {
    return res.status(410).json({
      success: false,
      code: "REGISTRATION_EXPIRED",
      message: "Ro'yxatdan o'tish vaqti tugadi. Qaytadan kiring.",
    });
  }

  const identity = { [idField]: String(session[idField]) };
  const { user, created } = await findOrCreateUser(identity, accountOf(session), profile);
  if (user.isBanned === true) return sendBanned(res);
  const login = await issueLoginForUser(req, res, user, usernameHintOf?.(session));
  await OTP.updateOne({ _id: session._id }, { $set: { isClaimed: true } });
  return res.status(created ? 201 : 200).json({
    success: true,
    message: "Muvaffaqiyatli ro'yxatdan o'tdingiz!",
    ...login,
  });
}

function sendRegistrationFailed(res, error) {
  console.error("Ro'yxatdan o'tkazish xatosi:", error);
  return res.status(500).json({
    success: false,
    message: "Ro'yxatdan o'tkazishda xatolik. Qayta urinib ko'ring.",
  });
}

// 3. Telegram bilan kelgan yangi foydalanuvchi bosqichlarni to'ldirib ro'yxatdan o'tadi
export const registerTelegramUser = async (req, res) => {
  try {
    return await completeRegistration(req, res, {
      idField: "telegramId",
      accountOf: () => ({}),
      // Telegram @nomi bo'sh bo'lmasa, sayt username'i shundan yasaladi (band bo'lsa ismdan)
      usernameHintOf: (session) => ({
        telegramUsername: String(session.telegramUsername || "").replace(/^@/, "").trim().slice(0, 64),
      }),
    });
  } catch (error) {
    return sendRegistrationFailed(res, error);
  }
};

// ===================== GOOGLE =====================

const GOOGLE_NOT_CONFIGURED_MSG = "Google orqali kirish hozircha sozlanmagan.";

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

    const user = await User.findOne({ googleId: google.googleId });

    if (user) {
      if (user.isBanned === true) return sendBanned(res);
      const login = await issueLoginForUser(req, res, user);
      // Javob Telegram'ni kutmaydi
      void notifyAdminGoogleLogin({
        firstName: user.firstName,
        lastName: user.lastName,
        email: google.email,
        isNewUser: false,
      });
      return res.json({ success: true, isNewUser: false, ...login });
    }

    // Yangi foydalanuvchi: Google tasdiqlagan — Telegram Mini App'dagidek tayyor (tasdiqlangan)
    // sessiya ochiladi, ro'yxatdan o'tish bosqichlari shu sessiya bilan yakunlanadi.
    // Google hisobi faqat sessiyada saqlanadi — mijoz uni ro'yxatdan o'tishda almashtira olmaydi.
    const rawToken = crypto.randomBytes(20).toString("hex");
    const loginSecret = crypto.randomBytes(32).toString("base64url");
    const now = new Date();
    await new OTP({
      token: rawToken,
      secretHash: hashLoginSecret(loginSecret),
      requestDevice: "Google",
      expiresAt: new Date(now.getTime() + REGISTRATION_TTL_MS),
      googleId: google.googleId,
      googleEmail: google.email,
      verified: true,
      verifiedAt: now,
    }).save();
    void notifyAdminGoogleLogin({ ...google, isNewUser: true });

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
    return await completeRegistration(req, res, {
      idField: "googleId",
      accountOf: (session) => (session.googleEmail ? { email: session.googleEmail } : {}),
    });
  } catch (error) {
    return sendRegistrationFailed(res, error);
  }
};

/** Foydalanuvchining reytingdagi o'rni. Hisoblab bo'lmasa null: yolg'on "1-o'rin" ko'rsatilmaydi. */
export const calculateUserRank = async (user) => {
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
    return null;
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
        // O'zgarmagan nom tekshirilmaydi: himoyalangan nom (@hatify) egasi profilini saqlay olsin
        if (
          cleanUsername !== user.username &&
          (RESERVED_USERNAMES.has(cleanUsername) ||
            (await findUsernameConflict(cleanUsername, user._id)))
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
    if (STUDY_PLACES.includes(studyPlace)) {
      const isTeacher = studyPlace === "ustoz";
      const isCourseValid = STUDY_COURSES[studyPlace].includes(course);
      // Maskan o'zgarsa, eski sinf yangi maskanga to'g'ri kelmaydi — yangisi majburiy
      if (!isTeacher && !isCourseValid && studyPlace !== user.studyPlace) {
        return res.status(400).json({ success: false, message: COURSE_REQUIRED_MSG });
      }
      if (isCourseValid) user.course = course;
      else if (studyPlace !== user.studyPlace) user.course = "";
      user.studyPlace = studyPlace;
    }

    await user.save();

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

    if (isValidObjectId(cleanUsername)) {
      user = await User.findById(cleanUsername);
    }

    // Faqat username bo'yicha: telegramId orqali qidirish begona odamga istalgan Telegram
    // hisobi saytda ro'yxatdan o'tganini tekshirish imkonini berardi (maxfiylik)
    if (!user) {
      user = await User.findOne({ username: cleanUsername.toLowerCase() });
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
    userObj.createdGamesCount = await QuizGame.countDocuments({
      host: user._id,
      ...(isOwner ? {} : { isPublic: true }),
    });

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
