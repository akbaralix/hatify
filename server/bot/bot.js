import "dotenv/config";
import { Telegraf, Markup } from "telegraf";
import OTP from "../db/OTP/otp.js";
import User from "../db/User/User.js";
import { isDbConnected } from "../db/db.js";
import {
  findMemoryOtpByTokenOrHash,
  findMemoryUserByTelegramId,
} from "../db/memoryStore.js";
import {
  handleRegisterAdmin,
  isUserAdmin,
  renderOverviewMessage,
  getAdminKeyboard,
} from "./admin.js";
import { setSocketIO } from "../services/analyticsService.js";
import { escapeHtml } from "../utils/escapeHtml.js";

let bot = null;
let resolvedBotUsername = "";
let getMePromise = null;
let launchRetryTimer = null;
export const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID || 907402803;

export function getBot() {
  return bot;
}

export function getBotUsername() {
  return resolvedBotUsername;
}

export async function ensureBotUsername() {
  const envName = (process.env.BOT_USERNAME || "").replace(/^@/, "").trim();
  if (envName) return envName;
  if (resolvedBotUsername) return resolvedBotUsername;
  if (!bot) return "";

  if (!getMePromise) {
    getMePromise = bot.telegram
      .getMe()
      .then((me) => {
        if (me?.username) {
          resolvedBotUsername = me.username;
        }
        return resolvedBotUsername;
      })
      .catch(() => resolvedBotUsername)
      .finally(() => {
        getMePromise = null;
      });
  }

  return await getMePromise;
}

export default function startBot(io = null) {
  if (io) {
    setSocketIO(io);
  }

  const token = process.env.BOT_TOKEN;

  if (!token) {
    console.error("❌ BOT_TOKEN belgilanmagan (.env faylini tekshiring).");
    return null;
  }

  if (bot) {
    return bot;
  }

  try {
    bot = new Telegraf(token);

    // Admin boshqaruv panelini ulash
    handleRegisterAdmin(bot, ADMIN_CHAT_ID);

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

      let tokenParam = typeof ctx.match === "string" ? ctx.match.trim() : null;
      if (!tokenParam && ctx.message?.text) {
        const parts = ctx.message.text.split(" ");
        if (parts.length > 1) {
          tokenParam = parts.slice(1).join(" ").trim();
        }
      }

      try {
        const dbOnline = isDbConnected();

        // Tokensiz /start bosilgan holat
        if (!tokenParam) {
          // Agar foydalanuvchi Admin bo'lsa, to'g'ridan-to'g'ri Admin Panelni ko'rsatish
          if (isUserAdmin(telegramId, ADMIN_CHAT_ID)) {
            const overviewText = await renderOverviewMessage();
            await ctx.reply(
              `👑 <b>Assalomu alaykum, Hurmatli Admin!</b> 👋\n\n` +
                `Hatify platformasi boshqaruv tizimiga xush kelibsiz. Sayt statistikasi real vaqtda:\n\n` +
                overviewText,
              {
                parse_mode: "HTML",
                ...getAdminKeyboard("overview"),
              }
            );
            return;
          }

          const existingUser = dbOnline
            ? await User.findOne({ telegramId })
            : findMemoryUserByTelegramId(telegramId);
          if (existingUser) {
            await ctx.reply(
              `Assalomu alaykum, <b>${escapeHtml(existingUser.firstName)} ${escapeHtml(existingUser.lastName)}</b>! 👋\n\n` +
                `Siz Hatif platformasidan ro‘yxatdan o‘tgansiz. Tizimga kirish uchun quyidagi tugmani bosing.`,
              {
                parse_mode: "HTML",
                ...Markup.inlineKeyboard([
                  [
                    Markup.button.webApp(
                      "🚀 Hatif platformasiga kirish",
                      "https://eduziyo.web.app"
                    ),
                  ],
                ]),
              }
            );
          } else {
            await ctx.reply(
              `Assalomu alaykum, <b>${escapeHtml(firstName)}</b>! 👋\n\n` +
                `Hatif platformasining rasmiy botiga xush kelibsiz. Sayt orqali kirish uchun platformadagi "Telegram orqali kirish" tugmasini bosing.`,
              { parse_mode: "HTML" }
            );
          }
          return;
        }

        // Token mavjud bo'lgan holat (Saytdan kirish OTP)
        let session = null;
        let isDbSession = false;

        if (dbOnline) {
          session = await OTP.findOne({
            $or: [{ token: tokenParam }, { tokenHash: tokenParam }],
          });
          if (session) {
            isDbSession = true;
          }
        }

        if (!session) {
          session = findMemoryOtpByTokenOrHash(tokenParam);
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

        const verifiedUpdate = {
          telegramId,
          telegramUsername: username,
          telegramFirstName: firstName,
          telegramLastName: lastName,
          verified: true,
          verifiedAt: new Date(),
        };

        if (isDbSession) {
          await OTP.findOneAndUpdate(
            { _id: session._id },
            { $set: verifiedUpdate },
            { returnDocument: "after" }
          );
        } else {
          Object.assign(session, verifiedUpdate);
        }

        const existingUser = dbOnline
          ? await User.findOne({ telegramId })
          : findMemoryUserByTelegramId(telegramId);

        let replyText = `✅ <b>Telegram hisobingiz muvaffaqiyatli tasdiqlandi!</b>\n\n`;
        replyText += `Salom, <b>${escapeHtml(firstName)}</b> 👋\n\n`;

        if (existingUser) {
          replyText += `🎉 Siz muvaffaqiyatli tizimga kirdingiz! Brauzeringizga qaytib ishlashni davom ettirishingiz mumkin.`;
        } else {
          replyText += `🎓 Hatif platformasiga xush kelibsiz!\nSaytga qayting va ism-familiya hamda ta'lim ma'lumotlaringizni to‘ldirib ro‘yxatdan o‘tishni yakunlang.`;
        }

        await ctx.reply(replyText, { parse_mode: "HTML" });

        // Adminga xabar yuborish
        try {
          await bot.telegram.sendMessage(
            ADMIN_CHAT_ID,
            `✅ Telegram bot orqali tasdiqlandi: <a href="tg://user?id=${telegramId}">${escapeHtml(firstName)}</a> (@${username || "—"})`,
            { parse_mode: "HTML" }
          );
        } catch {
          // Admin chat mavjud bo'lmasa xatolik chiqmasligi uchun
        }
      } catch (err) {
        console.error("Bot start xatosi:", err);
        await ctx.reply(
          "❌ Xatolik yuz berdi. Iltimos, sayt orqali qaytadan urinib ko‘ring."
        );
      }
    });

    // Bot menyu komandalarini o'rnatish
    bot.telegram
      .setMyCommands([
        { command: "admin", description: "👑 Admin boshqaruv paneli" },
        { command: "stats", description: "📊 To'liq statistika" },
        { command: "online", description: "🟢 Onlayn va tashriflar" },
        { command: "users", description: "👥 Foydalanuvchilar" },
        { command: "quizzes", description: "🎯 O'yinlar va viktorinalar" },
        { command: "otp", description: "🔐 OTP va kirish sessiyalari" },
        { command: "server", description: "🖥 Server holati" },
        { command: "broadcast", description: "📢 Foydalanuvchilarga xabar" },
        { command: "start", description: "🚀 Botni ishga tushirish" },
      ])
      .catch(() => {});

    ensureBotUsername().catch(() => {});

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
        if (isConflict && attempt < 12) {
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
