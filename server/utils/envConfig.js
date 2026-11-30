export function resolveEnvConfig(env = process.env) {
  const adminChatId = String(env.ADMIN_CHAT_ID || "").trim();
  const botUsername = String(env.BOT_USERNAME || "")
    .replace(/^@/, "")
    .trim();
  const rawAppUrl = String(env.APP_URL || "").trim();
  const appUrl = rawAppUrl.replace(/\/+$/, "");

  return {
    adminChatId,
    botUsername,
    appUrl,
  };
}

export function validateRequiredEnv(env = process.env) {
  const config = resolveEnvConfig(env);
  const errors = [];

  if (!config.adminChatId) {
    errors.push("ADMIN_CHAT_ID belgilanmagan");
  }
  if (!config.botUsername) {
    errors.push("BOT_USERNAME belgilanmagan");
  }
  if (!config.appUrl) {
    errors.push("APP_URL (platforma domeni) belgilanmagan");
  } else {
    try {
      const parsed = new URL(config.appUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        errors.push("APP_URL http:// yoki https:// bilan boshlanishi shart");
      }
    } catch {
      errors.push("APP_URL yaroqli URL manzil emas");
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    config,
  };
}

export function assertRequiredEnv(env = process.env) {
  const result = validateRequiredEnv(env);
  if (!result.valid) {
    const err = new Error(
      `Majburiy muhit o'zgaruvchilari (.env) yetishmayapti yoki noto'g'ri:\n- ${result.errors.join("\n- ")}`,
    );
    err.missingFields = result.errors;
    throw err;
  }
  return result.config;
}
