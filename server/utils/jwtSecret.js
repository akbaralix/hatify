import "./loadEnv.js";
import crypto from "node:crypto";

function resolveJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length > 0) {
    return process.env.JWT_SECRET.trim();
  }

  // Derive a deterministic secret from persistent deployment environment config
  // so existing 30-day user sessions survive server restarts and cold starts.
  const seed =
    process.env.BOT_TOKEN?.trim() ||
    process.env.MONGODB_URI?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    "";

  if (seed) {
    return crypto
      .createHmac("sha256", seed)
      .update("hatify-jwt-signing-key-v1")
      .digest("hex");
  }

  return crypto.randomBytes(32).toString("hex");
}

export const JWT_SECRET = resolveJwtSecret();
