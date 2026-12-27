import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

process.env.TELEGRAM_BOT_TOKEN = "1:fake";
const { Telegram, TelegramError } = await import("telegraf");
const { default: startBot } = await import("./bot.js");

const nextTick = () => new Promise((resolve) => setImmediate(resolve));

test("bot tarmoq xatosidan va botni bloklagan foydalanuvchidan keyin ham ishlayveradi", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const level of ["log", "warn", "error"]) t.mock.method(console, level, () => {});
  mongoose.set("bufferCommands", false); // connectDB() kabi: ulanmagan baza darhol xato beradi

  const calls = { getMe: 0, sendMessage: 0, pollsAfterBlock: 0, restartsAfterBlock: 0 };
  const start = {
    update_id: 1,
    message: {
      message_id: 1,
      date: 0,
      chat: { id: 555, type: "private" },
      from: { id: 555, is_bot: false, first_name: "Ali" },
      text: "/start",
      entities: [{ type: "bot_command", offset: 0, length: 6 }],
    },
  };
  const queue = [[start]];
  t.mock.method(Telegram.prototype, "callApi", async (method, payload) => {
    await nextTick();
    if (method === "getMe") {
      calls.getMe += 1;
      if (calls.getMe === 1) throw new Error("ETIMEDOUT");
      return { id: 1, is_bot: true, username: "testbot", first_name: "Test" };
    }
    if (method === "getUpdates") {
      if (calls.sendMessage) calls.pollsAfterBlock += 1;
      return queue.shift() || [];
    }
    if (method === "deleteWebhook" && calls.sendMessage) calls.restartsAfterBlock += 1;
    if (method === "sendMessage") {
      calls.sendMessage += 1;
      const response = { error_code: 403, description: "Forbidden: bot was blocked by the user" };
      throw new TelegramError(response, { method, payload });
    }
    return true;
  });

  const bot = startBot();
  for (let i = 0; i < 500 && calls.pollsAfterBlock < 5; i++) {
    await nextTick();
    t.mock.timers.tick(100);
  }
  assert.equal(calls.getMe, 2, "birinchi ulanish xatosidan keyin qayta urinadi");
  assert.ok(calls.sendMessage > 0, "/start ga javob yuborishga urinildi");
  assert.equal(calls.pollsAfterBlock, 5, "403 dan keyin ham yangi xabarlarni so'rayveradi");
  // To'xtab qayta ishga tushsa, o'sha xabar yana kelib, bot shu bitta foydalanuvchida aylanib qolardi
  assert.equal(calls.restartsAfterBlock, 0, "403 botni to'xtatmaydi");
  bot.stop();
  await nextTick();
});
