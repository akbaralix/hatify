import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { verifyTelegramInitData } from "./telegramInitData.js";

const BOT_TOKEN = "123456:TEST-token";

/** Telegram qanday imzolasa, xuddi shunday imzolangan initData yasaydi. */
function signInitData(fields, botToken = BOT_TOKEN) {
  const params = new URLSearchParams(fields);
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  params.set("hash", crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex"));
  return params.toString();
}

const nowSec = Math.floor(Date.now() / 1000);
const user = { id: 777, first_name: "Ali", username: "ali" };

test("to'g'ri imzolangan initData qabul qilinadi", () => {
  const initData = signInitData({ auth_date: String(nowSec), user: JSON.stringify(user), query_id: "q1" });
  const result = verifyTelegramInitData(initData, BOT_TOKEN);
  assert.equal(result?.user.id, 777);
});

test("boshqa bot tokeni bilan imzolangan initData rad etiladi", () => {
  const initData = signInitData({ auth_date: String(nowSec), user: JSON.stringify(user) }, "999:OTHER");
  assert.equal(verifyTelegramInitData(initData, BOT_TOKEN), null);
});

test("o'zgartirilgan foydalanuvchi ma'lumoti rad etiladi", () => {
  const initData = signInitData({ auth_date: String(nowSec), user: JSON.stringify(user) });
  const tampered = initData.replace("777", "778");
  assert.equal(verifyTelegramInitData(tampered, BOT_TOKEN), null);
});

test("muddati o'tgan initData rad etiladi", () => {
  const old = nowSec - 2 * 24 * 60 * 60;
  const initData = signInitData({ auth_date: String(old), user: JSON.stringify(user) });
  assert.equal(verifyTelegramInitData(initData, BOT_TOKEN), null);
});

test("hash'siz yoki bo'sh qiymat rad etiladi", () => {
  assert.equal(verifyTelegramInitData("auth_date=1&user=%7B%7D", BOT_TOKEN), null);
  assert.equal(verifyTelegramInitData("", BOT_TOKEN), null);
  assert.equal(verifyTelegramInitData(null, BOT_TOKEN), null);
});
