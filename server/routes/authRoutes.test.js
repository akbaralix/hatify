import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import express from "express";
import mongoose from "mongoose";

process.env.TELEGRAM_BOT_USERNAME ||= "testbot";
const { default: OTP } = await import("../db/OTP/otp.js");
const { default: authRoutes } = await import("./authRoutes.js");

const PUPILS = 35;
const times = (n, fn) => Promise.all(Array.from({ length: n }, fn));

test("bitta maktab tarmog'idagi butun sinf bir vaqtda kira oladi", async (t) => {
  Object.defineProperty(mongoose.connection, "readyState", { get: () => 1 });
  t.mock.method(OTP.prototype, "save", async () => {});
  t.mock.method(OTP, "findOne", async () => null);

  const server = express().use(express.json()).use("/", authRoutes).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const agent = new http.Agent({ keepAlive: true });
  t.after(() => agent.destroy());
  /** So'rov yuboradi va javob status kodini qaytaradi. */
  const post = (path, body = {}) =>
    new Promise((resolve, reject) => {
      const options = { port: server.address().port, path, agent, method: "POST", headers: { "Content-Type": "application/json" } };
      const req = http.request(options, (res) => res.resume().on("end", () => resolve(res.statusCode)));
      req.on("error", reject);
      req.end(JSON.stringify(body));
    });

  const starts = await times(PUPILS, () => post("/telegram/init"));
  assert.ok(starts.every((status) => status === 201), "hamma kirishni boshlay oladi");

  // Har bir brauzer daqiqasiga 30 martagacha tekshiradi (src/pages/login/pollDelay.js)
  for (let i = 0; i < 30; i++) {
    const checks = await times(PUPILS, () => post("/telegram/check", { token: "t", secret: "s" }));
    assert.ok(checks.every((status) => status === 200), "tasdiqni kutayotganlar to'xtatilmaydi");
  }

  const registrations = await times(PUPILS, () => post("/telegram/register"));
  assert.ok(!registrations.includes(429), "hamma ro'yxatdan o'ta oladi");

  let flood;
  for (let i = 0; i < 10; i++) flood = await times(PUPILS, () => post("/telegram/init"));
  assert.ok(flood.every((status) => status === 429), "bazani to'ldirishga urinish baribir to'xtatiladi");
});
