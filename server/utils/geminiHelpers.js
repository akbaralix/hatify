import { env } from "../config/env.js";
import { getGeminiPool } from "./geminiClient.js";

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

/** O'zimiz qo'ygan vaqt chegarasi tugadi (model javob bermay osilib qoldi). */
export function isTimeoutError(err) {
  return (
    err?.name === "AbortError" ||
    err?.name === "TimeoutError" ||
    getErrorStatus(err) === 504 ||
    /operation was aborted|timed? ?out/i.test(String(err?.message || ""))
  );
}

/** Kalit noto'g'ri, o'chirilgan yoki ruxsati yo'q */
export function isKeyError(err) {
  const status = getErrorStatus(err);
  return (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API key (not valid|expired)|PERMISSION_DENIED/i.test(String(err?.message || ""))
  );
}

const DEFAULT_KEY_PAUSE_MS = 60 * 1000;
// Kunlik limitda Google "23 soatdan keyin" deydi; limit oldinroq ochilsa (masalan, tarif
// almashsa) sezish uchun soatiga bir marta qayta tekshiriladi
const MAX_KEY_PAUSE_MS = 60 * 60 * 1000;

/** Limiti tugagan kalit qancha vaqt chetda turishi (Google javobidagi retryDelay bo'yicha). */
export function keyPauseMs(err) {
  if (isKeyError(err)) return MAX_KEY_PAUSE_MS;
  const match = /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(String(err?.message || ""));
  const ms = match ? Math.ceil(Number(match[1]) * 1000) : 0;
  return ms > 0 ? Math.min(ms, MAX_KEY_PAUSE_MS) : DEFAULT_KEY_PAUSE_MS;
}

/**
 * `call(client)` ni kalitlar bo'yicha navbatma-navbat bajaradi: limit tugasa yoki kalit
 * yaroqsiz bo'lsa — keyingisiga o'tadi, boshqa xatoda darhol to'xtaydi.
 */
async function runOnKeys(pool, clients, model, call) {
  let quotaError = null;
  let keyError = null;
  for (const client of clients) {
    const result = await call(client);
    if (!result.error) return result;
    const quota = isQuotaError(result.error);
    if (!quota && !isKeyError(result.error)) return result;
    if (quota) quotaError = result.error;
    else keyError = result.error;
    if (pool?.has(client)) {
      pool.block(client, model, keyPauseMs(result.error));
      console.warn(
        `Gemini: ${pool.numberOf(client)}-kalit (${pool.all.length} tadan) ${model} uchun ${quota ? "limiti tugadi" : "yaroqsiz"}`,
      );
    }
  }
  return { error: quotaError || keyError };
}

/** Kalitga bog'liq bir martalik amal (masalan, Live token) — kalit ishlamasa keyingisi bilan. */
export async function withGeminiKeys(model, call, pool = getGeminiPool()) {
  const free = pool.available(model);
  const { value, error } = await runOnKeys(pool, free.length ? free : pool.all, model, async (client) => {
    try {
      return { value: await call(client) };
    } catch (err) {
      return { error: err };
    }
  });
  if (error) throw error;
  return value;
}

/** Files API'ga yuklangan fayl faqat o'sha kalitning loyihasida ochiladi */
function usesUploadedFile(contents) {
  return (
    Array.isArray(contents) &&
    contents.some((content) => content?.parts?.some((part) => part?.fileData))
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
 * generateContent'ni vaqtinchalik xatolarda qayta urinadi. Kalit limiti tugasa shu modelning
 * o'zi keyingi kalit bilan so'raladi. Asosiy model (env.geminiModel / env.geminiFastModel)
 * band yoki barcha kalitlarda limiti tugagan bo'lsa — zaxira modelga o'tadi (u ham bir marta
 * qayta urinadi va kalitlarni birinchisidan boshlab ko'radi).
 * @param {{ baseDelayMs?: number, fallbackTimeoutMs?: number }} [options]
 *   baseDelayMs — fon ishlari (masalan, dars tahlili) uzunroq kutishi mumkin;
 *   fallbackTimeoutMs — berilsa, asosiy model vaqtida javob bermaganda ham zaxiraga o'tiladi va
 *   zaxira modelga shuncha vaqt beriladi.
 */
export async function generateContentWithRetry(
  ai,
  params,
  maxAttempts = 2,
  { baseDelayMs = RETRY_BASE_DELAY_MS, fallbackTimeoutMs = 0, pool = getGeminiPool() } = {},
) {
  const canSwitchKey = Boolean(pool?.has(ai)) && !usesUploadedFile(params.contents);
  const run = (modelParams, attempts) => {
    const free = canSwitchKey ? pool.available(modelParams.model) : [ai];
    // Hammasi chetda bo'lsa ham bir aylanib chiqiladi: limit allaqachon ochilgan bo'lishi mumkin
    return runOnKeys(pool, free.length ? free : pool.all, modelParams.model, (client) =>
      attemptWithRetry(client, modelParams, attempts, baseDelayMs),
    );
  };

  const first = await run(params, maxAttempts);
  if (first.response) return first.response;
  const lastErr = first.error;

  const fallbackModel = env.geminiFallbackModel;
  if (
    [env.geminiModel, env.geminiFastModel].includes(params.model) &&
    fallbackModel &&
    fallbackModel !== params.model &&
    (isTransientError(lastErr) ||
      isQuotaError(lastErr) ||
      (fallbackTimeoutMs > 0 && isTimeoutError(lastErr)))
  ) {
    console.warn(
      `${params.model} failed (${getErrorStatus(lastErr) || "transient"}); falling back to ${fallbackModel}`,
    );
    const fallbackParams = { ...params, model: fallbackModel };
    if (fallbackTimeoutMs > 0) {
      fallbackParams.config = {
        ...params.config,
        httpOptions: { ...params.config?.httpOptions, timeout: fallbackTimeoutMs },
      };
    }
    const second = await run(fallbackParams, 2);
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
