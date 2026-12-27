import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import User from "../db/User/User.js";
import { flushPendingXp, grantGameXp } from "./xpLedger.js";

let readyState = 1;
Object.defineProperty(mongoose.connection, "readyState", { get: () => readyState });
const nextTick = () => new Promise((resolve) => setImmediate(resolve));

test("baza uzilganda XP navbatda qoladi va aloqa tiklangach bir marta yoziladi", async (t) => {
  const writes = [];
  let fail = true;
  t.mock.method(console, "error", () => {});
  t.mock.method(User.collection, "updateOne", async (filter, update) => {
    writes.push({ filter, update });
    if (fail) throw new Error("baza uzildi");
  });
  const userId = String(new mongoose.Types.ObjectId());

  readyState = 0;
  grantGameXp({ userId, sessionId: "o'yin-1", xp: 50 });
  await nextTick();
  assert.equal(writes.length, 1);
  await flushPendingXp();
  assert.equal(writes.length, 1, "baza yo'q paytda behuda urinilmaydi");

  readyState = 1;
  await flushPendingXp();
  assert.equal(writes.length, 2, "xato bo'lsa navbatda qoladi");
  fail = false;
  await flushPendingXp();
  await flushPendingXp();
  assert.equal(writes.length, 3, "yozilgach navbatdan chiqadi");

  const { filter, update } = writes[2];
  assert.equal(String(filter._id), userId);
  assert.deepEqual(filter.recentQuizSessions, { $ne: "o'yin-1" }, "shu o'yin uchun ikkinchi marta berilmaydi");
  assert.deepEqual(update.$inc, { xp: 50, solvedQuizzes: 1 });
});

test("noto'g'ri foydalanuvchi identifikatori bazaga yuborilmaydi", async (t) => {
  const updateOne = t.mock.method(User.collection, "updateOne", async () => {});
  grantGameXp({ userId: "mehmon", sessionId: "o'yin-2", xp: 10 });
  await nextTick();
  assert.equal(updateOne.mock.callCount(), 0);
});
