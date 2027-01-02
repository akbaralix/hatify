import test from "node:test";
import assert from "node:assert/strict";
import { parseEnvConfig, assertValidEnv } from "./env.js";

const VALID_ENV = {
  NODE_ENV: "production",
  PORT: "8080",
  APP_URL: "https://hatify-uz.web.app/",
  CORS_ORIGINS: "https://hatify-uz.web.app/, http://localhost:3000",
  DB_URL: "mongodb+srv://user:pass@cluster.example.net/hatify",
  JWT_SECRET: "super-secret-jwt-key-12345",
  GEMINI_API_KEY: "gemini-key-xyz",
  TELEGRAM_BOT_TOKEN: "123456:ABC-DEF",
  TELEGRAM_BOT_USERNAME: "@hatifybot",
  TELEGRAM_ADMIN_IDS: "111222, 333444, 111222",
};

test("parseEnvConfig normalizes canonical env vars and strips @ and trailing slashes", () => {
  const { config, formatErrors, missingErrors } = parseEnvConfig(VALID_ENV);
  assert.deepEqual(formatErrors, []);
  assert.deepEqual(missingErrors, []);
  assert.equal(config.nodeEnv, "production");
  assert.equal(config.isProduction, true);
  assert.equal(config.port, 8080);
  assert.equal(config.appUrl, "https://hatify-uz.web.app");
  assert.deepEqual(config.corsOrigins, [
    "https://hatify-uz.web.app",
    "http://localhost:3000",
  ]);
  assert.equal(config.telegram.botUsername, "hatifybot");
  assert.deepEqual(config.telegram.adminIds, ["111222", "333444"]);
  assert.equal(config.telegram.primaryAdminId, "111222");
});

test("parseEnvConfig rejects invalid PORT, APP_URL, DB_URL, CORS_ORIGINS, and NODE_ENV", () => {
  const { formatErrors } = parseEnvConfig({
    NODE_ENV: "staging",
    PORT: "99999",
    APP_URL: "ftp://hatify-uz.web.app",
    CORS_ORIGINS: "not-a-url",
    DB_URL: "postgres://localhost/db",
  });
  assert.equal(formatErrors.length, 5);
  assert.throws(() => assertValidEnv({ PORT: "abc" }), /PORT/);
});

test("assertValidEnv throws clearly in strict/production mode when required vars are missing without leaking secrets", () => {
  assert.throws(
    () => assertValidEnv({ NODE_ENV: "production" }),
    (err) => {
      assert.match(err.message, /DB_URL/);
      assert.match(err.message, /JWT_SECRET/);
      assert.match(err.message, /TELEGRAM_BOT_TOKEN/);
      assert.match(err.message, /TELEGRAM_ADMIN_IDS/);
      return true;
    },
  );
});

test("assertValidEnv allows non-production startup with missing optional vars while returning missingErrors", () => {
  const res = assertValidEnv({ NODE_ENV: "development" });
  assert.equal(res.config.port, 3001);
  assert.ok(res.missingErrors.length > 0);
});

test("Gemini kalitlari: vergul bilan ajratiladi, bo'sh va takrorlari tashlanadi", () => {
  const keys = (value) => parseEnvConfig({ ...VALID_ENV, GEMINI_API_KEY: value }).config.geminiApiKeys;
  assert.deepEqual(keys("k1"), ["k1"]);
  assert.deepEqual(keys("k1, k2,,k3 ,k1,"), ["k1", "k2", "k3"]);
  assert.deepEqual(keys('"k1,k2"'), ["k1", "k2"]);
  assert.deepEqual(keys(""), []);
});
