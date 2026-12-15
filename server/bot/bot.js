import "dotenv/config";
import { Telegraf, Markup } from "telegraf";
import OTP from "../db/OTP/otp.js";
import User from "../db/User/User.js";
import { isDbConnected } from "../db/db.js";
import {
  findMemoryOtpById,
  findMemoryOtpByToken,
  findMemoryUserByTelegramId,
} from "../db/memoryStore.js";
import {
  handleRegisterAdmin,
  isUserAdmin,
  renderOverviewMessage,
  getAdminKeyboard,
  getAdminReplyKeyboard,
} from "./admin.js";
import { escapeHtml } from "../utils/escapeHtml.js";
import { env } from "../config/env.js";
import { registerSupport, sendSupportHelp, SUPPORT_START_PARAM } from "./support.js";

let bot = null;
let launchRetryTimer = null;

function getAdminChatId() {
  return env.telegram.primaryAdminId;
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

function findUserByTelegramId(telegramId, dbOnline) {
  return dbOnline
    ? User.findOne({ telegramId })
    : findMemoryUserByTelegramId(telegramId);
}

const LOGIN_LINK_USED_TEXT =
  "⚠️ <b>Bu login havolasi allaqachon ishlatilgan.</b> Saytdan qaytadan kiring.";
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

/** Login sessiyasini id bo'yicha topadi (avval bazadan, bo'lmasa xotiradan). */
async function findLoginSessionById(sessionId) {
  if (isDbConnected()) {
    const session = await OTP.findById(sessionId);
    if (session) return { session, isDbSession: true };
  }
  const memSession = findMemoryOtpById(sessionId);
  return memSession ? { session: memSession, isDbSession: false } : null;
}

/** "Ha, bu men": faqat havolani ochgan hisob, muddati o'tmagan va hali tasdiqlanmagan sessiyani tasdiqlaydi. */
async function confirmLoginSession(sessionId, telegramId) {
  const found = await findLoginSessionById(sessionId);
  if (!found) return false;
  const now = new Date();
  if (found.isDbSession) {
    const updated = await OTP.findOneAndUpdate(
      {
        _id: found.session._id,
        pendingTelegramId: telegramId,
        verified: { $ne: true },
        expiresAt: { $gt: now },
      },
      { $set: { telegramId, verified: true, verifiedAt: now } },
      { returnDocument: "after" }
    );
    return Boolean(updated);
  }
  const s = found.session;
  if (s.pendingTelegramId !== telegramId || s.verified || new Date(s.expiresAt) <= now) {
    return false;
  }
  Object.assign(s, { telegramId, verified: true, verifiedAt: now });
  return true;
}

/** "Yo'q, men emas": sessiya darhol yaroqsiz qilinadi — brauzer endi uni tasdiqlay olmaydi. */
async function rejectLoginSession(sessionId, telegramId) {
  const found = await findLoginSessionById(sessionId);
  if (!found) return;
  // Biroz o'tmishga qo'yiladi: shu millisekundda tekshirilsa ham muddati o'tgan hisoblansin
  const now = new Date(Date.now() - 1000);
  if (found.isDbSession) {
    await OTP.updateOne(
      { _id: found.session._id, pendingTelegramId: telegramId, verified: { $ne: true } },
      { $set: { expiresAt: now } }
    );
    return;
  }
  const s = found.session;
  if (s.pendingTelegramId === telegramId && !s.verified) {
    s.expiresAt = now;
  }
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

const MAX_LAUNCH_RETRIES = 12;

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

    // Yordam va "Admin bilan chat" (admin javoblari admin panelidan oldin tutilishi kerak)
    registerSupport(bot);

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
        const dbOnline = isDbConnected();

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

          const existingUser = await findUserByTelegramId(telegramId, dbOnline);
          if (existingUser) {
            const { appUrl } = env;
            const replyExtra = appUrl
              ? {
                  parse_mode: "HTML",
                  ...Markup.inlineKeyboard([
                    [Markup.button.webApp("🚀 Hatify platformasiga kirish", appUrl)],
                  ]),
                }
              : { parse_mode: "HTML" };

            await ctx.reply(
              `Assalomu alaykum, <b>${escapeHtml(existingUser.firstName)} ${escapeHtml(existingUser.lastName)}</b>! 👋\n\n` +
                `Siz Hatify platformasidan ro‘yxatdan o‘tgansiz. Tizimga kirish uchun quyidagi tugmani bosing.`,
              replyExtra,
            );
          } else {
            await ctx.reply(
              `Assalomu alaykum, <b>${escapeHtml(firstName)}</b>! 👋\n\n` +
                `Hatify platformasining rasmiy botiga xush kelibsiz. Sayt orqali kirish uchun platformadagi "Telegram orqali kirish" tugmasini bosing.`,
              { parse_mode: "HTML" }
            );
          }
          return;
        }

        // Token mavjud bo'lgan holat (saytdan kirish so'rovi)
        let session = null;
        let isDbSession = false;

        if (dbOnline) {
          session = await OTP.findOne({ token: tokenParam });
          if (session) {
            isDbSession = true;
          }
        }

        if (!session) {
          session = findMemoryOtpByToken(tokenParam);
        }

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
        const pendingUpdate = {
          pendingTelegramId: telegramId,
          telegramUsername: username,
          telegramFirstName: firstName,
          telegramLastName: lastName,
        };

        let reserved = false;
        if (isDbSession) {
          reserved = Boolean(
            await OTP.findOneAndUpdate(
              {
                _id: session._id,
                verified: { $ne: true },
                expiresAt: { $gt: new Date() },
                pendingTelegramId: { $in: [null, telegramId] },
              },
              { $set: pendingUpdate },
              { returnDocument: "after" }
            )
          );
        } else if (
          !session.verified &&
          (!session.pendingTelegramId || session.pendingTelegramId === telegramId)
        ) {
          Object.assign(session, pendingUpdate);
          reserved = true;
        }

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
          "❌ Xatolik yuz berdi. Iltimos, sayt orqali qaytadan urinib ko‘ring."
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
        const existingUser = await findUserByTelegramId(telegramId, isDbConnected());

        let replyText = `✅ <b>Kirish tasdiqlandi!</b>\n\n`;
        replyText += existingUser
          ? `🎉 Brauzeringizga qayting — siz tizimga kirdingiz.\n\nYoki platformani shu yerning o‘zida oching 👇`
          : `🎓 Hatify platformasiga xush kelibsiz!\nSaytga qayting va ism-familiya hamda ta'lim ma'lumotlaringizni to‘ldirib ro‘yxatdan o‘tishni yakunlang.\n\nYoki shu yerning o‘zida davom eting 👇`;

        await ctx.answerCbQuery("Tasdiqlandi");
        await safeEditLoginMessage(ctx, replyText, getWebAppKeyboard());

        // Adminga xabar yuborish
        const targetAdminChatId = getAdminChatId();
        if (targetAdminChatId) {
          try {
            await bot.telegram.sendMessage(
              targetAdminChatId,
              `✅ Telegram bot orqali tasdiqlandi: <a href="tg://user?id=${telegramId}">${escapeHtml(firstName)}</a> (@${escapeHtml(username) || "—"})`,
              { parse_mode: "HTML" }
            );
          } catch {
            // Admin chat mavjud bo'lmasa xatolik chiqmasligi uchun
          }
        }
      } catch (err) {
        console.error("Login tasdiqlash xatosi:", err);
        await ctx
          .answerCbQuery("Xatolik yuz berdi. Saytdan qaytadan urinib ko‘ring.", {
            show_alert: true,
          })
          .catch(() => {});
      }
    });

    // Bot menyu komandalarini faqat /start bilan cheklash (admin buyruqlari menyudan olib tashlandi)
    bot.telegram
      .setMyCommands([
        { command: "start", description: "🚀 Botni ishga tushirish" },
        { command: "yordam", description: "🆘 Yordam va admin bilan bog'lanish" },
      ])
      .catch(() => {});

    const launchBotWithRetry = async (attempt = 0) => {
      if (!bot) return;
      try {
        await bot.telegram
          .deleteWebhook({ drop_pending_updates: false })
          .catch(() => {});
        await bot.launch({ dropPendingUpdates: false });
      } catch (err) {
        const msg = err?.message || "";
        const isConflict =
          err?.response?.error_code === 409 || msg.includes("409");
        console.warn(
          `⚠️ Telegram bot polling xatosi (urinish ${attempt + 1}):`,
          msg
        );
        if (isConflict && attempt < MAX_LAUNCH_RETRIES) {
          const delayMs = Math.min(2000 + attempt * 2000, 10000);
          clearTimeout(launchRetryTimer);
          launchRetryTimer = setTimeout(() => {
            launchBotWithRetry(attempt + 1);
          }, delayMs);
          launchRetryTimer.unref?.();
        }
      }
    };

    launchBotWithRetry(0);

    console.log("🤖 Telegram bot muvaffaqiyatli ishga tushirildi...");
    return bot;
  } catch (error) {
    console.error("Telegram botni ishga tushirishda xatolik:", error);
    return null;
  }
}
