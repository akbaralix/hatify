import mongoose from "mongoose";
import { env } from "../config/env.js";
import User from "./User/User.js";
import OTP, { OTP_RETENTION_SEC } from "./OTP/otp.js";
import GameSession, { ACTIVE_PIN_INDEX_NAME } from "./Quiz/GameSession.js";

/**
 * User indekslari. Avval telegramId majburiy edi va indeksi sparse emas edi — bunday indeks
 * telegramId'siz (Google bilan kirgan) faqat bitta foydalanuvchiga ruxsat beradi.
 * Eski indeks topilsa o'chirilib, sxemadagi sparse indeks yaratiladi; keyingi ishga
 * tushishlarda hech narsa o'zgarmaydi.
 */
export async function migrateUserIndexes() {
  try {
    const indexes = await User.collection.indexes();
    const legacy = indexes.find((index) => index.name === "telegramId_1");
    if (legacy && !legacy.sparse) {
      await User.collection.dropIndex("telegramId_1");
      console.log("🔧 users.telegramId indeksi sparse qilib yangilanmoqda");
    }
  } catch (err) {
    // Kolleksiya hali yo'q (yangi baza) — yaratiladigan indekslarga to'sqinlik qilmaydi
    if (err?.codeName !== "NamespaceNotFound") {
      console.warn("User indekslarini tekshirib bo'lmadi:", err.message);
    }
  }

  try {
    await User.createIndexes();
  } catch (err) {
    console.error("User indekslarini yaratib bo'lmadi:", err.message);
  }
}

/**
 * OTP TTL indeksi. Avval muddati o'tgan sessiyalar darhol o'chirilardi (expireAfterSeconds: 0) —
 * shu sababli admin statistikasi faqat oxirgi ~10 daqiqani ko'rsatardi. Mavjud indeksning
 * muddati collMod bilan o'zgartiriladi (indeksni o'chirib qayta qurish shart emas).
 */
export async function migrateOtpIndexes() {
  try {
    const indexes = await OTP.collection.indexes();
    // Ishlatilmaydigan tokenHash maydonining eski indeksi
    if (indexes.some((index) => index.name === "tokenHash_1")) {
      await OTP.collection.dropIndex("tokenHash_1");
    }
    const ttl = indexes.find((index) => index.name === "expiresAt_1");
    if (ttl && ttl.expireAfterSeconds !== OTP_RETENTION_SEC) {
      await mongoose.connection.db.command({
        collMod: OTP.collection.collectionName,
        index: { keyPattern: { expiresAt: 1 }, expireAfterSeconds: OTP_RETENTION_SEC },
      });
      console.log("🔧 otps.expiresAt TTL indeksi yangilandi");
    }
  } catch (err) {
    if (err?.codeName !== "NamespaceNotFound") {
      console.warn("OTP indekslarini tekshirib bo'lmadi:", err.message);
    }
  }

  try {
    await OTP.createIndexes();
  } catch (err) {
    console.error("OTP indekslarini yaratib bo'lmadi:", err.message);
  }
}

/**
 * GameSession indekslari. Avvalgi PIN indeksi `status: { $ne: "ended" }` filtri bilan
 * e'lon qilingan edi — MongoDB partial indeksda $ne ni qo'llamaydi, shuning uchun u
 * yaratilmay qolgan (yoki boshqa ko'rinishda qolgan). Eski "pin_1" o'chiriladi va
 * yangi indeks yaratiladi; xato bo'lsa (masalan, bazada takroriy faol PIN) logga yoziladi.
 */
export async function migrateGameSessionIndexes() {
  try {
    const indexes = await GameSession.collection.indexes();
    if (indexes.some((index) => index.name === "pin_1")) {
      await GameSession.collection.dropIndex("pin_1");
      console.log("🔧 gamesessions.pin indeksi yangilanmoqda");
    }
  } catch (err) {
    if (err?.codeName !== "NamespaceNotFound") {
      console.warn("GameSession indekslarini tekshirib bo'lmadi:", err.message);
    }
  }

  try {
    await GameSession.createIndexes();
  } catch (err) {
    console.error(
      `GameSession indekslarini (${ACTIVE_PIN_INDEX_NAME}) yaratib bo'lmadi:`,
      err.message,
    );
  }
}

/**
 * Avval har bir foydalanuvchida ikkita deyarli bir xil maydon bor edi: `username` va
 * `telegramUsername` (profilda username o'zgarsa ikkalasiga yozilardi). Endi faqat `username`.
 * Username'i yo'q eski yozuvlarga telegramUsername'dan username yasaladi, keyin
 * telegramUsername hamma yozuvdan o'chiriladi. Keyingi ishga tushishlarda hech narsa qilmaydi.
 */
export async function migrateLegacyTelegramUsernames() {
  const collection = User.collection;
  try {
    const legacy = await collection
      .find(
        {
          telegramUsername: { $exists: true },
          $or: [{ username: { $exists: false } }, { username: null }, { username: "" }],
        },
        { projection: { telegramUsername: 1, firstName: 1, lastName: 1 } },
      )
      .toArray();

    if (legacy.length > 0) {
      // username.js db.js'ni import qiladi — aylanma importni oldini olish uchun shu yerda yuklanadi
      const { generateUniqueUsername } = await import("../utils/username.js");
      for (const doc of legacy) {
        for (let attempt = 0; attempt < 3; attempt++) {
          const username = await generateUniqueUsername({
            telegramUsername: doc.telegramUsername,
            firstName: doc.firstName,
            lastName: doc.lastName,
            excludeId: doc._id,
          });
          try {
            await collection.updateOne({ _id: doc._id }, { $set: { username } });
            break;
          } catch (err) {
            // Parallel ravishda shu username band bo'lib qolgan — boshqasini sinaymiz
            if (err?.code !== 11000 || attempt === 2) throw err;
          }
        }
      }
    }

    const { modifiedCount } = await collection.updateMany(
      { telegramUsername: { $exists: true } },
      { $unset: { telegramUsername: "" } },
    );
    if (legacy.length > 0 || modifiedCount > 0) {
      console.log(
        `🔧 username birlashtirildi: ${legacy.length} ta yangi username, ${modifiedCount} ta yozuvdan telegramUsername olib tashlandi`,
      );
    }
  } catch (err) {
    console.error("telegramUsername migratsiyasi bajarilmadi:", err.message);
  }
}

export const isDbConnected = () => mongoose.connection.readyState === 1;

// Baza hech bo'lmasa bir marta ulanganmi (in-memory rejimdan farqlash uchun)
let dbEverConnected = false;
mongoose.connection.on("connected", () => {
  dbEverConnected = true;
});

export const hasDbEverConnected = () => dbEverConnected;

/**
 * Baza vaqtincha uzilgan bo'lsa qayta ulanishini qisqa muddat kutadi.
 * Ulangan bo'lsa true, muddat tugasa false qaytaradi.
 */
export function waitForDbConnection(timeoutMs = 4000) {
  if (isDbConnected()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const onConnected = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      mongoose.connection.off("connected", onConnected);
      resolve(isDbConnected());
    }, timeoutMs);
    mongoose.connection.once("connected", onConnected);
  });
}

export const connectDB = async () => {
  mongoose.set("bufferCommands", false);

  if (!env.dbUrl) {
    console.warn(
      "⚠️ DB_URL belgilanmagan — ma'lumotlar bazasisiz in-memory zaxira rejimida ishlayapti",
    );
    return;
  }

  const ok = await tryConnect();
  if (!ok) scheduleReconnect(INITIAL_RETRY_MS);
};

const INITIAL_RETRY_MS = 5000;
const MAX_RETRY_MS = 60000;

async function tryConnect() {
  try {
    await mongoose.connect(env.dbUrl, {
      serverSelectionTimeoutMS: 5000,
      // Osilib qolgan so'rov (tarmoq uzilishi) cheksiz kutmasin — ulanish pulini band qilmasin
      socketTimeoutMS: 45000,
      maxPoolSize: Number(process.env.DB_MAX_POOL_SIZE) || 100,
    });
    console.log("✅ MongoDB ga muvaffaqiyatli ulandi");
    await migrateUserIndexes();
    await migrateOtpIndexes();
    await migrateGameSessionIndexes();
    await migrateLegacyTelegramUsernames();
    return true;
  } catch (err) {
    console.warn(
      "MongoDB ulanmadi — in-memory zaxira rejimi ishlatilmoqda:",
      err.message,
    );
    return false;
  }
}

/**
 * Ishga tushishda baza ulanmasa (masalan, deploy paytida Atlas'dagi qisqa uzilish) fonda qayta
 * urinadi. Avval bir marta urinib, keyingi deploygacha bazasiz ishlab qolardi — yangi
 * foydalanuvchi va natijalar faqat xotirada saqlanib, qayta ishga tushganda yo'qolardi.
 */
function scheduleReconnect(delayMs) {
  const timer = setTimeout(async () => {
    if (isDbConnected()) return;
    try {
      await mongoose.disconnect();
    } catch {
      // oldingi muvaffaqiyatsiz ulanish qoldig'i
    }
    if (!(await tryConnect())) scheduleReconnect(Math.min(delayMs * 2, MAX_RETRY_MS));
  }, delayMs);
  timer.unref();
}
