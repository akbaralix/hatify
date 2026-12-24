import crypto from "node:crypto";
import User from "../db/User/User.js";
import { isDbConnected } from "../db/db.js";
import {
  findMemoryUsernameConflict,
  listMemoryUsers,
  saveMemoryUser,
} from "../db/memoryStore.js";

const USERNAME_REGEX = /^[a-z0-9_]{3,30}$/;

// Frontend marshrutlari bilan to'qnashmasligi uchun (/:username profil yo'li)
export const RESERVED_USERNAMES = new Set([
  "login",
  "live",
  "quiz",
  "bomba",
  "oyinlar",
  "reytinglar",
  "profil",
  "slayd",
  "ommaviy",
  "me",
  "admin",
  "api",
  "user",
  "hatify",
  // Sayt haqidagi ochiq sahifalar (INFO_PAGE_PATHS) — /username yo'lini to'sib qo'yadi
  "imkoniyatlar",
  "oqituvchilar",
  "oquvchilar",
]);

const CYRILLIC_MAP = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z",
  и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh",
  щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya", ў: "o", қ: "q",
  ғ: "g", ҳ: "h",
};

/** Ixtiyoriy matnni username uchun yaroqli shaklga keltiradi (a-z, 0-9, _). */
function slugifyUsername(raw = "") {
  return String(raw || "")
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/[а-яёўқғҳ]/g, (ch) => CYRILLIC_MAP[ch] ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9_]+/g, "")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30);
}

/**
 * Username boshqa foydalanuvchida (sayt username yoki Telegram username sifatida) bandligini
 * tekshiradi. Band bo'lsa truthy qiymat (topilgan yozuv), aks holda null qaytaradi.
 * `excludeId` — foydalanuvchining o'zini hisobga olmaslik uchun.
 */
export async function findUsernameConflict(name, excludeId) {
  if (!isDbConnected()) {
    return findMemoryUsernameConflict(name, excludeId);
  }
  const query = { username: name };
  if (excludeId) query._id = { $ne: excludeId };
  return User.findOne(query).select("_id").lean();
}

/** Foydalanuvchi kiritgan qiymatdan "@" ni olib, kichik harfli username ga keltiradi. */
export function normalizeUsernameInput(raw) {
  return raw.replace(/^@/, "").trim().toLowerCase();
}

/** Username formati noto'g'ri bo'lsa xato matnini, to'g'ri bo'lsa null qaytaradi. */
export function getUsernameFormatError(cleanUsername) {
  if (cleanUsername.length < 3) {
    return "Username kamida 3 ta belgidan iborat bo'lishi kerak.";
  }
  if (!USERNAME_REGEX.test(cleanUsername)) {
    return "Username faqat lotin harflari, raqamlar va pastki chiziq (_) dan iborat bo'lishi kerak.";
  }
  return null;
}

async function isUsernameTaken(name, excludeId) {
  if (RESERVED_USERNAMES.has(name)) return true;
  return Boolean(await findUsernameConflict(name, excludeId));
}

/**
 * Foydalanuvchi uchun bo'sh (unique) username topadi.
 * Avval Telegram username, keyin ism-familiya, oxirida raqamli variantlar sinab ko'riladi.
 */
export async function generateUniqueUsername({
  telegramUsername,
  firstName,
  lastName,
  excludeId,
} = {}) {
  const fromTelegram = slugifyUsername(telegramUsername);
  if (USERNAME_REGEX.test(fromTelegram)) {
    if (!(await isUsernameTaken(fromTelegram, excludeId))) return fromTelegram;
  }

  let base = slugifyUsername(`${firstName || ""}${lastName || ""}`).slice(0, 22);
  if (base.length < 3) base = `user${base}`;

  if (!(await isUsernameTaken(base, excludeId))) return base;

  for (let attempt = 0; attempt < 12; attempt++) {
    const digits = attempt < 6 ? 2 + Math.floor(attempt / 2) : 6;
    const suffix = crypto.randomInt(10 ** (digits - 1), 10 ** digits);
    const candidate = `${base}${suffix}`.slice(0, 30);
    if (!(await isUsernameTaken(candidate, excludeId))) return candidate;
  }

  return `${base.slice(0, 17)}_${crypto.randomBytes(6).toString("hex")}`;
}

/** Username-i yo'q foydalanuvchiga username biriktiradi va saqlaydi. */
export async function ensureUsername(user, { telegramUsername } = {}) {
  if (!user || user.username) return user;

  for (let attempt = 0; attempt < 3; attempt++) {
    const username = await generateUniqueUsername({
      // Telegram @nomi faqat birinchi taklif sifatida ishlatiladi, alohida saqlanmaydi
      telegramUsername,
      firstName: user.firstName,
      lastName: user.lastName,
      excludeId: user._id,
    });
    user.username = username;

    if (typeof user.save === "function") {
      try {
        await user.save();
        return user;
      } catch (err) {
        // Parallel so'rov xuddi shu username ni olib qo'ygan bo'lsa — qayta urinamiz
        if (err?.code === 11000 && attempt < 2) {
          user.username = undefined;
          continue;
        }
        throw err;
      }
    }

    saveMemoryUser(user);
    return user;
  }
  return user;
}

/** Eski foydalanuvchilar uchun bir martalik to'ldirish (idempotent). */
export async function backfillMissingUsernames() {
  let fixed = 0;
  try {
    if (isDbConnected()) {
      const cursor = User.find({
        $or: [
          { username: { $exists: false } },
          { username: null },
          { username: "" },
        ],
      }).cursor();
      for await (const user of cursor) {
        await ensureUsername(user);
        fixed++;
      }
    } else {
      for (const user of listMemoryUsers()) {
        if (!user.username) {
          await ensureUsername(user);
          fixed++;
        }
      }
    }
    if (fixed > 0) {
      console.log(`✅ ${fixed} ta foydalanuvchiga username biriktirildi`);
    }
  } catch (err) {
    console.error("Username backfill xatosi:", err);
  }
  return fixed;
}
