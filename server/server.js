import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { connectDB } from "./db/db.js";
import { backfillMissingUsernames } from "./utils/username.js";
import startBot, { getBot } from "./bot/bot.js";
import visitorTracker from "./middleware/visitorTracker.js";
import securityHeaders from "./middleware/securityHeaders.js";
import { apiNotFound, errorHandler } from "./middleware/errorHandler.js";
import { createRateLimiter } from "./middleware/rateLimit.js";
import { requireDb } from "./middleware/requireDb.js";
import authRoutes, { LOGIN_CHECK_PATH } from "./routes/authRoutes.js";
import quizRoutes, { AI_QUIZ_GENERATE_PATH } from "./routes/quizRoutes.js";
import ratingRoutes from "./routes/ratingRoutes.js";
import slideRoutes from "./routes/slideRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import internalAdminRoutes from "./routes/internalAdminRoutes.js";
import aiTutorRoutes from "./routes/aiTutorRoutes.js";
import liveShareRoute from "./routes/liveShareRoute.js";
import proRoutes from "./routes/proRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import {
  flushAllLiveSessions,
  initSocketIO,
  startStaleSessionSweeper,
} from "./socket/gameSocket.js";
import { flushPendingVisits, initPresenceSocket } from "./services/analyticsService.js";
import { flushPendingXp } from "./services/xpLedger.js";
import env, { assertValidEnv } from "./config/env.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let envCheck;
try {
  envCheck = assertValidEnv();
} catch (err) {
  console.error("❌ Server ishga tushmadi:\n" + err.message);
  process.exit(1);
}
if (envCheck.missingErrors.length > 0) {
  console.warn(
    "⚠️ Muhit o'zgaruvchilari (.env) to'liq emas, ba'zi imkoniyatlar ishlamaydi:\n" +
      envCheck.missingErrors.map((e) => `  • ${e}`).join("\n"),
  );
}

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
const httpServer = createServer(app);
// Proksi (Render/Cloudflare) ulanishni qayta ishlatadi. Node'ning standart 5 s keep-alive'i
// proksinikidan qisqa bo'lsa, server yopgan ulanishga so'rov tushib, vaqti-vaqti bilan 502 chiqadi.
httpServer.keepAliveTimeout = 65 * 1000;
httpServer.headersTimeout = 66 * 1000;

const allowedOrigins = env.corsOrigins;
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1"]);

/**
 * Origin ruxsatini yagona joyda tekshiradi (HTTP va Socket.IO uchun umumiy).
 * - .env dagi APP_URL / CORS_ORIGINS
 * - so'rov kelgan hostning o'zi (frontend shu server orqali berilganda)
 * - localhost faqat production bo'lmagan muhitda
 */
function isOriginAllowed(origin, req) {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;
  try {
    const parsedOrigin = new URL(origin);
    const forwardedHost = req?.headers?.["x-forwarded-host"];
    const rawHost =
      (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) ||
      req?.headers?.host ||
      "";
    const expectedHost = rawHost.split(",")[0].trim();
    if (expectedHost && parsedOrigin.host === expectedHost) return true;
    if (!env.isProduction && LOCAL_HOSTNAMES.has(parsedOrigin.hostname)) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

// Socket.IO — origin `allowRequest` da tekshiriladi, CORS faqat ruxsat etilganini aks ettiradi
const io = new Server(httpServer, {
  // Mijoz hodisalari kichik (javob, ism, reaksiya). Standart 1 MB chegara bitta socket
  // orqali katta "axlat" yuborib xotira/CPU ni band qilishga yo'l qo'yardi.
  maxHttpBufferSize: 64 * 1024,
  allowRequest: (req, callback) => {
    callback(null, isOriginAllowed(req.headers.origin, req));
  },
  cors: {
    origin: true,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

app.use(securityHeaders);
app.use(
  cors((req, callback) => {
    callback(null, {
      origin: isOriginAllowed(req.headers.origin, req),
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
      allowedHeaders: ["Content-Type", "Authorization"],
      // Frontend boshqa domenda (Firebase) — Authorization sarlavhasi tufayli har so'rov oldidan
      // OPTIONS (preflight) ketadi. Natijani keshlash mobil tarmoqda so'rovlar sonini ikki baravar kamaytiradi.
      maxAge: 7200,
    });
  }),
);

// Umumiy himoya: bitta IP dan juda ko'p API so'rovi (skript/bot). Chegarasi maktab NAT'i
// ortidagi butun sinf bemalol ishlashiga yetarli; nozik yo'llarning o'z qattiqroq limitlari bor.
app.use(
  "/api",
  createRateLimiter({
    windowMs: 60 * 1000,
    max: Number(process.env.API_RATE_LIMIT_PER_MIN) || 1500,
    // Butun sinf kirayotganda bu so'rovlar umumiy limitni yeb qo'ymasin — o'z limiti bor
    skip: (req) => req.path === `/auth${LOGIN_CHECK_PATH}`,
    message: "Juda ko'p so'rov yuborildi. Bir daqiqadan so'ng qayta urinib ko'ring.",
  }),
);

// AI viktorina yo'li o'z tanasini o'zi o'qiydi: unga slayd PDF'i yuboriladi va kattaroq
// limit faqat foydalanuvchi tekshirilgandan keyin qo'llanadi (quizRoutes.js)
const jsonParser = express.json({ limit: "1mb" });
app.use((req, res, next) =>
  req.method === "POST" && req.path === AI_QUIZ_GENERATE_PATH ? next() : jsonParser(req, res, next),
);
// Jonli o'yin havolasining Telegram va boshqalardagi ko'rinishi (firebase.json shu yerga yo'naltiradi)
app.use("/share/live", liveShareRoute);
app.use(visitorTracker);

// Marshrutlar (auth ichida bazasiz ham ishlaydigan yo'llar bor — requireDb o'sha yerda qo'yilgan)
app.use("/api/auth", authRoutes);
app.use("/api/quiz", requireDb, quizRoutes);
app.use("/api/slides", requireDb, slideRoutes);
app.use("/api/ratings", requireDb, ratingRoutes);
app.use("/api/notifications", requireDb, notificationRoutes);
app.use("/api/pro", requireDb, proRoutes);
app.use("/api/reports", requireDb, reportRoutes);
// Hatify AI Tutor: material yuklash, tahlil, ovozli dars tokeni, baholash va hisobot
app.use("/api/ai-tutor", requireDb, aiTutorRoutes);
// Admin panel serveri uchun ichki API (INTERNAL_ADMIN_KEY bo'lmasa o'chiq)
app.use("/api/internal/admin", internalAdminRoutes);

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    db: mongoose.connection.readyState === 1 ? "connected" : "offline",
    uptime: Math.round(process.uptime()),
  });
});

// Noma'lum API yo'llari SPA index.html ga tushib qolmasligi uchun JSON 404
app.use("/api", apiNotFound);

// Build qilingan frontend va SPA fallback
const distDir = path.resolve(__dirname, "../dist");
// Vite /assets ichidagi fayllar nomida xesh bor — mazmuni o'zgarsa nomi ham o'zgaradi,
// shuning uchun ular uzoq muddat (immutable) keshlanadi. Qolganlari (rasm, robots...) — 1 soat.
app.use(
  "/assets",
  express.static(path.join(distDir, "assets"), {
    maxAge: "365d",
    immutable: true,
    index: false,
    fallthrough: false,
  }),
);
app.use(express.static(distDir, { maxAge: "1h", index: false }));
app.use((req, res, next) => {
  if (req.method === "GET" && !req.path.startsWith("/socket.io")) {
    return res.sendFile(path.join(distDir, "index.html"), (err) => {
      if (err) next();
    });
  }
  return next();
});

// Markazlashgan xato ishlovchi (oxirida bo'lishi shart)
app.use(errorHandler);

initPresenceSocket(io);
initSocketIO(io);
startStaleSessionSweeper();

await connectDB();
// Eski foydalanuvchilarga username biriktirish (fonda, serverni bloklamaydi)
backfillMissingUsernames();

// Kattaroq ulanish navbati: o'yin boshida yuzlab o'yinchi bir soniyada ulanganda
// (standart 511) ulanishlar "connection refused" bilan rad etilmasin
httpServer.listen(env.port, "0.0.0.0", 4096, () => {
  console.log(`🚀 Server http://0.0.0.0:${env.port} da ishlayapti`);
  startBot();
});

// Graceful shutdown: yangi ulanishlarni to'xtatib, resurslarni tartibli yopish
let shuttingDown = false;
async function shutdown(reason, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${reason} — server to'xtatilmoqda...`);

  const forceExit = setTimeout(() => process.exit(1), 10000);
  forceExit.unref();

  try {
    getBot()?.stop?.(reason);
  } catch {
    // bot ishga tushmagan bo'lishi mumkin
  }
  io.close(); // Socket.IO bilan birga asosiy HTTP serverni ham yopadi
  try {
    // Hali bazaga yozilmagan o'yin holati va XP yo'qolmasin
    await Promise.all([flushAllLiveSessions(), flushPendingXp(), flushPendingVisits()]);
  } catch (err) {
    console.error("O'yin ma'lumotlarini saqlashda xatolik:", err?.message || err);
  }
  try {
    await mongoose.connection.close();
  } catch {
    // ulanish allaqachon yopilgan
  }
  process.exit(exitCode);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => {
  console.error("Ushlanmagan Promise rad etilishi:", reason);
});
// Kutilmagan xatodan keyin jarayon holati ishonchsiz — davom etmaymiz. Lekin darhol yiqilish o'rniga
// jonli o'yinlar bazaga yoziladi: hosting serverni qayta ishga tushirgach ular shu joyidan davom etadi.
process.on("uncaughtException", (err) => {
  console.error("❌ Kutilmagan xato:", err);
  shutdown("Kutilmagan xato", 1);
});
