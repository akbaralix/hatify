import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import mongoose from "mongoose";

process.env.TELEGRAM_BOT_TOKEN = "1:fake";
process.env.TELEGRAM_BOT_USERNAME = "testbot";
process.env.TELEGRAM_ADMIN_IDS = "999,998";
process.env.GOOGLE_CLIENT_ID = "test-client";
const { Telegram } = await import("telegraf");
const { OAuth2Client } = await import("google-auth-library");
const { default: startBot } = await import("../bot/bot.js");
const { default: OTP } = await import("../db/OTP/otp.js");
const { default: User } = await import("../db/User/User.js");
const { default: authRoutes } = await import("./authRoutes.js");

test("Google orqali kirilganda bosh adminga xabar boradi, xabar xatosi kirishni to'xtatmaydi", async (t) => {
  Object.defineProperty(mongoose.connection, "readyState", { get: () => 1 });
  for (const level of ["log", "warn", "error"]) t.mock.method(console, level, () => {});

  const sent = [];
  let telegramDown = false;
  t.mock.method(Telegram.prototype, "callApi", async (method, payload) => {
    if (method === "getMe") return { id: 1, is_bot: true, username: "testbot", first_name: "Test" };
    if (method === "getUpdates") return new Promise((resolve) => setTimeout(resolve, 20, []));
    if (method === "sendMessage") {
      sent.push(payload);
      if (telegramDown) throw new Error("ETIMEDOUT");
    }
    return true;
  });
  const bot = startBot();

  let tokenIsValid = true;
  t.mock.method(OAuth2Client.prototype, "getTokenInfo", async () => {
    if (!tokenIsValid) throw new Error("invalid_token");
    return { sub: "g1", aud: "test-client", email: "ali@example.com", email_verified: true };
  });
  const realFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", (url, init) =>
    String(url).includes("googleapis.com")
      ? Promise.resolve(Response.json({ sub: "g1", given_name: "<Ali>", family_name: "Valiyev" }))
      : realFetch(url, init),
  );

  let stored = null;
  t.mock.method(OTP.prototype, "save", async function save() { return this; });
  t.mock.method(User, "findOne", () => Object.assign(Promise.resolve(stored), { select: () => ({ lean: async () => null }) }));
  t.mock.method(User, "countDocuments", async () => 0);
  t.mock.method(User, "estimatedDocumentCount", async () => { throw new Error("reyting kerak emas"); });
  t.mock.method(User.prototype, "save", async function save() { return this; });

  const server = express().use(express.json()).use("/", authRoutes).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    bot.stop();
  });
  const login = async () => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessToken: "token" }),
    });
    return { status: res.status, body: await res.json() };
  };

  assert.equal((await login()).body.isNewUser, true);
  assert.equal(sent.length, 1);
  assert.equal(String(sent[0].chat_id), "999", "Telegram kirishidagidek faqat bosh adminga");
  assert.match(sent[0].text, /Google orqali kirdi: <b>&lt;Ali&gt; Valiyev<\/b> \(ali@example\.com\)/);
  assert.match(sent[0].text, /Yangi foydalanuvchi/);

  stored = new User({ googleId: "g1", firstName: "Vali", username: "vali_1" });
  telegramDown = true;
  const again = await login();
  assert.equal(again.status, 200, "Telegram ishlamasa ham kiradi");
  assert.ok(again.body.token);
  assert.equal(sent.length, 2);
  assert.match(sent[1].text, /<b>Vali<\/b>/);
  assert.doesNotMatch(sent[1].text, /Yangi foydalanuvchi/);

  tokenIsValid = false;
  assert.equal((await login()).status, 401);
  assert.equal(sent.length, 2, "tasdiqlanmagan hisob haqida xabar bormaydi");
});
