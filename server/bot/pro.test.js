import test from "node:test";
import assert from "node:assert/strict";

process.env.TELEGRAM_ADMIN_IDS = "999,998";
process.env.TELEGRAM_BOT_TOKEN = "1:fake";
const { Telegraf, Telegram } = await import("telegraf");
const { default: User } = await import("../db/User/User.js");
const { registerSupport } = await import("./support.js");
const { registerPro, isProStartParam, sendProOffer } = await import("./pro.js");
const { handleRegisterAdmin } = await import("./admin.js");
const { DAY_MS } = await import("../config/constants.js");

const ID = "0123456789abcdef01234567";

test("havola: faqat pro va pro_<hisob id>", () => {
  assert.ok(isProStartParam("pro"));
  assert.ok(isProStartParam(`pro_${ID}`));
  for (const other of [null, "", "yordam", "pro_123", `profil_${ID}`]) assert.equal(isProStartParam(other), false);
});

test("so'rov → chek → admin tasdig'i → Pro 30 kunga, ikkinchi bosish qo'shmaydi", async (t) => {
  const account = { _id: ID, firstName: "Ali", lastName: "", username: "ali", isPro: false, proUntil: null };
  t.mock.method(User, "findById", () => ({ lean: async () => ({ ...account }) }));
  t.mock.method(User, "findByIdAndUpdate", (id, { $set }) => ({
    lean: async () => ({ ...Object.assign(account, $set) }),
  }));
  const calls = [];
  let mid = 100;
  t.mock.method(Telegram.prototype, "callApi", async (method, payload) => {
    calls.push({ method, payload });
    return { message_id: ++mid, chat: { id: payload.chat_id } };
  });
  const sentTo = (id) => calls.filter((c) => c.method === "sendMessage" && String(c.payload.chat_id) === String(id));

  const bot = new Telegraf("1:fake");
  bot.botInfo = { id: 1, is_bot: true, username: "Hatifybot", first_name: "Hatify" };
  registerSupport(bot);
  registerPro(bot);
  handleRegisterAdmin(bot);
  bot.command("start", (ctx) => sendProOffer(ctx, `pro_${ID}`));

  let uid = 1;
  const person = (id) => ({ id, is_bot: false, first_name: "Ism" });
  const chat = (id) => ({ id, type: "private" });
  const message = (id, extra) =>
    bot.handleUpdate({ update_id: uid++, message: { message_id: 500 + uid, date: 0, chat: chat(id), from: person(id), ...extra } });
  const press = (id, data) =>
    bot.handleUpdate({
      update_id: uid++,
      callback_query: { id: "q", from: person(id), chat_instance: "x", data, message: { message_id: 1, date: 0, chat: chat(id) } },
    });

  await message(555, { text: "/start x", entities: [{ type: "bot_command", offset: 0, length: 6 }] });
  const offer = sentTo(555).at(-1).payload;
  assert.match(offer.text, /<s>25 000<\/s> <b>15 000 so'm<\/b>/);
  const buy = offer.reply_markup.inline_keyboard[0][0].callback_data;

  await press(555, buy);
  await press(555, buy); // qayta bosish adminlarni bezovta qilmaydi
  assert.equal(sentTo(999).length, 1);
  assert.equal(sentTo(998).length, 1);
  assert.match(sentTo(999)[0].payload.text, /#uid555/);
  const grant = sentTo(999)[0].payload.reply_markup.inline_keyboard[0][0].callback_data;
  assert.ok(Buffer.byteLength(`admin:pro_grant:${ID}:${"9".repeat(16)}`) <= 64, "Telegram chegarasi");

  await message(555, { photo: [{ file_id: "chek" }] });
  assert.ok(calls.some((c) => c.method === "copyMessage" && String(c.payload.chat_id) === "999"), "chek adminga yetadi");

  await press(555, grant);
  assert.equal(account.isPro, false, "xaridor o'ziga Pro yoqa olmaydi");

  await press(999, grant);
  assert.equal(account.isPro, true);
  const until = account.proUntil.getTime();
  assert.ok(Math.abs(until - Date.now() - 30 * DAY_MS) < 5000);
  assert.match(sentTo(555).at(-1).payload.text, /Pro yoqildi/);

  await press(998, grant);
  assert.equal(account.proUntil.getTime(), until, "ikkinchi admin muddatni ikkilantirmaydi");
});
