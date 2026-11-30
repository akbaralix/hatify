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
  findMemoryUsernameConflict,
  saveMemoryUser,
} from "../db/memoryStore.js";
import { JWT_SECRET } from "../utils/jwtSecret.js";
import { getBotUsername } from "../bot/bot.js";
import { sanitizeMediaUrl } from "../utils/safeUrl.js";
import { escapeRegex, isValidObjectId } from "../utils/validators.js";

function sanitizePublicUser(user, rank) {
  const obj = user.toObject ? user.toObject() : { ...user };
  delete obj.telegramId;
  delete obj.recentQuizSessions;
  delete obj.__v;
  obj.isPro = hasActivePro(obj);
  if (rank !== undefined) obj.rank = rank;
  return obj;
}

function sanitizeSelfUser(user, rank) {
  const obj = user.toObject ? user.toObject() : { ...user };
  delete obj.recentQuizSessions;
  delete obj.__v;
  const activePro = hasActivePro(obj);
  obj.isPro = activePro;
  obj.proUntil = activePro ? obj.proUntil || null : null;
  if (rank !== undefined) obj.rank = rank;
  return obj;
}

const ALLOWED_COVERS = new Set([
  "cosmic-waves",
  "library-dusk",
  "indigo-peaks",
  "studio-prisms",
]);

const generateJwtToken = (user) => {
  return jwt.sign(
    {
      userId: user._id,
      telegramId: user.telegramId,
    },
    JWT_SECRET,
    { expiresIn: "30d" },
  );
};

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function isSecureRequest(req) {
  return (
    req?.secure ||
    req?.headers?.["x-forwarded-proto"] === "https" ||
    process.env.NODE_ENV === "production"
  );
}

function setAuthCookie(req, res, token) {
  if (!token) return;
  const isHttps = isSecureRequest(req);
  res.cookie("hatify_token", token, {
    httpOnly: true,
    sameSite: isHttps ? "none" : "lax",
    secure: isHttps,
    path: "/",
    maxAge: THIRTY_DAYS_MS,
  });
}

function clearAuthCookie(req, res) {
  const isHttps = isSecureRequest(req);
  res.clearCookie("hatify_token", {
    httpOnly: true,
    sameSite: isHttps ? "none" : "lax",
    secure: isHttps,
    path: "/",
  });
}

// 1. Telegram login sessiyasini boshlash
export const initTelegramSession = async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    const rawToken = crypto.randomBytes(20).toString("hex");
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 daqiqa

    if (isDbConnected()) {
      const session = new OTP({
        token: rawToken,
        expiresAt,
      });
      await session.save();
    } else {
      createMemoryOtpSession({
        token: rawToken,
        expiresAt,
      });
    }

    const botUsername = getBotUsername();
    if (!botUsername) {
      return res.status(500).json({
        success: false,
        message: "BOT_USERNAME muhit o'zgaruvchisi belgilanmagan.",
      });
    }
    const botUrl = `https://t.me/${botUsername}?start=${rawToken}`;

    return res.status(201).json({
      success: true,
      token: rawToken,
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
    const { token } = req.params;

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

    if (!session) {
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
      return res.json({
        success: false,
        verified: false,
        expired: true,
        message: "Login havolasi allaqachon ishlatilgan.",
      });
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
          return res.json({
            success: false,
            verified: false,
            expired: true,
            message: "Login havolasi allaqachon ishlatilgan.",
          });
        }
      } else {
        session.isClaimed = true;
      }

      const jwtToken = generateJwtToken(user);
      const rank = await calculateUserRank(user);
      const userObj = sanitizeSelfUser(user, rank);

      setAuthCookie(req, res, jwtToken);

      return res.json({
        success: true,
        verified: true,
        isNewUser: false,
        token: jwtToken,
        user: userObj,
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

// 3. Yangi foydalanuvchi ma'lumotlarini to'ldirib ro'yxatdan o'tishi
export const registerTelegramUser = async (req, res) => {
  try {
    const {
      token,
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

    const allowedPlaces = new Set(["institut", "maktab", "ustoz"]);
    if (!allowedPlaces.has(studyPlace)) {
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

    const cleanToken = token.trim();
    const dbOnline = isDbConnected();
    let session = null;

    if (dbOnline) {
      session = await OTP.findOneAndUpdate(
        {
          token: cleanToken,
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

    let user;
    if (dbOnline) {
      const existingUser = await User.findOne({ telegramId: cleanTelegramId });
      if (existingUser) {
        return res.status(409).json({
          success: false,
          message: "Bu Telegram hisob allaqachon ro'yxatdan o'tgan.",
        });
      }

      user = new User({
        telegramId: cleanTelegramId,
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
          return res.status(409).json({
            success: false,
            message: "Bu Telegram hisob allaqachon ro'yxatdan o'tgan.",
          });
        }
        throw saveErr;
      }
    } else {
      const existing = findMemoryUserByTelegramId(cleanTelegramId);
      if (existing) {
        return res.status(409).json({
          success: false,
          message: "Bu Telegram hisob allaqachon ro'yxatdan o'tgan.",
        });
      }
      user = saveMemoryUser({
        telegramId: cleanTelegramId,
        firstName: cleanFirstName,
        lastName: cleanLastName,
        profilePic: cleanProfilePic,
        studyPlace,
        course: cleanCourse,
      });
    }

    const jwtToken = generateJwtToken(user);
    const rank = await calculateUserRank(user);
    const userObj = sanitizeSelfUser(user, rank);

    setAuthCookie(req, res, jwtToken);

    return res.status(201).json({
      success: true,
      message: "Muvaffaqiyatli ro'yxatdan o'tdingiz!",
      token: jwtToken,
      user: userObj,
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
    const curPage = user.readingBook?.currentPage || 0;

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
          "readingBook.currentPage": { $gt: curPage },
        },
        {
          xp: curXp,
          solvedQuizzes: curSolved,
          "readingBook.currentPage": curPage,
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

    return res.json({
      success: true,
      user: userObj,
      ...(req.authToken ? { token: req.authToken } : {}),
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
      coverImage,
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
    if (coverImage !== undefined) {
      if (typeof coverImage !== "string" || !ALLOWED_COVERS.has(coverImage.trim())) {
        return res.status(400).json({
          success: false,
          message: "Noto'g'ri muqova rasmi tanlandi.",
        });
      }
      user.coverImage = coverImage.trim();
    }

    if (username !== undefined) {
      if (typeof username !== "string") {
        return res.status(400).json({
          success: false,
          message: "Username noto'g'ri formatda.",
        });
      }
      const cleanUsername = username.replace(/^@/, "").trim().toLowerCase();
      if (cleanUsername) {
        if (cleanUsername.length < 3) {
          return res.status(400).json({
            success: false,
            message: "Username kamida 3 ta belgidan iborat bo'lishi kerak.",
          });
        }
        const validRegex = /^[a-z0-9_]{3,30}$/;
        if (!validRegex.test(cleanUsername)) {
          return res.status(400).json({
            success: false,
            message:
              "Username faqat lotin harflari, raqamlar va pastki chiziq (_) dan iborat bo'lishi kerak.",
          });
        }

        // Boshqa foydalanuvchida bor-yo'qligini tekshirish
        const existingUser = dbOnline
          ? await User.findOne({
              _id: { $ne: user._id },
              $or: [
                { username: cleanUsername },
                {
                  telegramUsername: new RegExp(
                    `^${escapeRegex(cleanUsername)}$`,
                    "i",
                  ),
                },
              ],
            })
          : findMemoryUsernameConflict(cleanUsername, user._id);

        if (existingUser) {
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
    if (
      typeof studyPlace === "string" &&
      ["institut", "maktab", "ustoz"].includes(studyPlace)
    ) {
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
    const cleanUsername = rawUsername.replace(/^@/, "").trim().toLowerCase();

    if (!cleanUsername || cleanUsername.length < 3) {
      return res.status(400).json({
        success: false,
        available: false,
        message: "Username kamida 3 ta belgidan iborat bo'lishi kerak.",
      });
    }

    const validRegex = /^[a-z0-9_]{3,30}$/;
    if (!validRegex.test(cleanUsername)) {
      return res.status(400).json({
        success: false,
        available: false,
        message:
          "Username faqat lotin harflari, raqamlar va pastki chiziq (_) dan iborat bo'lishi kerak.",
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

    let existingUser = null;
    if (isDbConnected()) {
      const query = {
        $or: [
          { username: cleanUsername },
          {
            telegramUsername: new RegExp(
              `^${escapeRegex(cleanUsername)}$`,
              "i",
            ),
          },
        ],
      };

      if (req.user?._id) {
        query._id = { $ne: req.user._id };
      }

      existingUser = await User.findOne(query);
    } else {
      existingUser = findMemoryUsernameConflict(cleanUsername, req.user?._id);
    }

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
    userObj.createdGamesCount = isDbConnected()
      ? await QuizGame.countDocuments({ host: user._id })
      : findMemoryQuizzesByHost(user._id).length;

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

// 7. Kitob o'qish sahifasi / progressini yangilash
export const updateReadingProgress = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Avtorizatsiyadan o'tilmagan.",
      });
    }

    const { bookId, title, author, img, pages, currentPage } = req.body;
    if (!bookId || typeof bookId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Kitob ma'lumoti to'liq emas.",
      });
    }

    const totalPages = Math.max(Number(pages) || 100, 1);
    const curPage = Math.min(Math.max(Number(currentPage) || 1, 1), totalPages);

    user.readingBook = {
      bookId: bookId.trim().slice(0, 120),
      title:
        typeof title === "string" && title.trim()
          ? title.trim().slice(0, 200)
          : user.readingBook?.title || "Kitob",
      author:
        typeof author === "string"
          ? author.trim().slice(0, 120)
          : user.readingBook?.author || "",
      img:
        typeof img === "string"
          ? sanitizeMediaUrl(img, user.readingBook?.img || "")
          : user.readingBook?.img || "",
      pages: totalPages,
      currentPage: curPage,
      updatedAt: new Date(),
    };

    // Agar oxirgi betga yetsa yoki tugatilgan bo'lsa
    if (curPage >= totalPages) {
      if (!Array.isArray(user.finishedBooks)) {
        user.finishedBooks = [];
      }
      const alreadyFinished = user.finishedBooks.some(
        (b) => b.bookId === user.readingBook.bookId,
      );
      if (!alreadyFinished) {
        user.finishedBooks.push({
          bookId: user.readingBook.bookId,
          title: user.readingBook.title,
          author: user.readingBook.author,
          img: user.readingBook.img,
          pages: totalPages,
          finishedAt: new Date(),
        });
        user.xp = (user.xp || 0) + 50; // Kitob tugatgani uchun +50 XP!
      }
    }

    if (isDbConnected() && typeof user.save === "function") {
      await user.save();
    } else {
      saveMemoryUser(user);
    }

    return res.json({
      success: true,
      message: "Kitob mutolaasi saqlandi",
      readingBook: user.readingBook,
      finishedBooks: user.finishedBooks,
      xp: user.xp,
    });
  } catch (error) {
    console.error("updateReadingProgress xatosi:", error);
    return res.status(500).json({
      success: false,
      message: "Kitob progressini yangilashda xatolik yuz berdi.",
    });
  }
};
