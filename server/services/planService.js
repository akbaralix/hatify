import UsageCounter from "../db/Usage/UsageCounter.js";
import User, { hasActivePro } from "../db/User/User.js";
import { DAY_MS } from "../config/constants.js";
import { PLAN_LIMITS } from "../config/plans.js";

/** Davrlar Toshkent vaqti bo'yicha almashadi (UTC+5, yozgi vaqt yo'q). */
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

const QUOTAS = Object.freeze({
  aiQuiz: {
    period: { free: "day", pro: "day" },
    free: (limit) =>
      `Bugungi bepul AI limiti tugadi (kuniga ${limit} ta). Pro obuna bilan kuniga ${PLAN_LIMITS.pro.aiQuiz} tagacha tuzasiz.`,
    pro: (limit) => `Bugungi AI limiti tugadi (kuniga ${limit} ta). Ertaga davom ettirishingiz mumkin.`,
  },
  tutor: {
    period: { free: "month", pro: "month" },
    free: (limit) =>
      `Bu oydagi bepul AI Tutor darslari tugadi (oyiga ${limit} ta). Pro obuna bilan oyiga ${PLAN_LIMITS.pro.tutor} tagacha dars o'tasiz.`,
    pro: (limit) => `Bu oydagi AI Tutor darslari tugadi (oyiga ${limit} ta). Keyingi oy boshida limit yangilanadi.`,
  },
  slides: {
    // Bepul tarifda butun hisob uchun jami, Pro'da har oy yangilanadi
    period: { free: "total", pro: "month" },
    free: (limit) =>
      `Bepul taqdimotlar tugadi (hisob uchun jami ${limit} ta). Pro obuna bilan oyiga ${PLAN_LIMITS.pro.slides} tagacha yaratasiz.`,
    pro: (limit) => `Bu oydagi taqdimotlar limiti tugadi (oyiga ${limit} ta). Keyingi oy boshida limit yangilanadi.`,
  },
});

/** Limit tugadi: bepul tarifda PRO_REQUIRED (sayt Pro oynasini ochadi), Pro'da LIMIT_REACHED. */
export class PlanLimitError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "PlanLimitError";
    this.status = 403;
    this.code = code;
  }
}

/** Joriy davr kaliti va u qachon tugashi: kun — "2026-12-28", oy — "2026-12", total — muddatsiz. */
export function currentPeriod(period, now = Date.now()) {
  if (period === "total") return { key: "total", endsAt: null };
  const local = new Date(now + TASHKENT_OFFSET_MS);
  const [y, m, d] = [local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()];
  const iso = local.toISOString();
  return period === "month"
    ? { key: iso.slice(0, 7), endsAt: new Date(Date.UTC(y, m + 1, 1) - TASHKENT_OFFSET_MS) }
    : { key: iso.slice(0, 10), endsAt: new Date(Date.UTC(y, m, d + 1) - TASHKENT_OFFSET_MS) };
}

const planOf = (user) => (hasActivePro(user) ? "pro" : "free");

function counterFor(user, kind) {
  const { key, endsAt } = currentPeriod(QUOTAS[kind].period[planOf(user)]);
  return { id: `${user._id}:${kind}:${key}`, endsAt };
}

function limitError(user, kind) {
  const plan = planOf(user);
  return new PlanLimitError(
    QUOTAS[kind][plan](PLAN_LIMITS[plan][kind]),
    plan === "pro" ? "LIMIT_REACHED" : "PRO_REQUIRED",
  );
}

/**
 * Limitdan bittasini band qiladi; tugagan bo'lsa PlanLimitError. Bitta atomar amal: parallel
 * so'rovlar limitdan oshib keta olmaydi. Ish bajarilmay qolsa qaytgan funksiya joyni bo'shatadi.
 */
export async function takeQuota(user, kind) {
  const limit = PLAN_LIMITS[planOf(user)][kind];
  const { id, endsAt } = counterFor(user, kind);
  for (let attempt = 0; ; attempt += 1) {
    try {
      await UsageCounter.updateOne(
        { _id: id, count: { $lt: limit } },
        // Zaxira kun: soat farqi tufayli joriy davr yozuvi erta o'chib ketmasin
        {
          $inc: { count: 1 },
          ...(endsAt && { $setOnInsert: { expiresAt: new Date(endsAt.getTime() + DAY_MS) } }),
        },
        { upsert: true },
      );
      break;
    } catch (err) {
      if (err?.code !== 11000) throw err;
      // Yozuv bor, lekin filtrga tushmadi: limit tugagan yoki uni parallel so'rov endi yaratdi
      if (attempt >= 1) throw limitError(user, kind);
    }
  }

  let released = false;
  return async function release() {
    if (released) return;
    released = true;
    await UsageCounter.updateOne({ _id: id, count: { $gt: 0 } }, { $inc: { count: -1 } }).catch((err) =>
      console.error("Limitni qaytarib bo'lmadi:", err?.message || err),
    );
  };
}

/** Limit tugaganini oldindan tekshiradi, hech narsa band qilmaydi. */
export async function assertQuotaLeft(user, kind) {
  const doc = await UsageCounter.findById(counterFor(user, kind).id).lean();
  if ((doc?.count || 0) >= PLAN_LIMITS[planOf(user)][kind]) throw limitError(user, kind);
}

/** Foydalanuvchining joriy davrdagi sarfi: { aiQuiz: { used, limit, period }, tutor, slides } */
export async function getUsage(user) {
  const kinds = Object.keys(QUOTAS);
  const ids = kinds.map((kind) => counterFor(user, kind).id);
  const docs = await UsageCounter.find({ _id: { $in: ids } }).lean();
  const counts = new Map(docs.map((doc) => [doc._id, doc.count]));
  const limits = PLAN_LIMITS[planOf(user)];
  return Object.fromEntries(
    kinds.map((kind, i) => [
      kind,
      {
        used: Math.min(counts.get(ids[i]) || 0, limits[kind]),
        limit: limits[kind],
        period: QUOTAS[kind].period[planOf(user)],
      },
    ]),
  );
}

/** Yangi tugash sanasi: muddati tugamagan obuna ustiga qo'shiladi, qolgan kunlar kuymaydi. */
export function extendedProUntil(user, days, now = Date.now()) {
  const current = hasActivePro(user) && user.proUntil ? new Date(user.proUntil).getTime() : now;
  return new Date(Math.max(current, now) + days * DAY_MS);
}

/** To'lovdan keyin Pro'ni uzaytiradi. Umrbod Pro o'zgarmaydi. Foydalanuvchi topilmasa null. */
export async function grantProDays(userId, days) {
  const user = await User.findById(userId).lean();
  if (!user) return null;
  if (hasActivePro(user) && !user.proUntil) return user;
  return User.findByIdAndUpdate(
    userId,
    { $set: { isPro: true, proUntil: extendedProUntil(user, days) } },
    { returnDocument: "after" },
  ).lean();
}
