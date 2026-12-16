import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_ENV_PATH = path.resolve(__dirname, "../../.env");

const VALID_NODE_ENVS = new Set(["development", "production", "test"]);

export function loadRootEnv(envPath = ROOT_ENV_PATH) {
  if (!fs.existsSync(envPath)) return false;
  const parsed = dotenv.parse(fs.readFileSync(envPath));
  for (const [key, value] of Object.entries(parsed)) {
    if (
      typeof value === "string" &&
      value.trim() !== "" &&
      (!process.env[key] || process.env[key].trim() === "")
    ) {
      process.env[key] = value;
    }
  }
  return true;
}

loadRootEnv();

function cleanString(value) {
  return typeof value === "string" ? value.trim() : String(value ?? "").trim();
}

function isValidHttpUrl(raw) {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function parseEnvConfig(rawEnv = process.env) {
  const formatErrors = [];
  const missingErrors = [];

  const rawNodeEnv = cleanString(rawEnv.NODE_ENV);
  const nodeEnv = rawNodeEnv || "development";
  if (rawNodeEnv && !VALID_NODE_ENVS.has(rawNodeEnv)) {
    formatErrors.push(
      "NODE_ENV faqat 'development', 'production' yoki 'test' bo'lishi mumkin",
    );
  }
  const isProduction = nodeEnv === "production";

  const rawPort = cleanString(rawEnv.PORT);
  // Vite (3000, strictPort) proksisi va .env.example bilan bir xil — PORT berilmasa to'qnashmasin
  let port = 3001;
  if (rawPort) {
    const parsedPort = Number(rawPort);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      formatErrors.push("PORT 1 dan 65535 gacha butun son bo'lishi kerak");
    } else {
      port = parsedPort;
    }
  }

  const rawAppUrl = cleanString(rawEnv.APP_URL);
  let appUrl = "";
  if (!rawAppUrl) {
    missingErrors.push("APP_URL belgilanmagan");
  } else if (!isValidHttpUrl(rawAppUrl)) {
    formatErrors.push("APP_URL yaroqli http:// yoki https:// URL emas");
  } else {
    appUrl = rawAppUrl.replace(/\/+$/, "");
  }

  const rawCorsOrigins = cleanString(rawEnv.CORS_ORIGINS);
  const corsOriginSet = new Set();
  if (rawCorsOrigins) {
    for (const entry of rawCorsOrigins.split(",")) {
      const origin = entry.trim().replace(/\/+$/, "");
      if (!origin) continue;
      if (!isValidHttpUrl(origin)) {
        formatErrors.push(
          "CORS_ORIGINS tarkibida noto'g'ri URL mavjud (http:// yoki https:// kerak)",
        );
      } else {
        corsOriginSet.add(new URL(origin).origin);
      }
    }
  }
  if (appUrl) {
    corsOriginSet.add(new URL(appUrl).origin);
  }

  const dbUrl = cleanString(rawEnv.DB_URL);
  if (!dbUrl) {
    missingErrors.push("DB_URL belgilanmagan");
  } else if (
    !dbUrl.startsWith("mongodb://") &&
    !dbUrl.startsWith("mongodb+srv://")
  ) {
    formatErrors.push(
      "DB_URL 'mongodb://' yoki 'mongodb+srv://' bilan boshlanishi shart",
    );
  }

  const rawJwtSecret = cleanString(rawEnv.JWT_SECRET);
  if (!rawJwtSecret) {
    missingErrors.push("JWT_SECRET belgilanmagan");
  }
  const jwtSecret = rawJwtSecret || crypto.randomBytes(32).toString("hex");

  const geminiApiKey = cleanString(rawEnv.GEMINI_API_KEY);
  // Model nomlari kodga qotirilmasin: yangi model chiqsa yoki eskisi o'chirilsa env orqali almashtiriladi
  const geminiModel = cleanString(rawEnv.GEMINI_MODEL) || "gemini-4-hydrogen";
  const geminiFallbackModel =
    cleanString(rawEnv.GEMINI_FALLBACK_MODEL) || "gemini-3.1-flash-lite";
  // Ixtiyoriy: bo'sh bo'lsa "Google orqali kirish" o'chiq turadi
  const googleClientId = cleanString(rawEnv.GOOGLE_CLIENT_ID);
  const botToken = cleanString(rawEnv.TELEGRAM_BOT_TOKEN);
  const botUsername = cleanString(rawEnv.TELEGRAM_BOT_USERNAME).replace(
    /^@/,
    "",
  );
  const rawAdminIds = cleanString(rawEnv.TELEGRAM_ADMIN_IDS);
  const adminIds = Array.from(
    new Set(
      rawAdminIds
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  );

  if (!botToken) {
    missingErrors.push("TELEGRAM_BOT_TOKEN belgilanmagan");
  }
  if (!botUsername) {
    missingErrors.push("TELEGRAM_BOT_USERNAME belgilanmagan");
  }
  if (adminIds.length === 0) {
    missingErrors.push("TELEGRAM_ADMIN_IDS belgilanmagan");
  }

  const config = Object.freeze({
    nodeEnv,
    isProduction,
    port,
    appUrl,
    corsOrigins: Object.freeze(Array.from(corsOriginSet)),
    dbUrl,
    jwtSecret,
    geminiApiKey,
    geminiModel,
    geminiFallbackModel,
    google: Object.freeze({
      clientId: googleClientId,
    }),
    telegram: Object.freeze({
      botToken,
      botUsername,
      adminIds: Object.freeze(adminIds),
      primaryAdminId: adminIds[0] || "",
    }),
  });

  return {
    config,
    formatErrors,
    missingErrors,
  };
}

export function assertValidEnv(
  rawEnv = process.env,
  { requireAll = false } = {},
) {
  const { config, formatErrors, missingErrors } = parseEnvConfig(rawEnv);

  if (formatErrors.length > 0) {
    const err = new Error(
      `Muhit o'zgaruvchilari (.env) noto'g'ri formatda:\n- ${formatErrors.join("\n- ")}`,
    );
    err.validationErrors = formatErrors;
    throw err;
  }

  if ((requireAll || config.isProduction) && missingErrors.length > 0) {
    const err = new Error(
      `Majburiy muhit o'zgaruvchilari (.env) yetishmayapti:\n- ${missingErrors.join("\n- ")}`,
    );
    err.missingFields = missingErrors;
    throw err;
  }

  return { config, missingErrors };
}

const initialValidation = parseEnvConfig(process.env);

export const env = initialValidation.config;
/**
 * JWT kaliti tayyor KeyObject sifatida. jsonwebtoken oddiy qator berilganda har bir
 * tekshiruvda uni avval ochiq kalit sifatida o'qishga urinadi (createPublicKey) — bu
 * yuklama ostida CPU ning ~10% ini olgan. Imzo aynan bir xil, eski tokenlar ishlaydi.
 */
export const JWT_SECRET = crypto.createSecretKey(Buffer.from(env.jwtSecret, "utf8"));

export default env;
