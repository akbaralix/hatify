import { Markup } from "telegraf";
import { env } from "../config/env.js";
import { escapeHtml } from "../utils/escapeHtml.js";
import { TtlMap } from "../utils/ttlMap.js";

/*
 * Yordam va "Admin bilan chat".
 *
 * - t.me/Hatifybot?start=yordam yoki /yordam — yordam menyusi.
 * - "✍️ Adminga yozish" bosilgach foydalanuvchining xabarlari (matn, rasm,
 *   fayl, ovoz) barcha adminlarga nusxalanadi.
 * - Admin o'sha xabarga (yoki uning sarlavhasiga) Telegram'da "Reply" qilsa,
 *   javob foydalanuvchiga yetkaziladi.
 */

export const SUPPORT_START_PARAM = "yordam";

const MINUTE_MS = 60 * 1000;
// Foydalanuvchi "yozish" rejimida qancha turadi (har xabarda yangilanadi)
const SUPPORT_MODE_TTL_MS = 30 * MINUTE_MS;
// Admin chatidagi xabar → foydalanuvchi bog'lanishi (javob berish uchun)
const THREAD_TTL_MS = 7 * 24 * 60 * MINUTE_MS;

// Spamdan himoya: bir foydalanuvchi bir daqiqada shuncha xabardan ko'pini adminlarga yubora olmaydi
// (har bir xabar har bir adminga 2 ta Telegram so'rovi)
const SUPPORT_RATE_WINDOW_MS = MINUTE_MS;
const SUPPORT_RATE_LIMIT = 5;
// Ketma-ket yuborilgan xabarlarga har safar emas, shu oraliqda bir marta tasdiq yoziladi
const SUPPORT_ACK_INTERVAL_MS = 30 * 1000;

const supportMode = new TtlMap(SUPPORT_MODE_TTL_MS); // userId -> true
const supportRate = new TtlMap(SUPPORT_RATE_WINDOW_MS); // userId -> { times, warned, lastAckAt }

/** Xabarni yuborishga ruxsat bormi; limitdan oshgan bo'lsa "warn" (birinchi marta) yoki "drop". */
function checkSupportRate(userId, now = Date.now()) {
  const state = supportRate.get(userId) || { times: [], warned: false, lastAckAt: 0 };
  state.times = state.times.filter((t) => now - t < SUPPORT_RATE_WINDOW_MS);
  let verdict = "ok";
  if (state.times.length >= SUPPORT_RATE_LIMIT) {
    verdict = state.warned ? "drop" : "warn";
    state.warned = true;
  } else {
    state.times.push(now);
    state.warned = false;
  }
  supportRate.set(userId, state);
  return { verdict, state };
}
const adminThreads = new TtlMap(THREAD_TTL_MS); // `${adminChatId}:${messageId}` -> userId

const CHANNEL_URL = "https://t.me/hatifyuz";
const INSTAGRAM_URL = "https://instagram.com/hatify.uz";
// Sarlavhadagi yashirin belgi: server qayta ishga tushsa ham javob qaysi foydalanuvchiga ketishini aniqlash uchun
const USER_TAG_RE = /#uid(\d+)/;

/** Foydalanuvchining keyingi xabarlari (masalan, to'lov cheki) adminlarga yetkaziladi. */
export function openSupportChat(userId) {
  supportMode.set(String(userId), true);
}

function adminChatIds() {
  return env.telegram.adminIds || [];
}

function isAdmin(userId) {
  return adminChatIds().includes(String(userId));
}

function helpKeyboard() {
  const rows = [[Markup.button.callback("✍️ Adminga yozish", "support:open")]];
  if (env.appUrl?.startsWith("https://")) {
    rows.push([Markup.button.webApp("🚀 Hatify'ni ochish", env.appUrl)]);
  }
  rows.push([
    Markup.button.url("📢 Telegram kanal", CHANNEL_URL),
    Markup.button.url("📸 Instagram", INSTAGRAM_URL),
  ]);
  return Markup.inlineKeyboard(rows);
}

const HELP_TEXT =
  `🆘 <b>Hatify — yordam markazi</b>\n\n` +
  `Ko'p so'raladigan savollar:\n\n` +
  `🎮 <b>O'yinga qanday qo'shilaman?</b>\n` +
  `O'qituvchi bergan PIN-kodni saytdagi “O'yinga qo'shilish” bo'limida kiriting — ro'yxatdan o'tish shart emas.\n\n` +
  `🔐 <b>Saytga kira olmayapman</b>\n` +
  `Saytdagi “Telegram orqali kirish” tugmasini bosing va bot yuborgan xabarda “✅ Ha, bu men” ni tanlang.\n\n` +
  `✨ <b>AI savol tuzmayapti</b>\n` +
  `Mavzuni aniqroq yozing (masalan: “7-sinf, fotosintez”). Slayd yoki PDF yuklaganda faylda matn borligini tekshiring.\n\n` +
  `Javob topmadingizmi? Quyidagi tugma orqali <b>admin bilan bog'laning</b> 👇`;

export async function sendSupportHelp(ctx) {
  await ctx.reply(HELP_TEXT, {
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    ...helpKeyboard(),
  });
}

function userLabel(from) {
  const name = [from.first_name, from.last_name].filter(Boolean).join(" ") || "Foydalanuvchi";
  const username = from.username ? ` (@${escapeHtml(from.username)})` : "";
  return `<a href="tg://user?id=${from.id}">${escapeHtml(name)}</a>${username}`;
}

/** Foydalanuvchi xabarini barcha adminlarga yetkazadi; kamida bittasiga yetsa true. */
async function deliverToAdmins(ctx) {
  const from = ctx.from;
  const header =
    `📩 <b>Yordam so'rovi</b>\n` +
    `👤 ${userLabel(from)}\n` +
    `🆔 <code>${from.id}</code> #uid${from.id}\n\n` +
    `<i>Javob berish uchun shu xabarga yoki ostidagi xabarga “Reply” qiling.</i>`;

  let delivered = false;
  for (const adminId of adminChatIds()) {
    try {
      const head = await ctx.telegram.sendMessage(adminId, header, { parse_mode: "HTML" });
      adminThreads.set(`${adminId}:${head.message_id}`, String(from.id));
      const copy = await ctx.telegram.copyMessage(adminId, ctx.chat.id, ctx.message.message_id, {
        reply_parameters: { message_id: head.message_id },
      });
      adminThreads.set(`${adminId}:${copy.message_id}`, String(from.id));
      delivered = true;
    } catch (err) {
      console.error("Yordam xabarini adminga yuborib bo'lmadi:", err?.message || err);
    }
  }
  return delivered;
}

/** Admin javob bergan xabardan foydalanuvchi id sini topadi (avval xotiradan, keyin #uid belgisidan). */
function resolveTargetUser(ctx) {
  const replied = ctx.message?.reply_to_message;
  if (!replied) return null;
  const fromMap = adminThreads.get(`${ctx.chat.id}:${replied.message_id}`);
  if (fromMap) return fromMap;
  const text = replied.text || replied.caption || "";
  const match = USER_TAG_RE.exec(text);
  // #uid belgisi faqat botning o'zi yuborgan sarlavhada ishonchli
  return match && replied.from?.is_bot ? match[1] : null;
}

const closeKeyboard = Markup.inlineKeyboard([
  [Markup.button.callback("✅ Suhbatni yakunlash", "support:close")],
]);

/** /start dan oldin ro'yxatga olinadi: tugmalar, foydalanuvchi xabarlari va admin javoblari. */
export function registerSupport(bot) {
  bot.command("yordam", (ctx) => sendSupportHelp(ctx));

  bot.action("support:open", async (ctx) => {
    supportMode.set(String(ctx.from.id), true);
    await ctx.answerCbQuery().catch(() => {});
    await ctx.reply(
      `✍️ <b>Savolingizni yozing</b>\n\n` +
        `Matn, rasm, fayl yoki ovozli xabar yuborishingiz mumkin — hammasi adminga yetkaziladi. ` +
        `Javob shu chatga keladi.`,
      { parse_mode: "HTML", ...closeKeyboard },
    );
  });

  bot.action("support:close", async (ctx) => {
    supportMode.delete(String(ctx.from.id));
    await ctx.answerCbQuery("Suhbat yakunlandi").catch(() => {});
    await ctx.reply(
      "🙏 Rahmat! Yana savol bo'lsa, /yordam buyrug'ini yuboring.",
      Markup.inlineKeyboard([[Markup.button.callback("✍️ Yana yozish", "support:open")]]),
    );
  });

  bot.use(async (ctx, next) => {
    const msg = ctx.message;
    if (!msg || ctx.chat?.type !== "private" || !ctx.from) return next();
    if (msg.text?.startsWith("/")) return next();

    const userId = String(ctx.from.id);

    // Admin: yordam so'roviga "Reply" qilingan javob → foydalanuvchiga
    if (isAdmin(userId) && msg.reply_to_message) {
      const target = resolveTargetUser(ctx);
      if (!target) return next();
      try {
        await ctx.telegram.sendMessage(target, "💬 <b>Hatify admini javobi:</b>", {
          parse_mode: "HTML",
        });
        await ctx.telegram.copyMessage(target, ctx.chat.id, msg.message_id, closeKeyboard);
        // Foydalanuvchi javobga darhol yoza olsin
        supportMode.set(target, true);
        await ctx.reply("✅ Javob foydalanuvchiga yuborildi.", {
          reply_parameters: { message_id: msg.message_id },
        });
      } catch (err) {
        console.error("Admin javobini yuborib bo'lmadi:", err?.message || err);
        await ctx.reply("❌ Yuborilmadi: foydalanuvchi botni bloklagan bo'lishi mumkin.");
      }
      return;
    }

    // Foydalanuvchi "Adminga yozish" rejimida
    if (!isAdmin(userId) && supportMode.get(userId)) {
      supportMode.set(userId, true); // muddatni yangilash
      const { verdict, state } = checkSupportRate(userId);
      if (verdict === "warn") {
        await ctx.reply("⏳ Juda ko'p xabar yubordingiz. Iltimos, bir daqiqadan so'ng yozing.");
        return;
      }
      if (verdict === "drop") return;

      const ok = await deliverToAdmins(ctx);
      const now = Date.now();
      if (!ok) {
        await ctx.reply("❌ Hozir xabarni yetkazib bo'lmadi. Birozdan so'ng qayta urinib ko'ring.");
      } else if (now - state.lastAckAt >= SUPPORT_ACK_INTERVAL_MS) {
        state.lastAckAt = now;
        await ctx.reply("✅ Xabaringiz adminga yuborildi. Tez orada javob beramiz!", closeKeyboard);
      }
      return;
    }

    return next();
  });
}
