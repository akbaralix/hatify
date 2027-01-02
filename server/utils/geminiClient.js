import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";

/**
 * Gemini so'rovi shundan uzoq davom etsa uziladi. Aks holda Gemini osilib qolganda so'rov
 * (va unga yuborilgan PDF tanasi xotirada) cheksiz kutib turardi.
 */
const GEMINI_TIMEOUT_MS = 90 * 1000;

/**
 * Bir nechta API kalit navbati. Kalitning biror model bo'yicha limiti tugasa, u shu model uchun
 * vaqtincha chetga olinadi (block) va so'rovlar keyingi kalitga o'tadi; muddat tugagach kalit
 * o'z o'rniga qaytadi. Limitlar har bir modelga alohida, shuning uchun hisob ham kalit + model bo'yicha.
 */
export function createKeyPool(clients, { now = Date.now } = {}) {
  const blockedUntil = new Map();
  const keyOf = (client, model) => `${clients.indexOf(client)}|${model}`;
  const isFree = (client, model) => (blockedUntil.get(keyOf(client, model)) || 0) <= now();

  return {
    all: clients,
    has: (client) => clients.includes(client),
    /** Logda kalitning o'zi emas, faqat tartib raqami ko'rinadi */
    numberOf: (client) => clients.indexOf(client) + 1,
    available: (model) => clients.filter((client) => isFree(client, model)),
    block: (client, model, ms) => blockedUntil.set(keyOf(client, model), now() + ms),
  };
}

let pool = null;

/** Umumiy kalitlar navbati (klientlar bir marta yaratiladi). Kalit yo'q bo'lsa null. */
export function getGeminiPool() {
  if (!env.geminiApiKeys.length) return null;
  if (!pool) {
    pool = createKeyPool(
      env.geminiApiKeys.map(
        (apiKey) =>
          new GoogleGenAI({
            apiKey,
            httpOptions: {
              timeout: GEMINI_TIMEOUT_MS,
              headers: {
                "User-Agent": "hatify-server",
              },
            },
          }),
      ),
    );
  }
  return pool;
}

/** Shu model uchun limiti tugamagan birinchi kalitning klienti. Kalit yo'q bo'lsa null. */
export function createGeminiClient(model = env.geminiModel) {
  const keys = getGeminiPool();
  if (!keys) {
    console.warn("GEMINI_API_KEY sozlanmagan — AI so'rovlari bajarilmaydi");
    return null;
  }
  return keys.available(model)[0] || keys.all[0];
}
