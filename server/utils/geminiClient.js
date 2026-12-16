import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";

/**
 * Gemini so'rovi shundan uzoq davom etsa uziladi. Aks holda Gemini osilib qolganda so'rov
 * (va unga yuborilgan PDF tanasi xotirada) cheksiz kutib turardi.
 */
const GEMINI_TIMEOUT_MS = 90 * 1000;

let client = null;

/** Bitta umumiy klient (har so'rovda yangisini yaratish shart emas). Kalit yo'q bo'lsa null. */
export function createGeminiClient() {
  if (!env.geminiApiKey) {
    console.warn("GEMINI_API_KEY sozlanmagan — AI so'rovlari bajarilmaydi");
    return null;
  }
  if (!client) {
    client = new GoogleGenAI({
      apiKey: env.geminiApiKey,
      httpOptions: {
        timeout: GEMINI_TIMEOUT_MS,
        headers: {
          "User-Agent": "hatify-server",
        },
      },
    });
  }
  return client;
}
