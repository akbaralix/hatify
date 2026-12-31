import { Telegraf, Markup } from "telegraf";
import OTP from "../db/OTP/otp.js";
import User from "../db/User/User.js";
import { isDbConnected } from "../db/db.js";
import {
  handleRegisterAdmin,
  isUserAdmin,
  renderOverviewMessage,
  getAdminKeyboard,
  getAdminReplyKeyboard,
} from "./admin.js";
import { escapeHtml } from "../utils/escapeHtml.js";
import { env } from "../config/env.js";
import { MINUTE_MS } from "../config/constants.js";
import { isProStartParam, registerPro, sendProOffer } from "./pro.js";
import { registerSupport, sendSupportHelp, SUPPORT_START_PARAM } from "./support.js";

let bot = null;

/** Kirish haqidagi xabar bosh adminga. Yetib bormasa ham foydalanuvchining kirishiga ta'sir qilmaydi. */
async function notifyPrimaryAdmin(text) {
  const chatId = env.telegram.primaryAdminId;
  if (!bot || !chatId) return;
  try {
    await bot.telegram.sendMessage(chatId, text, { parse_mode: "HTML" });
  } catch {
    // Admin botni bloklagan yoki Telegram'ga ulanib bo'lmadi
  }
}

/** Google orqali kirilganda adminga xabar (Telegram'dagi "tasdiqlandi" xabarining o'xshashi). */
export function notifyAdminGoogleLogin({ firstName, lastName, email, isNewUser }) {
  const name = [firstName, lastName].filter(Boolean).join(" ") || "Ismsiz";
  return notifyPrimaryAdmin(
    `✅ Google orqali kirdi: <b>${escapeHtml(name)}</b> (${escapeHtml(email) || "—"})` +
      (isNewUser ? "\n🆕 Yangi foydalanuvchi, ro‘yxatdan o‘tishni boshladi" : ""),
  );
}

export function getBot() {
  return bot;
}

export function getBotUsername() {
  return env.telegram.botUsername;
}

/** /start dan keyingi parametr (saytdagi login sessiya tokeni). */
function extractStartParam(ctx) {
  if (typeof ctx.match === "string" && ctx.match.trim()) {
    return ctx.match.trim();
  }
  const parts = ctx.message?.text?.split(" ") || [];
  return parts.length > 1 ? parts.slice(1).join(" ").trim() : null;
}

const LOGIN_LINK_USED_TEXT =
  "⚠️ <b>Bu login havolasi allaqachon ishlatilgan.</b> Saytdan qaytadan kiring.";
const DB_OFFLINE_TEXT =
  "⏳ Server bilan aloqa vaqtincha uzilgan. Birozdan so‘ng shu tugmani yoki buyruqni qayta bosing.";
const LOGIN_CALLBACK_RE = /^login_(ok|no):([a-f0-9]{24})$/;

function formatTashkentTime(value) {
  const date = value ? new Date(value) : new Date();
  try {
    return new Intl.DateTimeFormat("uz-UZ", {
      timeZone: "Asia/Tashkent",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

/** Tasdiqlash xabari: qaysi qurilma va qachon kirish so'raganini ko'rsatadi. */
function buildLoginConfirmText(session) {
  return (
    `🔐 <b>Hatify saytiga kirish so‘rovi</b>\n\n` +
    `💻 Qurilma: <b>${escapeHtml(session.requestDevice || "Noma'lum qurilma")}</b>\n` +
    `🕒 So‘ralgan vaqt: <b>${formatTashkentTime(session.createdAt)}</b>\n\n` +
    `Agar hozir <b>o‘zingiz</b> saytda “Telegram orqali kirish” tugmasini bosgan bo‘lsangiz — tasdiqlang.\n\n` +
    `⚠️ Agar bu havolani sizga <b>kimdir yuborgan</b> bo‘lsa, tasdiqlamang: u sizning akkauntingizga kirib oladi.`
  );
}

/** "Ha, bu men": faqat havolani ochgan hisob, muddati o'tmagan va hali tasdiqlanmagan sessiyani tasdiqlaydi. */
async function confirmLoginSession(sessionId, telegramId) {
  const now = new Date();
  const updated = await OTP.findOneAndUpdate(
    {
      _id: sessionId,
      pendingTelegramId: telegramId,
      verified: { $ne: true },
      expiresAt: { $gt: now },
    },
    { $set: { telegramId, verified: true, verifiedAt: now } },
    { returnDocument: "after" }
  );
  return Boolean(updated);
}

/** "Yo'q, men emas": sessiya darhol yaroqsiz qilinadi — brauzer endi uni tasdiqlay olmaydi. */
async function rejectLoginSession(sessionId, telegramId) {
  // Biroz o'tmishga qo'yiladi: shu millisekundda tekshirilsa ham muddati o'tgan hisoblansin
  const expiresAt = new Date(Date.now() - 1000);
  await OTP.updateOne(
    { _id: sessionId, pendingTelegramId: telegramId, verified: { $ne: true } },
    { $set: { expiresAt } }
  );
}

/** Mini ilovani ochuvchi tugma (Telegram faqat https manzilni qabul qiladi). */
function getWebAppKeyboard() {
  const { appUrl } = env;
  if (!appUrl || !appUrl.startsWith("https://")) return {};
  return Markup.inlineKeyboard([[Markup.button.webApp("🚀 Hatify'ni ochish", appUrl)]]);
}

async function safeEditLoginMessage(ctx, text, extra = {}) {
  try {
    await ctx.editMessageText(text, { parse_mode: "HTML", ...extra });
  } catch {
    // Xabar o'chirilgan yoki o'zgarmagan bo'lishi mumkin
  }
}

const LAUNCH_RETRY_STEP_MS = 2000;
const LAUNCH_RETRY_MAX_MS = 30 * 1000;
/** Shu token bilan boshqa server ishlayotgan bo'lsa (409), lokal nusxa shuncha urinishdan keyin unga yo'l beradi. */
const MAX_LOCAL_CONFLICTS = 12;

/**
 * Botni ishga tushiradi va to'xtab qolsa qayta ishga tushiradi: Telegram'ga ulanib bo'lmagan yoki
 * deploy paytida eski server hali polling qilayotgan (409) holat kirishni butunlay to'xtatib qo'ymasin.
 */
async function keepBotRunning(attempt = 0) {
  const startedAt = Date.now();
  try {
    await bot.telegram
      .deleteWebhook({ drop_pending_updates: false })
      .catch(() => {});
    await bot.launch({ dropPendingUpdates: false });
  } catch (err) {
    const code = err?.response?.error_code;
    console.warn(
      `⚠️ Telegram bot polling xatosi (urinish ${attempt + 1}):`,
      err?.message || err
    );
    // Token noto'g'ri yoki bekor qilingan — qayta urinish foydasiz
    if (code === 401 || code === 404) return;
    if (code === 409 && !env.isProduction && attempt >= MAX_LOCAL_CONFLICTS) return;

    const wasStable = Date.now() - startedAt > MINUTE_MS;
    const nextAttempt = wasStable ? 0 : attempt + 1;
    const delayMs = Math.min(LAUNCH_RETRY_STEP_MS * (nextAttempt || 1), LAUNCH_RETRY_MAX_MS);
    setTimeout(() => keepBotRunning(nextAttempt), delayMs).unref?.();
  }
}

export default function startBot() {
  const token = env.telegram.botToken;

  if (!token) {
    console.warn("⚠️ TELEGRAM_BOT_TOKEN belgilanmagan — Telegram bot ishga tushirilmadi.");
    return null;
  }

  if (bot) {
    return bot;
  }

  try {
    bot = new Telegraf(token);

    // Bitta xabardagi xato (masalan, foydalanuvchi botni bloklagan) faqat shu xabarga ta'sir qiladi.
    // Telegraf'ning standart ishlovchisi xatoni qayta otadi va bot hamma uchun to'xtab qolardi.
    bot.catch((err) => console.error("Bot xatosi:", err?.stack || err));

    // Yordam va "Admin bilan chat" (admin javoblari admin panelidan oldin tutilishi kerak)
    registerSupport(bot);

    // Pro obuna: taklif va sotib olish so'rovi
    registerPro(bot);

    // Admin boshqaruv panelini ulash
    handleRegisterAdmin(bot);

    // /start komandasi
    bot.command("start", async (ctx) => {
      const rawTelegramId = ctx.from?.id ?? ctx.message?.from?.id;
      if (!rawTelegramId) return;
      const telegramId = String(rawTelegramId);
      const firstName =
        ctx.from?.first_name || ctx.message?.from?.first_name || "";
      const lastName =
        ctx.from?.last_name || ctx.message?.from?.last_name || "";
      const username = ctx.from?.username || ctx.message?.from?.username || "";

      const tokenParam = extractStartParam(ctx);

      // t.me/Hatifybot?start=yordam — login tokeni emas, yordam menyusi
      if (tokenParam === SUPPORT_START_PARAM) {
        await sendSupportHelp(ctx).catch((err) => console.error("Yordam xatosi:", err));
        return;
      }

      try {
        // t.me/Hatifybot?start=pro_<hisob> — Pro obuna taklifi
        if (isProStartParam(tokenParam)) {
          await sendProOffer(ctx, tokenParam);
          return;
        }

        // Tokensiz /start bosilgan holat
        if (!tokenParam) {
          // Agar foydalanuvchi Admin bo'lsa, pastki admin tugmalari va Inline Panelni ko'rsatish
          if (isUserAdmin(telegramId)) {
            await ctx.reply(
              `👑 <b>Assalomu alaykum, Hurmatli Admin!</b> 👋\n\n` +
                `Hatify platformasi boshqaruv tizimiga xush kelibsiz. Barcha admin bo'limlari quyidagi tugmalarda joylashgan.`,
              {
                parse_mode: "HTML",
                ...getAdminReplyKeyboard(),
              },
            );
            const overviewText = await renderOverviewMessage();
            await ctx.reply(overviewText, {
              parse_mode: "HTML",
              ...getAdminKeyboard("overview"),
            });
            return;
          }

          const existingUser = await User.findOne({ telegramId });
          const startExtra = { parse_mode: "HTML", ...getWebAppKeyboard() };
          if (existingUser) {
            await ctx.reply(
              `Assalomu alaykum, <b>${escapeHtml(`${existingUser.firstName || ""} ${existingUser.lastName || ""}`.trim())}</b>! 👋\n\n` +
                `Siz Hatify platformasidan ro‘yxatdan o‘tgansiz.\n\n` +
                `👇 Platformani <b>shu yerning o‘zida boshlash</b> uchun quyidagi tugmani bosing.`,
              startExtra,
            );
          } else {
            await ctx.reply(
              `Assalomu alaykum, <b>${escapeHtml(firstName)}</b>! 👋\n\n` +
                `Hatify platformasining rasmiy botiga xush kelibsiz.\n\n` +
                `👇 <b>Shu yerda boshlash</b> uchun quyidagi tugmani bosing — saytga o‘tmasdan, Telegram ichida ro‘yxatdan o‘tib, foydalanishni boshlaysiz.`,
              startExtra,
            );
          }
          return;
        }

        // Token mavjud bo'lgan holat (saytdan kirish so'rovi)
        const session = await OTP.findOne({ token: tokenParam });
        if (!session) {
          await ctx.reply(
            "❌ <b>Xatolik:</b> Login havolasi noto‘g‘ri yoki allaqachon eskirgan. Iltimos, saytdan qaytadan login qiling.",
            { parse_mode: "HTML" }
          );
          return;
        }

        if (new Date(session.expiresAt) < new Date()) {
          await ctx.reply(
            "⏰ <b>Muddati tugagan:</b> Ushbu login havolasining muddati tugagan. Saytdan yangi login havolasini oling.",
            { parse_mode: "HTML" }
          );
          return;
        }

        if (session.verified) {
          await ctx.reply(LOGIN_LINK_USED_TEXT, { parse_mode: "HTML" });
          return;
        }

        // Havola shu Telegram hisobga biriktiriladi: uni boshqa hisob ochib tasdiqlay olmaydi.
        // Kirish faqat quyidagi "Ha, bu men" tugmasi bosilgandagina tasdiqlanadi.
        const reserved = await OTP.findOneAndUpdate(
          {
            _id: session._id,
            verified: { $ne: true },
            expiresAt: { $gt: new Date() },
            pendingTelegramId: { $in: [null, telegramId] },
          },
          {
            $set: {
              pendingTelegramId: telegramId,
              telegramUsername: username,
              telegramFirstName: firstName,
              telegramLastName: lastName,
            },
          },
          { returnDocument: "after" }
        );

        if (!reserved) {
          await ctx.reply(
            "⛔ <b>Bu login havolasi boshqa Telegram hisobda ochilgan.</b>\n\nSaytga qayting va yangi havola oling.",
            { parse_mode: "HTML" }
          );
          return;
        }

        const sessionId = String(session._id);
        await ctx.reply(buildLoginConfirmText(session), {
          parse_mode: "HTML",
          ...Markup.inlineKeyboard([
            [
              Markup.button.callback("✅ Ha, bu men", `login_ok:${sessionId}`),
              Markup.button.callback("❌ Yo‘q, men emas", `login_no:${sessionId}`),
            ],
          ]),
        });
      } catch (err) {
        console.error("Bot start xatosi:", err);
        await ctx.reply(
          isDbConnected()
            ? "❌ Xatolik yuz berdi. Iltimos, sayt orqali qaytadan urinib ko‘ring."
            : DB_OFFLINE_TEXT
        );
      }
    });

    // Saytga kirishni tasdiqlash / rad etish tugmalari
    bot.action(LOGIN_CALLBACK_RE, async (ctx) => {
      const [, decision, sessionId] = ctx.match;
      const telegramId = String(ctx.from?.id || "");
      if (!telegramId) return;

      try {
        if (decision === "no") {
          await rejectLoginSession(sessionId, telegramId);
          await ctx.answerCbQuery("Rad etildi");
          await safeEditLoginMessage(
            ctx,
            "❌ <b>Kirish rad etildi.</b>\n\nAkkauntingiz xavfsiz — bu havola orqali hech kim kira olmaydi. " +
              "Agar havolani sizga kimdir yuborgan bo‘lsa, unga ehtiyot bo‘ling."
          );
          return;
        }

        const confirmed = await confirmLoginSession(sessionId, telegramId);
        if (!confirmed) {
          await ctx.answerCbQuery("Havola eskirgan yoki allaqachon ishlatilgan", {
            show_alert: true,
          });
          await safeEditLoginMessage(
            ctx,
            "⏰ <b>Bu login havolasi endi yaroqsiz.</b> Saytdan qaytadan kiring."
          );
          return;
        }

        const firstName = ctx.from?.first_name || "";
        const username = ctx.from?.username || "";
        const existingUser = await User.findOne({ telegramId });

        let replyText = `✅ <b>Kirish tasdiqlandi!</b>\n\n`;
        replyText += existingUser
          ? `🎉 Brauzeringizga qayting — siz tizimga kirdingiz.\n\nYoki platformani shu yerning o‘zida oching 👇`
          : `🎓 Hatify platformasiga xush kelibsiz!\nSaytga qayting va ism-familiya hamda ta'lim ma'lumotlaringizni to‘ldirib ro‘yxatdan o‘tishni yakunlang.\n\nYoki shu yerning o‘zida davom eting 👇`;

        await ctx.answerCbQuery("Tasdiqlandi");
        await safeEditLoginMessage(ctx, replyText, getWebAppKeyboard());

        // Adminga xabar yuborish
        await notifyPrimaryAdmin(
          `✅ Telegram bot orqali tasdiqlandi: <a href="tg://user?id=${telegramId}">${escapeHtml(firstName)}</a> (@${escapeHtml(username) || "—"})`
        );
      } catch (err) {
        console.error("Login tasdiqlash xatosi:", err);
        await ctx
          .answerCbQuery(
            isDbConnected()
              ? "Xatolik yuz berdi. Saytdan qaytadan urinib ko‘ring."
              : DB_OFFLINE_TEXT,
            { show_alert: true }
          )
          .catch(() => {});
      }
    });

    // Bot menyusida faqat foydalanuvchi komandalari (admin buyruqlari menyudan olib tashlandi)
    bot.telegram
      .setMyCommands([
        { command: "start", description: "🚀 Botni ishga tushirish" },
        { command: "pro", description: "💎 Pro obuna" },
        { command: "yordam", description: "🆘 Yordam va admin bilan bog'lanish" },
      ])
      .catch(() => {});

    keepBotRunning();

    console.log("🤖 Telegram bot muvaffaqiyatli ishga tushirildi...");
    return bot;
  } catch (error) {
    console.error("Telegram botni ishga tushirishda xatolik:", error);
    return null;
  }
}
