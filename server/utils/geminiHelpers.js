import { env } from "../config/env.js";

/**
 * Gemini so'rovlari uchun umumiy yordamchilar: qayta urinish, zaxira modelga o'tish va
 * xatolarni foydalanuvchiga tushunarli xabarga aylantirish. AI viktorina/slayd
 * (aiController) va AI Tutor bir xil mantiqdan foydalanadi.
 */

const RETRY_BASE_DELAY_MS = 400;

/** Foydalanuvchiga ko'rinadi — texnik tafsilot (kalit nomi) faqat server logida */
export const GEMINI_NOT_CONFIGURED_ERROR =
  "AI yordamchi hozircha ishlamayapti. Birozdan so'ng qayta urinib ko'ring.";

/** AI ba'zan JSON ni ```json ... ``` bloki ichida qaytaradi — o'rovchi belgilarni olib tashlaydi. */
export function stripJsonCodeFence(rawText) {
  return rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/, "")
    .replace(/```$/, "")
    .trim();
}

export function getErrorStatus(err) {
  return Number(err?.status) || 0;
}

// Ulanish darajasidagi xatolar (HTTP javobi umuman kelmagan): tarmoq uzilishi, DNS, ulanish
// tiklanishi. O'zimiz qo'ygan vaqt chegarasi (abort/timeout) bu yerga kirmaydi — u qayta urinilmaydi.
const NETWORK_ERROR_RE =
  /fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|EPIPE|socket hang up|other side closed|UND_ERR_SOCKET|UND_ERR_CONNECT/i;

export function isNetworkError(err) {
  if (getErrorStatus(err)) return false;
  const text = `${err?.message || ""} ${err?.cause?.code || ""} ${err?.cause?.message || ""}`;
  return NETWORK_ERROR_RE.test(text);
}

export function isTransientError(err) {
  const status = getErrorStatus(err);
  const msg = String(err?.message || "");
  return (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    isNetworkError(err)
  );
}

export function isQuotaError(err) {
  return (
    getErrorStatus(err) === 429 ||
    String(err?.message || "").includes("RESOURCE_EXHAUSTED")
  );
}

async function attemptWithRetry(ai, params, maxAttempts, baseDelayMs) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return { response: await ai.models.generateContent(params) };
    } catch (err) {
      lastErr = err;
      if (!isTransientError(err) || attempt === maxAttempts) break;
      await new Promise((r) => setTimeout(r, baseDelayMs * attempt));
    }
  }
  return { error: lastErr };
}

/**
 * generateContent'ni vaqtinchalik xatolarda qayta urinadi. Asosiy model (env.geminiModel)
 * band yoki limiti tugagan bo'lsa — yengilroq zaxira modelga o'tadi (u ham bir marta qayta urinadi).
 * @param {{ baseDelayMs?: number }} [options]  fon ishlari (masalan, dars tahlili) uzunroq kutishi mumkin
 */
export async function generateContentWithRetry(ai, params, maxAttempts = 2, { baseDelayMs = RETRY_BASE_DELAY_MS } = {}) {
  const first = await attemptWithRetry(ai, params, maxAttempts, baseDelayMs);
  if (first.response) return first.response;
  const lastErr = first.error;

  const primaryModel = env.geminiModel;
  const fallbackModel = env.geminiFallbackModel;
  if (
    params.model === primaryModel &&
    fallbackModel &&
    fallbackModel !== primaryModel &&
    (isTransientError(lastErr) || isQuotaError(lastErr))
  ) {
    console.warn(
      `${primaryModel} failed (${getErrorStatus(lastErr) || "transient"}); falling back to ${fallbackModel}`,
    );
    const second = await attemptWithRetry(ai, { ...params, model: fallbackModel }, 2, baseDelayMs);
    if (second.response) return second.response;
    throw second.error;
  }

  throw lastErr;
}

/** Gemini xatosini { status, error } ko'rinishidagi foydalanuvchiga mos javobga aylantiradi. */
export function formatGeminiError(err, fallbackMsg) {
  const rawMsg = String(err?.message || "");
  const status = Number(err?.status) || 500;
  if (
    rawMsg.includes("API_KEY_INVALID") ||
    rawMsg.includes("API key not valid") ||
    status === 403 ||
    rawMsg.includes("PERMISSION_DENIED")
  ) {
    // Sozlash xatosi — foydalanuvchiga ichki tafsilot emas, umumiy xabar; adminga logda
    console.error("Gemini API kaliti noto'g'ri yoki ruxsati yo'q (GEMINI_API_KEY):", rawMsg);
    return {
      status: 503,
      error: "AI xizmati vaqtincha ishlamayapti. Birozdan so'ng qayta urinib ko'ring.",
    };
  }
  if (status === 429 || rawMsg.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      error: "AI so'rovlari limiti vaqtincha tugagan. Birozdan keyin qayta urinib ko'ring.",
    };
  }
  if (
    err?.name === "AbortError" ||
    err?.name === "TimeoutError" ||
    /aborted|timed? ?out/i.test(rawMsg)
  ) {
    return {
      status: 504,
      error: "AI javob berishga ulgurmadi. Kichikroq hajm bilan qayta urinib ko'ring.",
    };
  }
  if (isNetworkError(err)) {
    return {
      status: 503,
      error: "AI xizmati bilan aloqa vaqtincha uzildi. Birozdan so'ng qayta urinib ko'ring.",
    };
  }
  if (status === 503 || rawMsg.includes("UNAVAILABLE")) {
    return {
      status: 503,
      error:
        "AI xizmati hozirda yuklama ostida. Iltimos, bir necha soniyadan so'ng qayta urinib ko'ring.",
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    error: fallbackMsg,
  };
}
