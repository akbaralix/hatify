import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";

export function createGeminiClient() {
  if (!env.geminiApiKey) return null;
  return new GoogleGenAI({
    apiKey: env.geminiApiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}
