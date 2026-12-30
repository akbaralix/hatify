import test from "node:test";
import assert from "node:assert/strict";
import QuizGame from "../db/Quiz/QuizGame.js";
import UsageCounter from "../db/Usage/UsageCounter.js";
import { PLAN_LIMITS, formatSum } from "../config/plans.js";
import { DAY_MS } from "../config/constants.js";
import { assertQuotaLeft, createQuizWithinLimit, currentPeriod, extendedProUntil, getUsage, takeQuota } from "./planService.js";

/** Bazaning kerakli qismi: _id noyob, filtrga tushmagan upsert 11000 xatosini beradi. */
function fakeStore(t) {
  const rows = new Map();
  t.mock.method(UsageCounter, "updateOne", async (filter, update, options = {}) => {
    const row = rows.get(filter._id);
    const { $lt = Infinity, $gt = -Infinity } = filter.count;
    if (row && row.count < $lt && row.count > $gt) row.count += update.$inc.count;
    else if (row && options.upsert) throw Object.assign(new Error("E11000"), { code: 11000 });
    else if (options.upsert) rows.set(filter._id, { _id: filter._id, count: 1, ...update.$setOnInsert });
  });
  t.mock.method(UsageCounter, "findById", (id) => ({ lean: async () => rows.get(id) || null }));
  t.mock.method(UsageCounter, "find", ({ _id }) => ({
    lean: async () => _id.$in.map((id) => rows.get(id)).filter(Boolean),
  }));
  t.mock.method(QuizGame, "countDocuments", async () => 0);
  return rows;
}

/** Viktorinalar kolleksiyasi: yozuv bazadagidek biroz kechikib ko'rinadi. */
function fakeQuizzes(t, count) {
  let size = count;
  t.mock.method(QuizGame, "countDocuments", async () => size);
  t.mock.method(QuizGame, "create", async (data) => {
    await new Promise((resolve) => setImmediate(resolve));
    size += 1;
    return data;
  });
  return { size: () => size, removeFirst: () => (size -= 1) };
}

const free = { _id: "a".repeat(24), isPro: false };
const pro = { _id: "b".repeat(24), isPro: true, proUntil: new Date(Date.now() + DAY_MS) };

test("bepul limit tugagach PRO_REQUIRED, parallel so'rovlar limitdan oshmaydi", async (t) => {
  fakeStore(t);
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => takeQuota(free, "aiQuiz")));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, PLAN_LIMITS.free.aiQuiz);
  const { reason } = results.find((r) => r.status === "rejected");
  assert.equal(reason.code, "PRO_REQUIRED");
  assert.equal(reason.status, 403);
  await assert.rejects(assertQuotaLeft(free, "aiQuiz"), { code: "PRO_REQUIRED" });
  await assertQuotaLeft(free, "tutor"); // limitlar bir-biridan mustaqil
});

test("ish bajarilmasa joy bir marta qaytariladi", async (t) => {
  fakeStore(t);
  const release = await takeQuota(free, "tutor");
  await takeQuota(free, "tutor");
  await release();
  await release();
  assert.equal((await getUsage(free)).tutor.used, 1);
});

test("Pro limiti kattaroq; u ham tugasa Pro taklif qilinmaydi; muddati o'tgan Pro — bepul", async (t) => {
  fakeStore(t);
  for (let i = 0; i < PLAN_LIMITS.pro.tutor; i += 1) await takeQuota(pro, "tutor");
  await assert.rejects(takeQuota(pro, "tutor"), { code: "LIMIT_REACHED" });
  const expired = { ...pro, proUntil: new Date(Date.now() - 1000) };
  await assert.rejects(takeQuota(expired, "tutor"), { code: "PRO_REQUIRED" });
  assert.equal((await getUsage(expired)).tutor.used, PLAN_LIMITS.free.tutor);
});

test("taqdimotlar: bepul — hisob uchun jami va muddatsiz, Pro — oyiga, hisoblari alohida", async (t) => {
  const rows = fakeStore(t);
  for (let i = 0; i < 10; i += 1) await takeQuota(free, "slides");
  await assert.rejects(takeQuota(free, "slides"), { code: "PRO_REQUIRED" });
  const row = rows.get(`${free._id}:slides:total`);
  assert.equal(row.count, 10);
  assert.equal(row.expiresAt, undefined, "jami hisob o'chib ketmaydi");
  const upgraded = { ...free, isPro: true, proUntil: null };
  assert.deepEqual((await getUsage(upgraded)).slides, { used: 0, limit: 50, period: "month" });
  for (let i = 0; i < 50; i += 1) await takeQuota(upgraded, "slides");
  await assert.rejects(takeQuota(upgraded, "slides"), { code: "LIMIT_REACHED" });
  await assert.rejects(takeQuota(free, "slides"), { code: "PRO_REQUIRED" }); // Pro tugasa ham jami saqlanadi
});

test("viktorinalar: bepul 10, Pro 50; o'chirilsa joy bo'shaydi", async (t) => {
  const quizzes = fakeQuizzes(t, 9);
  await createQuizWithinLimit(free, { title: "10-viktorina" });
  await assert.rejects(createQuizWithinLimit(free, {}), { code: "PRO_REQUIRED", status: 403 });
  quizzes.removeFirst();
  await createQuizWithinLimit(free, {});
  assert.equal(quizzes.size(), 10);
  for (let i = 10; i < 50; i += 1) await createQuizWithinLimit(pro, {});
  await assert.rejects(createQuizWithinLimit(pro, {}), { code: "LIMIT_REACHED" });
  assert.equal(quizzes.size(), 50);
});

test("viktorinalar: parallel so'rovlar limitdan oshmaydi, bo'sh joy ham yo'qolmaydi", async (t) => {
  const quizzes = fakeQuizzes(t, 8);
  const results = await Promise.allSettled(Array.from({ length: 6 }, () => createQuizWithinLimit(free, {})));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 2);
  assert.equal(quizzes.size(), 10);
});

test("davr Toshkent yarim tunida almashadi", () => {
  const at = (iso) => Date.parse(iso);
  assert.equal(currentPeriod("day", at("2026-12-28T18:59:59Z")).key, "2026-12-28");
  assert.equal(currentPeriod("day", at("2026-12-28T19:00:00Z")).key, "2026-12-29");
  const december = currentPeriod("month", at("2026-12-31T18:59:59Z"));
  assert.equal(december.key, "2026-12");
  assert.equal(december.endsAt.toISOString(), "2026-12-31T19:00:00.000Z");
  assert.equal(currentPeriod("month", at("2026-12-31T19:00:00Z")).key, "2027-01");
});

test("uzaytirishda qolgan kunlar saqlanadi", () => {
  const now = Date.now();
  const active = { isPro: true, proUntil: new Date(now + 10 * DAY_MS) };
  assert.equal(extendedProUntil(active, 30, now).getTime(), now + 40 * DAY_MS);
  const expired = { isPro: true, proUntil: new Date(now - DAY_MS) };
  assert.equal(extendedProUntil(expired, 30, now).getTime(), now + 30 * DAY_MS);
  assert.equal(formatSum(15000), "15 000");
});
