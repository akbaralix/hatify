import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import mongoose from "mongoose";

process.env.TELEGRAM_BOT_USERNAME ||= "testbot";
const { default: OTP } = await import("../db/OTP/otp.js");
const { default: User } = await import("../db/User/User.js");
const { default: authRoutes } = await import("./authRoutes.js");

test("ro'yxatdan o'tish: sinf tekshiruvi, muddat va xatodan keyin xavfsiz takrorlash", async (t) => {
  Object.defineProperty(mongoose.connection, "readyState", { get: () => 1 });
  t.mock.method(console, "error", () => {});
  let session = { _id: "s", telegramId: "77", telegramUsername: "" };
  let stored = null;
  let failSaves = 0;
  let created = 0;
  const query = (value) => Object.assign(Promise.resolve(value), { select: () => ({ lean: async () => null }) });
  t.mock.method(OTP, "findOne", async () => session);
  t.mock.method(OTP, "updateOne", async () => ({}));
  t.mock.method(User, "findOne", (filter) => query(filter.telegramId ? stored : null));
  t.mock.method(User, "countDocuments", async () => 0);
  t.mock.method(User, "estimatedDocumentCount", async () => { throw new Error("reyting bu testda kerak emas"); });
  t.mock.method(User.prototype, "save", async function save() {
    if (failSaves-- > 0) throw new Error("baza uzildi");
    if (stored !== this) created += 1;
    stored = this;
    return this;
  });

  const server = express().use(express.json()).use("/", authRoutes).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const register = async (body) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/telegram/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "t", secret: "s", firstName: "Ali", ...body }),
    });
    return { status: res.status, body: await res.json() };
  };

  assert.equal((await register({ studyPlace: "maktab", course: "12-sinf" })).status, 400);
  assert.equal((await register({ studyPlace: "maktab", course: "1-kurs" })).status, 400);

  failSaves = 1;
  assert.equal((await register({ studyPlace: "maktab", course: "5-sinf" })).status, 500);
  const first = await register({ studyPlace: "maktab", course: "5-sinf", telegramId: "999" });
  assert.equal(first.status, 201);
  assert.equal(first.body.user.telegramId, "77", "ID mijozdan emas, sessiyadan olinadi");
  assert.equal(first.body.user.course, "5-sinf");
  const again = await register({ studyPlace: "maktab", course: "5-sinf" });
  assert.equal(again.status, 200, "javob yetib kelmagan bo'lsa, qayta yuborish tizimga kiritadi");
  assert.ok(again.body.token);
  assert.equal(created, 1, "ikkinchi hisob ochilmaydi");

  stored = null;
  assert.equal((await register({ studyPlace: "ustoz" })).body.user.course, "", "ustozning joyi majburiy emas");
  stored = null;
  assert.equal((await register({ studyPlace: "ustoz", course: "Institut" })).body.user.course, "Institut");
  stored = null;
  assert.equal((await register({ studyPlace: "ustoz", course: "5-sinf" })).body.user.course, "", "begona qiymat saqlanmaydi");

  session = null;
  const expired = await register({ studyPlace: "ustoz" });
  assert.equal(expired.status, 410);
  assert.equal(expired.body.code, "REGISTRATION_EXPIRED");
});
