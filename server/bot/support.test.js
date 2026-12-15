import test from "node:test";
import assert from "node:assert/strict";

process.env.TELEGRAM_ADMIN_IDS ||= "999";
const { Telegraf, Telegram } = await import("telegraf");
const { env } = await import("../config/env.js");
const { registerSupport } = await import("./support.js");

test("yordam: foydalanuvchi → admin → foydalanuvchi", async () => {
  const ADMIN = env.telegram.adminIds[0];
  assert.ok(ADMIN, "admin id kerak");
  const bot = new Telegraf("1:fake");
  bot.botInfo = { id: 1, is_bot: true, username: "Hatifybot", first_name: "Hatify" };
  const calls = [];
  let mid = 100;
  Telegram.prototype.callApi = async (method, payload) => {
    calls.push({ method, payload });
    return { message_id: ++mid, chat: { id: payload.chat_id }, from: { id: 1, is_bot: true } };
  };
  registerSupport(bot);
  bot.use(() => calls.push({ method: "NEXT" }));

  const user = { id: 555, is_bot: false, first_name: "Ali" };
  const chat = (id) => ({ id, type: "private" });
  let uid = 1;
  const msg = (from, text, extra = {}) =>
    bot.handleUpdate({ update_id: uid++, message: { message_id: uid + 500, date: 0, chat: chat(from.id), from, text, ...extra } });

  // Rejimsiz oddiy xabar adminga ketmaydi
  await msg(user, "salom");
  assert.equal(calls.at(-1).method, "NEXT");

  // Tugma → rejim
  await bot.handleUpdate({ update_id: uid++, callback_query: { id: "q", from: user, chat_instance: "x", data: "support:open", message: { message_id: 1, date: 0, chat: chat(555) } } });
  calls.length = 0;
  await msg(user, "Yordam kerak");
  const sent = calls.filter((c) => c.method === "sendMessage" && String(c.payload.chat_id) === String(ADMIN));
  assert.ok(sent[0].payload.text.includes("#uid555"));
  const copy = calls.find((c) => c.method === "copyMessage");
  assert.equal(String(copy.payload.chat_id), String(ADMIN));
  const copiedId = mid - 1; // copy javobidan keyin foydalanuvchiga tasdiq yuborilgan
  assert.ok(calls.some((c) => c.method === "sendMessage" && c.payload.chat_id === 555 && c.payload.text.includes("yuborildi")));

  // Admin reply → foydalanuvchiga
  calls.length = 0;
  const admin = { id: Number(ADMIN), is_bot: false, first_name: "Admin" };
  await msg(admin, "Mana javob", { reply_to_message: { message_id: copiedId, date: 0, chat: chat(admin.id), from: { id: 1, is_bot: true } } });
  assert.ok(calls.some((c) => c.method === "copyMessage" && String(c.payload.chat_id) === "555"), JSON.stringify(calls));

  // Server qayta ishga tushgan holat: xotira yo'q, sarlavhadagi #uid orqali topiladi
  calls.length = 0;
  await msg(admin, "Yana javob", { reply_to_message: { message_id: 1, date: 0, chat: chat(admin.id), from: { id: 1, is_bot: true }, text: "📩 Yordam so'rovi 🆔 777 #uid777" } });
  assert.ok(calls.some((c) => c.method === "copyMessage" && String(c.payload.chat_id) === "777"));

  // Admin oddiy reply (yordamga aloqasiz) admin paneliga o'tadi
  calls.length = 0;
  await msg(admin, "boshqa", { reply_to_message: { message_id: 2, date: 0, chat: chat(admin.id), from: admin, text: "x" } });
  assert.equal(calls.at(-1).method, "NEXT");

  // Yakunlash → rejim o'chadi
  await bot.handleUpdate({ update_id: uid++, callback_query: { id: "q2", from: user, chat_instance: "x", data: "support:close", message: { message_id: 1, date: 0, chat: chat(555) } } });
  calls.length = 0;
  await msg(user, "endi oddiy");
  assert.equal(calls.at(-1).method, "NEXT");
});
