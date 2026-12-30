import { Markup } from "telegraf";
import { isValidObjectId } from "mongoose";
import { env } from "../config/env.js";
import { MINUTE_MS } from "../config/constants.js";
import { PLAN_LIMITS, PRO_FULL_PRICE_UZS, PRO_PERIOD_DAYS, PRO_PRICE_UZS, formatSum } from "../config/plans.js";
import User, { hasActivePro } from "../db/User/User.js";
import { grantProDays } from "../services/planService.js";
import { escapeHtml } from "../utils/escapeHtml.js";
import { TtlMap } from "../utils/ttlMap.js";
import { openSupportChat } from "./support.js";

/*
 * Pro obunani sotib olish (to'lov qo'lda tekshiriladi):
 * saytdagi "Pro olish" → t.me/bot?start=pro_<hisob id> → "Pro olish" tugmasi → adminlarga so'rov.
 * Foydalanuvchi chekni shu chatga yuboradi (yordam chati orqali adminga yetadi), admin tushgan
 * pulni tekshirib tugmani bosadi va Pro yoqiladi.
 */

const START_PARAM_RE = /^pro(?:_([a-f0-9]{24}))?$/;
const REQUEST_TTL_MS = 10 * MINUTE_MS;
const GRANT_GUARD_MS = 10 * MINUTE_MS;

const recentRequests = new TtlMap(REQUEST_TTL_MS); // `${chatId}:${userId}` -> true
// So'rov har bir adminga boradi: ikkinchi admin (yoki ikkinchi bosish) yana 30 kun qo'shib yubormasin
const recentGrants = new TtlMap(GRANT_GUARD_MS); // userId -> true

export const isProStartParam = (param) => START_PARAM_RE.test(param || "");

const formatDate = (date) =>
  new Date(date).toLocaleDateString("uz-UZ", { timeZone: "Asia/Tashkent" });

const proStatus = (user) => (user.proUntil ? `${formatDate(user.proUntil)} gacha` : "umrbod");

const fullName = (user) => `${user.firstName || ""} ${user.lastName || ""}`.trim() || "Foydalanuvchi";

/** Saytdagi hisob: havoladagi id bo'yicha, bo'lmasa shu Telegram hisobi bo'yicha. */
function findAccount(ctx, accountId) {
  return accountId
    ? User.findById(accountId).lean()
    : User.findOne({ telegramId: String(ctx.from.id) }).lean();
}

export async function sendProOffer(ctx, param = "") {
  const accountId = START_PARAM_RE.exec(param)?.[1];
  const user = await findAccount(ctx, accountId);
  if (!user) {
    await ctx.reply("Avval Hatify saytida ro'yxatdan o'ting, keyin “Pro olish” tugmasini qayta bosing.");
    return;
  }
  const { pro } = PLAN_LIMITS;
  const active = hasActivePro(user);
  await ctx.reply(
    `💎 <b>Hatify Pro</b> — <s>${formatSum(PRO_FULL_PRICE_UZS)}</s> <b>${formatSum(PRO_PRICE_UZS)} so'm</b> / ${PRO_PERIOD_DAYS} kun\n\n` +
      `• Viktorinalar: ${pro.quizzes} tagacha\n` +
      `• AI Tutor: oyiga ${pro.tutor} tagacha dars\n` +
      `• AI bilan savol tuzish: kuniga ${pro.aiQuiz} martagacha\n` +
      `• AI taqdimotlar: oyiga ${pro.slides} tagacha, har biri ${pro.maxSlides} slaydgacha\n` +
      `• O'yin natijalarini Excel'da yuklash\n` +
      `• Ismingiz yonida Pro belgisi\n\n` +
      `👤 Hisob: <b>${escapeHtml(fullName(user))}</b>` +
      (user.username ? ` (@${escapeHtml(user.username)})` : "") +
      (active ? `\n✅ Pro faol: ${proStatus(user)}` : ""),
    {
      parse_mode: "HTML",
      ...(active && !user.proUntil
        ? {}
        : Markup.inlineKeyboard([
            [Markup.button.callback(active ? "💳 Uzaytirish" : "💳 Pro olish", `pro:buy:${user._id}`)],
          ])),
    },
  );
}

async function notifyAdmins(ctx, user) {
  const from = ctx.from;
  const tgName = [from.first_name, from.last_name].filter(Boolean).join(" ") || "Foydalanuvchi";
  // "#uid" — admin shu xabarga Reply qilsa, javob xaridorga boradi (support.js)
  const text =
    `💎 <b>Pro so'rovi</b> — ${formatSum(PRO_PRICE_UZS)} so'm\n` +
    `👤 Hisob: <b>${escapeHtml(fullName(user))}</b>${user.username ? ` (@${escapeHtml(user.username)})` : ""}\n` +
    `💬 Telegram: <a href="tg://user?id=${from.id}">${escapeHtml(tgName)}</a>\n` +
    (hasActivePro(user) ? `📌 Hozir Pro: ${proStatus(user)}\n` : "") +
    `🆔 <code>${from.id}</code> #uid${from.id}\n\n` +
    `<i>Yozish uchun “Reply” qiling. Pul tushganini tekshirgach tugmani bosing.</i>`;
  const keyboard = Markup.inlineKeyboard([
    [
      Markup.button.callback(
        `✅ To'lov keldi, ${PRO_PERIOD_DAYS} kun yoqish`,
        `admin:pro_grant:${user._id}:${from.id}`,
      ),
    ],
  ]);
  const results = await Promise.allSettled(
    env.telegram.adminIds.map((id) =>
      ctx.telegram.sendMessage(id, text, { parse_mode: "HTML", ...keyboard }),
    ),
  );
  return results.some((r) => r.status === "fulfilled");
}

async function handleBuy(ctx) {
  const accountId = ctx.match[1];
  await ctx.answerCbQuery().catch(() => {});
  const user = await findAccount(ctx, accountId);
  if (!user) {
    await ctx.reply("❌ Hisob topilmadi. Saytdan “Pro olish” tugmasini qayta bosing.");
    return;
  }

  const requestKey = `${ctx.from.id}:${accountId}`;
  if (!recentRequests.get(requestKey)) {
    recentRequests.set(requestKey, true);
    if (!(await notifyAdmins(ctx, user))) {
      recentRequests.delete(requestKey);
      await ctx.reply("❌ So'rovni adminga yetkazib bo'lmadi. Birozdan so'ng qayta urinib ko'ring.");
      return;
    }
  }

  openSupportChat(ctx.from.id);
  const details = env.plans.paymentDetails;
  await ctx.reply(
    `✅ <b>So'rovingiz adminga yuborildi.</b>\n\n` +
      `To'lov: <b>${formatSum(PRO_PRICE_UZS)} so'm</b>\n` +
      (details
        ? `Karta: <code>${escapeHtml(details)}</code>\n\nTo'lovdan keyin chek rasmini shu chatga yuboring.`
        : `Admin to'lov ma'lumotlarini shu chatga yozadi. To'lovdan keyin chek rasmini shu yerga yuboring.`) +
      `\nAdmin tekshirgach Pro yoqiladi va sizga xabar keladi.`,
    { parse_mode: "HTML" },
  );
}

/** Admin "To'lov keldi" tugmasi: "admin:pro_grant:<hisob id>:<xaridor chati>" (admin.js chaqiradi). */
export async function handleProGrant(ctx, data) {
  const [, , userId = "", chatId = ""] = data.split(":");
  if (!isValidObjectId(userId)) {
    await ctx.answerCbQuery("Noto'g'ri amal", { show_alert: true });
    return;
  }
  if (recentGrants.get(userId)) {
    await ctx.answerCbQuery("Bu hisobga Pro hozirgina yoqilgan", { show_alert: true });
    return;
  }
  recentGrants.set(userId, true);
  let user;
  try {
    user = await grantProDays(userId, PRO_PERIOD_DAYS);
  } catch (err) {
    recentGrants.delete(userId);
    throw err;
  }
  if (!user) {
    recentGrants.delete(userId);
    await ctx.answerCbQuery("Foydalanuvchi topilmadi", { show_alert: true });
    return;
  }

  const until = proStatus(user);
  await ctx.answerCbQuery("💎 Pro yoqildi");
  await ctx.editMessageReplyMarkup(undefined).catch(() => {});
  await ctx.reply(`✅ <b>${escapeHtml(fullName(user))}</b> uchun Pro yoqildi: ${until}.`, {
    parse_mode: "HTML",
  });
  if (chatId) {
    await ctx.telegram
      .sendMessage(chatId, `🎉 <b>Hatify Pro yoqildi!</b>\n\nMuddati: ${until}. Rahmat!`, {
        parse_mode: "HTML",
      })
      .catch((err) => console.error("Pro xabarini yuborib bo'lmadi:", err?.message || err));
  }
}

/** /start va admin panelidan oldin ro'yxatga olinadi. */
export function registerPro(bot) {
  bot.command("pro", (ctx) => sendProOffer(ctx));
  bot.action(/^pro:buy:([a-f0-9]{24})$/, handleBuy);
}
