import "./loadEnv.js";
import crypto from "node:crypto";

function resolveJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length > 0) {
    return process.env.JWT_SECRET.trim();
  }

  const seed = process.env.DATABASE_URL?.trim();

  if (seed) {
    return crypto
      .createHmac("sha256", seed)
      .update("hatify-jwt-signing-key-v1")
      .digest("hex");
  }

  return crypto.randomBytes(32).toString("hex");
}

export const JWT_SECRET = resolveJwtSecret();
