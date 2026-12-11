import crypto from "node:crypto";

// Mini ilova odatda shu muddat ichida ochiq turadi; eskiroq initData qabul qilinmaydi
export const INIT_DATA_MAX_AGE_SEC = 24 * 60 * 60;
const MAX_INIT_DATA_LENGTH = 4096;

/**
 * Telegram Mini App `initData` qatorini tekshiradi (Telegram hujjatidagi algoritm):
 *   secret_key = HMAC_SHA256(key = "WebAppData", data = bot_token)
 *   hash       = hex(HMAC_SHA256(key = secret_key, data = data_check_string))
 * data_check_string — `hash` dan tashqari barcha maydonlar, kalit bo'yicha saralanib,
 * "kalit=qiymat" ko'rinishida "\n" bilan birlashtirilgan.
 *
 * Imzo to'g'ri va muddati o'tmagan bo'lsa { user, authDate } qaytaradi, aks holda null.
 * Imzoni faqat bot tokeni egasi (server) yarata oladi — mijoz uni soxtalashtira olmaydi.
 */
export function verifyTelegramInitData(
  initData,
  botToken,
  { maxAgeSec = INIT_DATA_MAX_AGE_SEC, now = Date.now() } = {},
) {
  if (typeof initData !== "string" || !initData || initData.length > MAX_INIT_DATA_LENGTH) {
    return null;
  }
  if (typeof botToken !== "string" || !botToken) return null;

  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) return null;
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest();
  const actual = Buffer.from(receivedHash, "hex");
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    return null;
  }

  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || authDate <= 0) return null;
  const ageSec = now / 1000 - authDate;
  if (ageSec > maxAgeSec || ageSec < -300) return null;

  let user = null;
  try {
    user = JSON.parse(params.get("user") || "null");
  } catch {
    return null;
  }
  if (!user || (typeof user.id !== "number" && typeof user.id !== "string")) return null;

  return { user, authDate };
}
