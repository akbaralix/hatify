import { Markup } from "telegraf";
import User, { hasActivePro } from "../db/User/User.js";
import { isDbConnected } from "../db/db.js";
import {
  formatTashkentTime,
  getFullDashboardStats,
  getUserStats,
  getQuizStats,
  getGameActivityStats,
  getOtpStats,
  getTrafficStats,
  getOnlineStats,
  getServerStats,
} from "../services/analyticsService.js";
import { escapeHtml } from "../utils/escapeHtml.js";
import { isValidObjectId } from "../utils/validators.js";
import { TtlMap } from "../utils/ttlMap.js";
import { getFullName, getUserHandle } from "../utils/userFormat.js";
import { env } from "../config/env.js";
import { MINUTE_MS } from "../config/constants.js";
import { extendedProUntil } from "../services/planService.js";
import { handleProGrant } from "./pro.js";
import {
  NOTIFICATION_TEXT_MAX,
  NOTIFICATION_TITLE_MAX,
  createNotification,
  deleteNotification,
  listNotifications,
  parseNotificationInput,
} from "../services/notificationService.js";

const ADMIN_BUTTON_LABELS = {
  OVERVIEW: "📊 Bosh Panel",
  TRAFFIC: "🟢 Onlayn & Tashrif",
  USERS: "👥 Foydalanuvchilar",
  QUIZZES: "🎯 O'yinlar & Quiz",
  OTP: "🔐 OTP & Kirish",
  SERVER: "🖥 Server holati",
  PRO: "💎 PRO boshqaruvi",
  BROADCAST: "📢 Xabar yuborish",
  SITE_NOTIFY: "🔔 Sayt bildirishnomasi",
};

const ADMIN_BUTTON_SET = new Set(Object.values(ADMIN_BUTTON_LABELS));
const TOP_MEDALS = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣"];
const SECTION_DIVIDER = "━━━━━━━━━━━━━━━━━━━━━━";
const STUDY_PLACE_LABELS = { maktab: "Maktab", institut: "Institut", ustoz: "Ustoz" };
const MAX_PRO_DAYS = 3650;
const BROADCAST_PREVIEW_LENGTH = 800;
const BROADCAST_SEND_DELAY_MS = 40;

export function isUserAdmin(userId) {
  if (!userId) return false;
  return env.telegram.adminIds.includes(String(userId));
}

function formatNum(value) {
  return Number(value || 0).toLocaleString("en-US").replace(/,/g, " ");
}

function formatUserHandle(u) {
  const raw = getUserHandle(u).trim();
  return raw ? `@${escapeHtml(raw)}` : "username yo'q";
}

function formatStudyPlace(place) {
  return STUDY_PLACE_LABELS[place] || "—";
}

function formatDisplayName(u) {
  return getFullName(u) || "Foydalanuvchi";
}

function formatTashkentDate(date) {
  return new Date(date).toLocaleDateString("uz-UZ", { timeZone: "Asia/Tashkent" });
}

function formatUpdatedFooter(time) {
  return `🕒 <i>Yangilandi: ${time} (Toshkent)</i>`;
}

function formatProTag(u) {
  return hasActivePro(u) ? " · 💎 PRO" : "";
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Telegram tugma javobini 200 belgi bilan cheklaydi — uzunroq matn umuman ko'rsatilmaydi. */
function describeError(error) {
  if (!isDbConnected()) {
    return "Ma'lumotlar bazasi bilan aloqa yo'q. Birozdan so'ng qayta urinib ko'ring.";
  }
  return `Xatolik: ${error?.message || error}`.slice(0, 200);
}

// Faqat admin uchun ko'rinadigan doimiy pastki tugmalar (Reply Keyboard)
export function getAdminReplyKeyboard() {
  return Markup.keyboard([
    [ADMIN_BUTTON_LABELS.OVERVIEW, ADMIN_BUTTON_LABELS.TRAFFIC],
    [ADMIN_BUTTON_LABELS.USERS, ADMIN_BUTTON_LABELS.QUIZZES],
    [ADMIN_BUTTON_LABELS.OTP, ADMIN_BUTTON_LABELS.SERVER],
    [ADMIN_BUTTON_LABELS.PRO, ADMIN_BUTTON_LABELS.BROADCAST],
    [ADMIN_BUTTON_LABELS.SITE_NOTIFY],
  ]).resize();
}

/** Inline tugma; joriy bo'lim "• ... •" bilan belgilanadi. */
function sectionButton(currentSection, section, icon, label) {
  const text =
    currentSection === section ? `${icon} • ${label} •` : `${icon} ${label}`;
  return Markup.button.callback(text, `admin:${section}`);
}

// Xabar ostidagi boshqaruv tugmalari (Inline Keyboards)
export function getAdminKeyboard(currentSection = "overview") {
  return Markup.inlineKeyboard([
    [
      sectionButton(currentSection, "overview", "📊", "Bosh Panel"),
      sectionButton(currentSection, "traffic", "🟢", "Onlayn & Tashrif"),
    ],
    [
      sectionButton(currentSection, "users", "👥", "Foydalanuvchilar"),
      sectionButton(currentSection, "quizzes", "🎯", "O'yinlar & Quiz"),
    ],
    [
      sectionButton(currentSection, "otp", "🔐", "OTP & Kirish"),
      sectionButton(currentSection, "server", "🖥", "Server"),
    ],
    [
      Markup.button.callback("💎 PRO boshqaruvi", "admin:pro_prompt"),
      Markup.button.callback("📢 Xabar yuborish", "admin:broadcast_prompt"),
    ],
    [Markup.button.callback("🔔 Sayt bildirishnomasi", "admin:notif_prompt")],
    [
      Markup.button.callback("🔄 Yangilash", `admin:refresh:${currentSection}`),
    ],
  ]);
}

// 1. Asosiy umumiy tahlil ko'rinishi (Dashboard Overview)
export async function renderOverviewMessage() {
  const data = await getFullDashboardStats();
  const time = formatTashkentTime();

  let text = `👑 <b>HATIFY — ADMIN BOSHQARUV PANELI</b>\n`;
  text += `${SECTION_DIVIDER}\n\n`;

  text += `🟢 <b>REAL VAQTDA ONLAYN</b>\n`;
  text += `├ ⚡ <b>Hozir saytda:</b> <code>${formatNum(data.online.totalOnline)}</code> kishi\n`;
  text += `├ 👤 <b>Tizimga kirganlar:</b> <code>${formatNum(data.online.loggedInOnline)}</code> | 👻 <b>Mehmonlar:</b> <code>${formatNum(data.online.guestOnline)}</code>\n`;
  text += `├ 🔌 <b>Faol tab/ulanishlar:</b> <code>${formatNum(data.online.socketCount)}</code> ta\n`;
  text += `└ ⏱ <b>So'nggi 5 daqiqada faol:</b> <code>${formatNum(data.online.active5m)}</code> kishi\n\n`;

  text += `🌐 <b>SAYTGA TASHRIFLAR</b>\n`;
  text += `├ ☀️ <b>Bugun kirganlar:</b> <code>${formatNum(data.traffic.today.uniqueVisitors)}</code> kishi (<code>${formatNum(data.traffic.today.totalHits)}</code> ko'rish)\n`;
  text += `├ 📊 <b>Shu hafta (7 kun):</b> <code>${formatNum(data.traffic.thisWeek.uniqueVisitors)}</code> kishi\n`;
  text += `└ 🗓 <b>Shu oy (30 kun):</b> <code>${formatNum(data.traffic.thisMonth.uniqueVisitors)}</code> kishi\n\n`;

  text += `👥 <b>FOYDALANUVCHILAR</b>\n`;
  text += `├ 👤 <b>Jami ro'yxatdan o'tgan:</b> <code>${formatNum(data.users.totalUsers)}</code> ta\n`;
  text += `└ 🆕 <b>Bugun:</b> +<code>${formatNum(data.users.todayUsers)}</code> | <b>Shu oy:</b> +<code>${formatNum(data.users.monthUsers)}</code>\n\n`;

  text += `🎮 <b>O'YINLAR VA VIKTORINALAR</b>\n`;
  text += `├ 📝 <b>Jami viktorinalar:</b> <code>${formatNum(data.quizzes.totalQuizzes)}</code> ta (🔓 ${formatNum(data.quizzes.publicQuizzes)} ommaviy)\n`;
  text += `└ 🎯 <b>Faol Live Quiz xonalari:</b> <code>${formatNum(data.quizzes.activeSessions)}</code> ta (<code>${formatNum(data.quizzes.totalPlays)}</code> marta o'ynalgan)\n\n`;

  text += `🔐 <b>OTP KIRISHLAR</b>\n`;
  text += `├ ✅ <b>Tasdiqlangan:</b> <code>${formatNum(data.otp.verifiedOtps)}</code> / <code>${formatNum(data.otp.totalOtps)}</code> (<code>${data.otp.conversionRate}%</code>)\n`;
  text += `└ ⏳ <b>Kutilayotgan:</b> <code>${formatNum(data.otp.pendingOtps)}</code> ta\n\n`;

  text += `🖥 <b>SERVER HOLATI</b>\n`;
  text += `├ ⏱ <b>Ishlash vaqti:</b> <code>${data.server.uptime}</code>\n`;
  text += `├ 💾 <b>Xotira (RAM):</b> <code>${data.server.memory.heapUsedMB} MB</code> / <code>${data.server.memory.rssMB} MB</code>\n`;
  text += `└ 🗄 <b>Baza (MongoDB):</b> ${data.server.dbStatus}\n\n`;

  text += formatUpdatedFooter(time);
  return text;
}

// 2. Foydalanuvchilar batafsil tahlili
async function renderUsersMessage() {
  const users = await getUserStats();
  const time = formatTashkentTime();

  let text = `👥 <b>FOYDALANUVCHILAR STATISTIKASI</b>\n`;
  text += `${SECTION_DIVIDER}\n\n`;

  text += `📊 <b>Umumiy ko'rsatkichlar</b>\n`;
  text += `├ 👤 <b>Jami foydalanuvchilar:</b> <code>${formatNum(users.totalUsers)}</code> ta\n`;
  text += `├ ☀️ <b>Bugun qo'shilgan:</b> +<code>${formatNum(users.todayUsers)}</code> ta\n`;
  text += `├ 📅 <b>Oxirgi 7 kunda:</b> +<code>${formatNum(users.weekUsers)}</code> ta\n`;
  text += `├ 🗓 <b>Oxirgi 30 kunda:</b> +<code>${formatNum(users.monthUsers)}</code> ta\n`;
  text += `└ ⚡ <b>Jami XP / O'rtacha:</b> <code>${formatNum(users.totalXp)}</code> / <code>${formatNum(users.avgXp)}</code> ball\n\n`;

  text += `🏫 <b>Ta'lim yo'nalishlari</b>\n`;
  text += `├ 🏫 <b>Maktab o'quvchilari:</b> <code>${formatNum(users.studyPlaces.maktab)}</code> ta\n`;
  text += `├ 🏛 <b>Talabalar (Institut):</b> <code>${formatNum(users.studyPlaces.institut)}</code> ta\n`;
  text += `└ 👨‍🏫 <b>Ustoz / Mustaqil:</b> <code>${formatNum(users.studyPlaces.ustoz)}</code> ta\n\n`;

  text += `🏆 <b>TOP 5 ENG FAOL FOYDALANUVCHILAR</b>\n`;
  if (users.topUsers && users.topUsers.length > 0) {
    users.topUsers.forEach((u, i) => {
      text += `${TOP_MEDALS[i]} <b>${escapeHtml(formatDisplayName(u))}</b> (${formatUserHandle(u)})${formatProTag(u)}\n`;
      text += `   └ ⚡ <code>${formatNum(u.xp)} XP</code> · 📍 ${formatStudyPlace(u.studyPlace)}\n`;
    });
  } else {
    text += `<i>Hozircha foydalanuvchilar mavjud emas</i>\n`;
  }

  text += `\n🆕 <b>SO'NGGI RO'YXATDAN O'TGANLAR</b>\n`;
  if (users.recentUsers && users.recentUsers.length > 0) {
    users.recentUsers.forEach((u) => {
      const dateStr = u.createdAt ? formatTashkentDate(u.createdAt) : "—";
      text += `• <b>${escapeHtml(formatDisplayName(u))}</b> (${formatUserHandle(u)})${formatProTag(u)} — <i>${dateStr}</i>\n`;
    });
  } else {
    text += `<i>Hozircha ma'lumot yo'q</i>\n`;
  }

  text += `\n${formatUpdatedFooter(time)}`;
  return text;
}

// 3. Quizlar va o'yinlar batafsil tahlili
async function renderQuizzesMessage() {
  const [quizzes, activity] = await Promise.all([
    getQuizStats(),
    getGameActivityStats(),
  ]);
  const time = formatTashkentTime();

  let text = `🎯 <b>O'YINLAR VA VIKTORINALAR</b>\n`;
  text += `${SECTION_DIVIDER}\n\n`;

  text += `📊 <b>Viktorinalar ko'rsatkichi</b>\n`;
  text += `├ 📝 <b>Jami viktorinalar:</b> <code>${formatNum(quizzes.totalQuizzes)}</code> ta\n`;
  text += `├ 🔓 <b>Ommaviy:</b> <code>${formatNum(quizzes.publicQuizzes)}</code> | 🔒 <b>Shaxsiy:</b> <code>${formatNum(quizzes.privateQuizzes)}</code>\n`;
  text += `├ ❓ <b>O'rtacha savollar soni:</b> <code>${formatNum(quizzes.avgQuestions)}</code> ta\n`;
  text += `├ 🎮 <b>Jami o'ynalgan:</b> <code>${formatNum(quizzes.totalPlays)}</code> marta\n`;
  text += `├ 🎲 <b>Jami sessiyalar:</b> <code>${formatNum(quizzes.totalSessions)}</code> ta\n`;
  text += `└ 🔴 <b>Hozir faol Live Quiz xonalari:</b> <code>${formatNum(quizzes.activeSessions)}</code> ta\n\n`;

  // Faollik: loyiha haqiqatan ishlatilyaptimi (kamida bitta savol ko'rsatilgan o'yinlar)
  text += `📈 <b>FAOLLIK (oxirgi 7 kun)</b>\n`;
  text += `├ 🎮 <b>Bugun:</b> <code>${formatNum(activity.todayGames)}</code> o'yin · <code>${formatNum(activity.todayPlayers)}</code> o'yinchi\n`;
  text += `├ 📅 <b>Hafta:</b> <code>${formatNum(activity.weekGames)}</code> o'yin · <code>${formatNum(activity.weekPlayers)}</code> o'yinchi\n`;
  text += `├ 🚪 <b>Ochilib, o'ynalmagan xonalar:</b> <code>${formatNum(activity.weekCreated - activity.weekGames)}</code> ta\n`;
  text += `└ 👩‍🏫 <b>Boshlovchilar:</b> <code>${formatNum(activity.weekHosts)}</code> ta, shundan qaytganlar: <code>${formatNum(activity.returningHosts)}</code>\n\n`;
  text += `🗓 <b>Kunlar bo'yicha</b> (o'yin / o'yinchi)\n`;
  activity.daily.forEach((d, i) => {
    const branch = i === activity.daily.length - 1 ? "└" : "├";
    const bar = "▇".repeat(Math.min(d.games, 12)) || "·";
    text += `${branch} <code>${d.day}</code> ${bar} <code>${d.games}</code> / <code>${d.players}</code>\n`;
  });
  text += `\n`;

  text += `🔥 <b>ENG KO'P O'YNALGAN TOP 5 VIKTORINA</b>\n`;
  if (quizzes.topQuizzes && quizzes.topQuizzes.length > 0) {
    quizzes.topQuizzes.forEach((q, i) => {
      const qCount = q.questionCount ?? (q.questions ? q.questions.length : 0);
      text += `${TOP_MEDALS[i]} <b>${escapeHtml(q.title || "Nomsiz viktorina")}</b>\n`;
      text += `   └ 🎮 <code>${formatNum(q.playCount)}</code> marta · ❓ <code>${formatNum(qCount)}</code> ta savol\n`;
    });
  } else {
    text += `<i>Hozircha o'yinlar ro'yxatdan o'tmagan</i>\n`;
  }

  text += `\n${formatUpdatedFooter(time)}`;
  return text;
}

// 4. OTP va Login batafsil tahlili
async function renderOtpMessage() {
  const otp = await getOtpStats();
  const time = formatTashkentTime();

  let text = `🔐 <b>OTP VA KIRISH SESSIYALARI</b>\n`;
  text += `${SECTION_DIVIDER}\n\n`;

  // Login sessiyalari muddati o'tgach 30 kun saqlanadi, so'ng bazadan o'chiriladi
  text += `📊 <b>Sessiyalar tahlili</b> <i>(oxirgi ~30 kun)</i>\n`;
  text += `├ 📬 <b>Jami login havolalari:</b> <code>${formatNum(otp.totalOtps)}</code> ta\n`;
  text += `├ ✅ <b>Telegramda tasdiqlangan:</b> <code>${formatNum(otp.verifiedOtps)}</code> ta\n`;
  text += `├ 🚀 <b>Saytga to'liq kirgan:</b> <code>${formatNum(otp.claimedOtps)}</code> ta\n`;
  text += `├ ⏳ <b>Hozir kutilayotgan (Faol):</b> <code>${formatNum(otp.pendingOtps)}</code> ta\n`;
  text += `├ ⏰ <b>Muddati o'tgan:</b> <code>${formatNum(otp.expiredOtps)}</code> ta\n`;
  text += `└ 📈 <b>Tasdiqlash ko'rsatkichi:</b> <code>${otp.conversionRate}%</code>\n\n`;

  text += `📅 <b>Vaqt oralig'i bo'yicha</b>\n`;
  text += `├ ☀️ <b>Bugungi urinishlar:</b> <code>${formatNum(otp.todayOtps)}</code> ta\n`;
  text += `└ 🗓 <b>Oxirgi 30 kunda:</b> <code>${formatNum(otp.monthOtps)}</code> ta\n\n`;

  text += `💡 <i>Foydalanuvchi saytda "Telegram orqali kirish" tugmasini bosganda bir martalik himoyalangan sessiya yaratiladi.</i>\n\n`;
  text += formatUpdatedFooter(time);
  return text;
}

// 5. Tashriflar va Onlayn odamlar (Traffic & Online)
async function renderTrafficMessage() {
  const [online, traffic] = await Promise.all([
    getOnlineStats(),
    getTrafficStats(),
  ]);
  const time = formatTashkentTime();

  let text = `🟢 <b>REAL VAQTDA ONLAYN VA TASHRIFLAR</b>\n`;
  text += `${SECTION_DIVIDER}\n\n`;

  text += `⚡ <b>HOZIR SAYTDA (REAL VAQTDA)</b>\n`;
  text += `├ 🟢 <b>Jami onlayn odamlar:</b> <code>${formatNum(online.totalOnline)}</code> kishi\n`;
  text += `├ 👤 <b>Tizimga kirganlar:</b> <code>${formatNum(online.loggedInOnline)}</code> kishi\n`;
  text += `├ 👻 <b>Mehmonlar (ro'yxatdan o'tmagan):</b> <code>${formatNum(online.guestOnline)}</code> kishi\n`;
  text += `├ 🔌 <b>Ochiq tab / Socket ulanishlar:</b> <code>${formatNum(online.socketCount)}</code> ta\n`;
  text += `├ 📱 <b>Mobil:</b> <code>${formatNum(online.devices?.mobile)}</code> | 💻 <b>PC:</b> <code>${formatNum(online.devices?.desktop)}</code> | 📟 <b>Planshet:</b> <code>${formatNum(online.devices?.tablet)}</code>\n`;
  text += `├ ⏱ <b>So'nggi 5 daqiqada faol:</b> <code>${formatNum(online.active5m)}</code> kishi\n`;
  text += `└ 🕒 <b>So'nggi 15 daqiqada faol:</b> <code>${formatNum(online.active15m)}</code> kishi\n\n`;

  const pageEntries = Object.entries(online.pageBreakdown || {}).sort(
    (a, b) => b[1] - a[1],
  );
  if (pageEntries.length > 0) {
    text += `📍 <b>HOZIR QAYSI BO'LIMLARDA</b>\n`;
    pageEntries.forEach(([label, count], idx) => {
      const branch = idx === pageEntries.length - 1 ? "└" : "├";
      text += `${branch} ${escapeHtml(label)}: <code>${formatNum(count)}</code> kishi\n`;
    });
    text += `\n`;
  }

  text += `👤 <b>HOZIR ONLAYN FOYDALANUVCHILAR</b>\n`;
  if (online.activeUsers && online.activeUsers.length > 0) {
    online.activeUsers.forEach((u) => {
      const uname = u.username ? `@${escapeHtml(u.username)}` : "username yo'q";
      const tabBadge = u.tabs > 1 ? ` · ${u.tabs} tab` : "";
      text += `• <b>${escapeHtml(u.name)}</b> (${uname}) — <i>${escapeHtml(u.pageLabel)}</i>${tabBadge}\n`;
    });
    text += `\n`;
  } else {
    text += `<i>Hozircha tizimga kirgan foydalanuvchi onlayn emas</i>\n\n`;
  }

  text += `📅 <b>SAYTGA TASHRIFLAR STATISTIKASI</b>\n`;
  text += `├ ☀️ <b>Bugun kirganlar:</b> <code>${formatNum(traffic.today.uniqueVisitors)}</code> unikal kishi\n`;
  text += `├ 👁 <b>Bugungi so'rovlar:</b> <code>${formatNum(traffic.today.totalHits)}</code> ta\n`;
  text += `├ 📱 <b>Bugun Mobil:</b> <code>${formatNum(traffic.today.mobile)}</code> | 💻 <b>Kompyuter:</b> <code>${formatNum(traffic.today.desktop)}</code>\n`;
  text += `├ 📊 <b>Shu hafta (7 kun):</b> <code>${formatNum(traffic.thisWeek.uniqueVisitors)}</code> unikal kishi\n`;
  text += `├ 🗓 <b>Shu oy (30 kun):</b> <code>${formatNum(traffic.thisMonth.uniqueVisitors)}</code> kishi (<code>${formatNum(traffic.thisMonth.totalHits)}</code> so'rov)\n`;
  text += `└ 🌐 <b>Barcha vaqtdagi so'rovlar:</b> <code>${formatNum(traffic.allTimeHits)}</code> ta\n\n`;

  text += formatUpdatedFooter(time);
  return text;
}

// 6. Server va texnik ko'rsatkichlar
async function renderServerMessage() {
  const server = getServerStats();

  let text = `🖥 <b>SERVER VA TIZIM HOLATI</b>\n`;
  text += `${SECTION_DIVIDER}\n\n`;

  text += `⚙️ <b>Tizim parametrlari</b>\n`;
  text += `├ ⏱ <b>Ishlash vaqti (Uptime):</b> <code>${server.uptime}</code>\n`;
  text += `├ 🟢 <b>Node.js versiyasi:</b> <code>${server.nodeVersion}</code>\n`;
  text += `├ 💻 <b>Operatsion tizim:</b> <code>${server.platform}</code>\n`;
  text += `└ 🗄 <b>MongoDB holati:</b> ${server.dbStatus}\n\n`;

  text += `💾 <b>Xotira (RAM) sarfi</b>\n`;
  text += `├ 📊 <b>Heap (ishlatilmoqda):</b> <code>${server.memory.heapUsedMB} MB</code>\n`;
  text += `├ 📈 <b>Heap (ajratilgan):</b> <code>${server.memory.heapTotalMB} MB</code>\n`;
  text += `├ 🧠 <b>Jarayon xotirasi (RSS):</b> <code>${server.memory.rssMB} MB</code>\n`;
  text += `└ 🖥 <b>Tizim RAM:</b> <code>${server.memory.totalSystemMemGB} GB</code> (Bo'sh: <code>${server.memory.freeSystemMemGB} GB</code>)\n\n`;

  text += `🕒 <i>Server vaqti: ${server.timestamp} (Toshkent)</i>`;
  return text;
}

// Interaktiv admin holatlari (faqat tugmalar orqali boshqariladi, 15 daqiqa TTL)
const ADMIN_INTERACTION_TTL_MS = 15 * MINUTE_MS;
const adminInteractionMode = new TtlMap(ADMIN_INTERACTION_TTL_MS); // userId -> "broadcast" | "pro_lookup" | "site_notify"
const broadcastDrafts = new TtlMap(ADMIN_INTERACTION_TTL_MS);
const notificationDrafts = new TtlMap(ADMIN_INTERACTION_TTL_MS);

function clearAdminInteraction(userId) {
  adminInteractionMode.delete(userId);
  broadcastDrafts.delete(userId);
  notificationDrafts.delete(userId);
}

async function getBroadcastRecipients() {
  const users = await User.find({
    telegramId: { $exists: true, $ne: "" },
  })
    .select("telegramId")
    .lean();

  const uniqueIds = new Set();
  for (const u of users) {
    const cleanId = String(u?.telegramId || "").trim();
    if (cleanId) uniqueIds.add(cleanId);
  }
  return [...uniqueIds];
}

async function promptBroadcastStart(ctx, userId) {
  broadcastDrafts.delete(userId);
  adminInteractionMode.set(userId, "broadcast");
  await ctx.reply(
    "📢 <b>Barcha foydalanuvchilarga xabar yuborish</b>\n\n" +
      "Yubormoqchi bo'lgan xabaringiz matnini yozib yuboring:",
    {
      parse_mode: "HTML",
      ...Markup.inlineKeyboard([
        [Markup.button.callback("❌ Bekor qilish", "admin:broadcast_cancel")],
      ]),
    },
  );
}

async function promptBroadcastPreview(ctx, userId, messageText) {
  const recipients = await getBroadcastRecipients();
  broadcastDrafts.set(userId, messageText);

  const previewText =
    messageText.length > BROADCAST_PREVIEW_LENGTH
      ? `${messageText.slice(0, BROADCAST_PREVIEW_LENGTH)}...`
      : messageText;

  await ctx.reply(
    `📢 <b>Xabar yuborishni tasdiqlang</b>\n` +
      `${SECTION_DIVIDER}\n` +
      `👥 Qabul qiluvchilar: <code>${formatNum(recipients.length)}</code> ta foydalanuvchi\n\n` +
      `📝 <b>Xabar matni:</b>\n${escapeHtml(previewText)}`,
    {
      parse_mode: "HTML",
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback(
            `✅ Yuborish (${recipients.length} ta)`,
            "admin:broadcast_confirm",
          ),
          Markup.button.callback("❌ Bekor qilish", "admin:broadcast_cancel"),
        ],
      ]),
    },
  );
}

/* ---------------------- Saytdagi bildirishnomalar (qo'ng'iroqcha) ---------------------- */

const NOTIFICATION_LIST_IN_BOT = 5;
const NOTIFICATION_BUTTON_TITLE_LENGTH = 28;

function shortenTitle(title) {
  return title.length > NOTIFICATION_BUTTON_TITLE_LENGTH
    ? `${title.slice(0, NOTIFICATION_BUTTON_TITLE_LENGTH - 1)}…`
    : title;
}

/** Bildirishnoma yozish oynasi: oxirgi e'lonlar ro'yxati (o'chirish tugmalari bilan) + yo'riqnoma. */
async function renderSiteNotificationPrompt() {
  const latest = await listNotifications(NOTIFICATION_LIST_IN_BOT);

  let text = `🔔 <b>SAYT BILDIRISHNOMASI</b>\n${SECTION_DIVIDER}\n\n`;
  text +=
    "Xabar saytdagi 🔔 qo'ng'iroqcha bo'limida barcha foydalanuvchilarga ko'rinadi.\n\n" +
    "✍️ <b>Xabarni yozib yuboring:</b>\n" +
    `• 1-qator — <b>sarlavha</b> (${NOTIFICATION_TITLE_MAX} belgigacha)\n` +
    `• keyingi qatorlar — <b>matn</b> (${NOTIFICATION_TEXT_MAX} belgigacha, ixtiyoriy)\n`;

  if (latest.length) {
    text += `\n📋 <b>Saytdagi oxirgi e'lonlar:</b>\n`;
    latest.forEach((n, i) => {
      text += `${i + 1}. ${escapeHtml(n.title)} <i>(${formatTashkentDate(n.createdAt)})</i>\n`;
    });
  } else {
    text += `\n📭 Saytda hozircha e'lon yo'q.\n`;
  }

  const rows = latest.map((n, i) => [
    Markup.button.callback(
      `🗑 ${i + 1}. ${shortenTitle(n.title)}`,
      `admin:notif_del:${n.id}`,
    ),
  ]);
  rows.push([Markup.button.callback("❌ Yopish", "admin:notif_cancel")]);

  return { text, keyboard: Markup.inlineKeyboard(rows) };
}

async function promptSiteNotification(ctx, userId, { edit = false } = {}) {
  notificationDrafts.delete(userId);
  broadcastDrafts.delete(userId);
  adminInteractionMode.set(userId, "site_notify");
  const { text, keyboard } = await renderSiteNotificationPrompt();
  if (edit) {
    await safeEditMessage(ctx, text, keyboard);
  } else {
    await ctx.reply(text, { parse_mode: "HTML", ...keyboard });
  }
}

async function promptSiteNotificationPreview(ctx, userId, rawText) {
  const draft = parseNotificationInput(rawText);
  if (!draft) {
    await ctx.reply("❌ Xabar bo'sh. Iltimos, matn yozib yuboring.");
    adminInteractionMode.set(userId, "site_notify");
    return;
  }
  notificationDrafts.set(userId, draft);

  let text = `🔔 <b>Saytga joylashni tasdiqlang</b>\n${SECTION_DIVIDER}\n\n`;
  text += `<b>${escapeHtml(draft.title)}</b>\n`;
  if (draft.text) text += `${escapeHtml(draft.text)}\n`;
  text += `\n👁 Bu xabar saytdagi barcha foydalanuvchilarga ko'rinadi.`;

  await ctx.reply(text, {
    parse_mode: "HTML",
    ...Markup.inlineKeyboard([
      [Markup.button.callback("✅ Saytga joylash", "admin:notif_confirm")],
      [
        Markup.button.callback("✏️ Qayta yozish", "admin:notif_prompt"),
        Markup.button.callback("❌ Bekor qilish", "admin:notif_cancel"),
      ],
    ]),
  });
}

async function handleNotificationCallback(ctx, data, userId) {
  if (data === "admin:notif_prompt") {
    await ctx.answerCbQuery();
    await promptSiteNotification(ctx, userId);
    return;
  }

  if (data === "admin:notif_cancel") {
    clearAdminInteraction(userId);
    await ctx.answerCbQuery("Yopildi");
    await safeEditMessage(ctx, "❌ Sayt bildirishnomasi yopildi.", null);
    return;
  }

  if (data === "admin:notif_confirm") {
    const draft = notificationDrafts.get(userId);
    if (!draft) {
      await ctx.answerCbQuery("Xabar topilmadi — qaytadan yozing", {
        show_alert: true,
      });
      return;
    }
    clearAdminInteraction(userId);
    await createNotification({ ...draft, createdBy: userId });
    await ctx.answerCbQuery("✅ Saytga joylandi");
    await safeEditMessage(
      ctx,
      `✅ <b>Bildirishnoma saytga joylandi!</b>\n\n<b>${escapeHtml(draft.title)}</b>` +
        (draft.text ? `\n${escapeHtml(draft.text)}` : ""),
      Markup.inlineKeyboard([
        [Markup.button.callback("🔔 Bildirishnomalarni boshqarish", "admin:notif_prompt")],
      ]),
    );
    return;
  }

  if (data.startsWith("admin:notif_del:")) {
    const id = data.slice("admin:notif_del:".length);
    const removed = await deleteNotification(id);
    await ctx.answerCbQuery(removed ? "🗑 O'chirildi" : "Topilmadi (allaqachon o'chirilgan)");
    await promptSiteNotification(ctx, userId, { edit: true });
  }
}

async function promptProLookup(ctx, userId) {
  broadcastDrafts.delete(userId);
  adminInteractionMode.set(userId, "pro_lookup");
  await ctx.reply(
    "💎 <b>PRO obunani boshqarish</b>\n" +
      `${SECTION_DIVIDER}\n\n` +
      "Foydalanuvchining <code>@username</code> yoki <b>Telegram ID</b> sini yozib yuboring:",
    {
      parse_mode: "HTML",
      ...Markup.inlineKeyboard([
        [Markup.button.callback("❌ Bekor qilish", "admin:pro_cancel")],
      ]),
    },
  );
}

async function findTargetUserForPro(rawIdentifier) {
  const cleanId = String(rawIdentifier || "").replace(/^@/, "").trim();
  if (!cleanId) return null;

  const orClauses = [{ telegramId: cleanId }, { username: cleanId.toLowerCase() }];
  if (isValidObjectId(cleanId)) {
    orClauses.push({ _id: cleanId });
  }
  return await User.findOne({ $or: orClauses }).lean();
}

async function updateTargetUserPro(targetId, mode) {
  const isRevoke = mode === "off";
  const days =
    !isRevoke && /^\d+$/.test(mode)
      ? Math.min(Math.max(Number(mode), 1), MAX_PRO_DAYS)
      : null;

  if (!isValidObjectId(targetId)) return null;
  const nextIsPro = !isRevoke;
  let nextProUntil = null;
  if (days) {
    const current = await User.findById(targetId).lean();
    if (!current) return null;
    nextProUntil = extendedProUntil(current, days);
  }
  return await User.findOneAndUpdate(
    { _id: targetId },
    { $set: { isPro: nextIsPro, proUntil: nextProUntil } },
    { returnDocument: "after" },
  ).lean();
}

function renderProUserCard(userDoc, noticeLine = "") {
  const fullName = formatDisplayName(userDoc);
  const activePro = hasActivePro(userDoc);

  let proStatusText = "❌ Faol emas (Oddiy)";
  if (activePro) {
    proStatusText = userDoc.proUntil
      ? `💎 Faol (${formatTashkentDate(userDoc.proUntil)} gacha)`
      : "💎 Faol (Umrbod)";
  }

  let text = `💎 <b>PRO OBUNA BOSHQARUVI</b>\n`;
  text += `${SECTION_DIVIDER}\n\n`;
  text += `👤 <b>Foydalanuvchi:</b> ${escapeHtml(fullName)}\n`;
  text += `🔗 <b>Username:</b> ${formatUserHandle(userDoc)}\n`;
  text += `🆔 <b>Telegram ID:</b> <code>${escapeHtml(String(userDoc.telegramId || "—"))}</code>\n`;
  text += `📍 <b>Yo'nalish:</b> ${formatStudyPlace(userDoc.studyPlace)}\n`;
  text += `⚡ <b>Tajriba:</b> <code>${formatNum(userDoc.xp)} XP</code>\n`;
  text += `📌 <b>PRO holati:</b> <b>${proStatusText}</b>\n`;
  if (noticeLine) {
    text += `\n${noticeLine}\n`;
  }
  text += `\nQuyidagi tugmalardan birini tanlang:`;

  const uid = String(userDoc._id);
  const keyboard = Markup.inlineKeyboard([
    [
      Markup.button.callback("⚡ 7 kun", `admin:pro_set:${uid}:7`),
      Markup.button.callback("💎 30 kun", `admin:pro_set:${uid}:30`),
    ],
    [
      Markup.button.callback("♾ Umrbod PRO", `admin:pro_set:${uid}:lifetime`),
      Markup.button.callback("🚫 PRO ni o'chirish", `admin:pro_set:${uid}:off`),
    ],
    [
      Markup.button.callback("🔎 Boshqa foydalanuvchi", "admin:pro_prompt"),
      Markup.button.callback("❌ Yopish", "admin:pro_cancel"),
    ],
  ]);

  return { text, keyboard };
}

/** Statistika bo'limlari: xabar generatori, yangilanganda ko'rsatiladigan bildirishnoma va pastki tugma. */
const ADMIN_SECTIONS = {
  overview: {
    render: renderOverviewMessage,
    toast: "⚡ Bosh panel yangilandi",
    button: ADMIN_BUTTON_LABELS.OVERVIEW,
  },
  users: {
    render: renderUsersMessage,
    toast: "⚡ Foydalanuvchilar yangilandi",
    button: ADMIN_BUTTON_LABELS.USERS,
  },
  quizzes: {
    render: renderQuizzesMessage,
    toast: "⚡ O'yinlar statistikasi yangilandi",
    button: ADMIN_BUTTON_LABELS.QUIZZES,
  },
  otp: {
    render: renderOtpMessage,
    toast: "⚡ OTP ma'lumotlari yangilandi",
    button: ADMIN_BUTTON_LABELS.OTP,
  },
  traffic: {
    render: renderTrafficMessage,
    toast: "⚡ Onlayn holat yangilandi",
    button: ADMIN_BUTTON_LABELS.TRAFFIC,
  },
  server: {
    render: renderServerMessage,
    toast: "⚡ Server holati yangilandi",
    button: ADMIN_BUTTON_LABELS.SERVER,
  },
};

const SECTION_BY_BUTTON = new Map(
  Object.entries(ADMIN_SECTIONS).map(([section, { button }]) => [button, section]),
);

/** "admin:users" yoki "admin:refresh:users" → "users" (statistika bo'limi bo'lmasa null). */
function parseSectionCallback(data) {
  const section = data.replace(/^admin:(?:refresh:)?/, "");
  return Object.hasOwn(ADMIN_SECTIONS, section) ? section : null;
}

const PRO_SET_MODES = ["7", "30", "lifetime", "off"];

function getProSetNotice(mode) {
  if (mode === "off") return "ℹ️ <b>PRO obuna bekor qilindi.</b>";
  if (mode === "lifetime") return "✅ <b>Umrbod PRO obuna yoqildi!</b>";
  return `✅ <b>${mode} kunlik PRO obuna yoqildi!</b>`;
}

async function handleProSetCallback(ctx, data) {
  const [, , targetId = "", mode = ""] = data.split(":");
  if (!targetId || !PRO_SET_MODES.includes(mode)) {
    await ctx.answerCbQuery("Noto'g'ri amal", { show_alert: true });
    return;
  }
  const updatedUser = await updateTargetUserPro(targetId, mode);
  if (!updatedUser) {
    await ctx.answerCbQuery("Foydalanuvchi topilmadi", {
      show_alert: true,
    });
    return;
  }
  const { text, keyboard } = renderProUserCard(updatedUser, getProSetNotice(mode));
  await safeEditMessage(ctx, text, keyboard);
  await ctx.answerCbQuery(mode === "off" ? "PRO o'chirildi" : "💎 PRO yangilandi");
}

// Admin tugmalari, interaktiv jarayonlar va callbacklarni ro'yxatga olish
export function handleRegisterAdmin(bot) {
  const checkAdmin = (ctx) => isUserAdmin(ctx.from?.id);

  // Inline callback querylarni boshqarish (faqat adminlar uchun)
  bot.on("callback_query", async (ctx, next) => {
    const data = ctx.callbackQuery?.data;
    if (!data || !data.startsWith("admin:")) {
      return next();
    }

    if (!checkAdmin(ctx)) {
      return ctx.answerCbQuery(
        "❌ Sizda ushbu amalni bajarish uchun ruxsat yo'q!",
        { show_alert: true },
      );
    }

    const userId = String(ctx.from.id);

    try {
      const section = parseSectionCallback(data);
      if (section) {
        const { render, toast } = ADMIN_SECTIONS[section];
        await safeEditMessage(ctx, await render(), getAdminKeyboard(section));
        await ctx.answerCbQuery(toast);
      } else if (data === "admin:pro_prompt") {
        await ctx.answerCbQuery();
        await promptProLookup(ctx, userId);
      } else if (data === "admin:pro_cancel") {
        clearAdminInteraction(userId);
        await ctx.answerCbQuery("Yopildi");
        await safeEditMessage(ctx, "❌ PRO obuna boshqaruvi yopildi.", null);
      } else if (data.startsWith("admin:pro_grant:")) {
        await handleProGrant(ctx, data);
      } else if (data.startsWith("admin:pro_set:")) {
        await handleProSetCallback(ctx, data);
      } else if (data.startsWith("admin:notif_")) {
        await handleNotificationCallback(ctx, data, userId);
      } else if (data === "admin:broadcast_prompt") {
        await ctx.answerCbQuery();
        await promptBroadcastStart(ctx, userId);
      } else if (data === "admin:broadcast_confirm") {
        const draft = broadcastDrafts.get(userId);
        if (!draft) {
          await ctx.answerCbQuery("Xabar matni topilmadi", {
            show_alert: true,
          });
          return;
        }
        // Qoralama faqat yuborish haqiqatan boshlanganda o'chiriladi — oldingi xabar hali
        // ketayotgan bo'lsa admin keyinroq shu tugmani qayta bosa olsin
        if (broadcastInProgress) {
          await ctx.answerCbQuery("Oldingi xabar hali yuborilmoqda, kuting", {
            show_alert: true,
          });
          return;
        }
        clearAdminInteraction(userId);
        await ctx.answerCbQuery("Yuborish boshlandi...");
        // Kutilmaydi: 100 ming foydalanuvchiga yuborish soatlab davom etadi, bot esa shu
        // vaqt ichida boshqa xabarlarga javob berishda davom etishi kerak (Telegraf handler
        // 90 s dan keyin uzilib, bot so'rovlarni qabul qilmay qolardi)
        executeBroadcast(ctx, bot, draft).catch((err) =>
          console.error("Broadcast xatosi:", err),
        );
      } else if (data === "admin:broadcast_cancel") {
        clearAdminInteraction(userId);
        await ctx.answerCbQuery("Bekor qilindi");
        await safeEditMessage(ctx, "❌ Xabar yuborish bekor qilindi.", null);
      } else {
        await ctx.answerCbQuery();
      }
    } catch (error) {
      console.error("Admin callback xatosi:", error);
      await ctx.answerCbQuery(describeError(error), {
        show_alert: true,
      });
    }
  });

  // Faqat adminlar uchun pastki tugmalar (Reply Keyboard) va interaktiv kiritish oqimi
  bot.use(async (ctx, next) => {
    const userId = String(ctx.from?.id || "");
    const rawText = ctx.message?.text;
    if (!userId || !rawText || rawText.startsWith("/")) {
      return next();
    }

    if (!checkAdmin(ctx)) {
      return next();
    }

    const text = rawText.trim();

    // 1. Doimiy pastki admin tugmalaridan biri bosilganda
    if (ADMIN_BUTTON_SET.has(text)) {
      clearAdminInteraction(userId);
      try {
        const section = SECTION_BY_BUTTON.get(text);
        if (section) {
          const msg = await ADMIN_SECTIONS[section].render();
          await ctx.reply(msg, {
            parse_mode: "HTML",
            ...getAdminKeyboard(section),
          });
        } else if (text === ADMIN_BUTTON_LABELS.PRO) {
          await promptProLookup(ctx, userId);
        } else if (text === ADMIN_BUTTON_LABELS.BROADCAST) {
          await promptBroadcastStart(ctx, userId);
        } else if (text === ADMIN_BUTTON_LABELS.SITE_NOTIFY) {
          await promptSiteNotification(ctx, userId);
        }
      } catch (error) {
        console.error("Admin reply button xatosi:", error);
        await ctx.reply("❌ Ma'lumotlarni yuklashda xatolik yuz berdi.");
      }
      return;
    }

    // 2. Interaktiv rejim: PRO foydalanuvchi qidirish yoki Broadcast matni
    const mode = adminInteractionMode.get(userId);
    if (mode === "pro_lookup") {
      adminInteractionMode.delete(userId);
      try {
        const found = await findTargetUserForPro(text);
        if (!found) {
          await ctx.reply(
            `❌ Foydalanuvchi topilmadi: <code>${escapeHtml(text)}</code>\n\nQayta urinib ko'ring yoki bekor qiling.`,
            {
              parse_mode: "HTML",
              ...Markup.inlineKeyboard([
                [
                  Markup.button.callback("🔎 Qayta qidirish", "admin:pro_prompt"),
                  Markup.button.callback("❌ Yopish", "admin:pro_cancel"),
                ],
              ]),
            },
          );
          return;
        }

        const { text: cardText, keyboard } = renderProUserCard(found);
        await ctx.reply(cardText, {
          parse_mode: "HTML",
          ...keyboard,
        });
      } catch (err) {
        console.error("Admin PRO lookup xatosi:", err);
        await ctx.reply("❌ Foydalanuvchini qidirishda xatolik yuz berdi.");
      }
      return;
    }

    if (mode === "broadcast") {
      adminInteractionMode.delete(userId);
      try {
        await promptBroadcastPreview(ctx, userId, text);
      } catch (err) {
        console.error("Admin xabar tayyorlash xatosi:", err);
        await ctx.reply(`❌ ${describeError(err)}`);
      }
      return;
    }

    if (mode === "site_notify") {
      adminInteractionMode.delete(userId);
      try {
        await promptSiteNotificationPreview(ctx, userId, rawText);
      } catch (err) {
        console.error("Admin sayt bildirishnomasi xatosi:", err);
        await ctx.reply("❌ Xabarni tayyorlashda xatolik yuz berdi.");
      }
      return;
    }

    return next();
  });
}

// Xabarni xavfsiz tahrirlash (Message is not modified va eski xabar xatolarini ushlaydi)
async function safeEditMessage(ctx, newText, keyboard) {
  const extra = keyboard
    ? { parse_mode: "HTML", ...keyboard }
    : { parse_mode: "HTML" };
  try {
    await ctx.editMessageText(newText, extra);
  } catch (error) {
    const desc = String(error?.description || error?.message || "");
    if (desc.includes("message is not modified")) {
      return;
    }
    if (
      desc.includes("message to edit not found") ||
      desc.includes("message can't be edited")
    ) {
      await ctx.reply(newText, extra);
      return;
    }
    console.error("safeEditMessage xatosi:", desc || error);
  }
}

let broadcastInProgress = false;
/** Telegram "Too Many Requests" bo'lsa necha soniya kutish kerakligi (bo'lmasa 0). */
function getRetryAfterSec(err) {
  const sec = Number(err?.parameters?.retry_after ?? err?.response?.parameters?.retry_after);
  return Number.isFinite(sec) && sec > 0 ? Math.min(sec, 60) : 0;
}

/** Xabarni yuboradi; 429 bo'lsa Telegram aytgan vaqtcha kutib, 3 martagacha qayta urinadi. */
async function sendWithRetry(bot, chatId, text, extra) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await bot.telegram.sendMessage(chatId, text, extra);
    } catch (err) {
      const waitSec = getRetryAfterSec(err);
      if (!waitSec || attempt >= 3) throw err;
      await delay(waitSec * 1000);
    }
  }
}

// Broadcast yuborish yordamchi funksiyasi
async function executeBroadcast(ctx, bot, messageText) {
  broadcastInProgress = true;
  let statusMsg;
  try {
    statusMsg = await ctx.reply("⏳ Xabar yuborilmoqda, kuting...");
    const recipientIds = await getBroadcastRecipients();
    let sentCount = 0;
    let failedCount = 0;
    let usePlainMode = false;

    for (const chatId of recipientIds) {
      try {
        await sendWithRetry(
          bot,
          chatId,
          messageText,
          usePlainMode ? {} : { parse_mode: "HTML" },
        );
        sentCount++;
      } catch (sendErr) {
        const errDesc = String(sendErr?.description || sendErr?.message || "");
        // Matnda HTML xato bo'lsa — qolganlarga oddiy matn sifatida yuboramiz
        if (!usePlainMode && errDesc.includes("can't parse entities")) {
          usePlainMode = true;
          try {
            await sendWithRetry(bot, chatId, messageText, {});
            sentCount++;
          } catch {
            failedCount++;
          }
        } else {
          failedCount++;
        }
      }
      // Telegram rate limitini chetlab o'tish uchun kichik pauza
      await delay(BROADCAST_SEND_DELAY_MS);
    }

    await ctx.telegram.editMessageText(
      ctx.chat.id,
      statusMsg.message_id,
      null,
      `✅ <b>Xabar tarqatish yakunlandi!</b>\n\n` +
        `📨 Yetkazildi: <code>${formatNum(sentCount)}</code> ta foydalanuvchiga\n` +
        `❌ Yetib bormadi: <code>${formatNum(failedCount)}</code> ta`,
      { parse_mode: "HTML" },
    );
  } catch (error) {
    console.error("Broadcast xatosi:", error);
    await ctx.reply("❌ Xabar tarqatishda xatolik: " + error.message).catch(() => {});
  } finally {
    broadcastInProgress = false;
  }
}

export default handleRegisterAdmin;
