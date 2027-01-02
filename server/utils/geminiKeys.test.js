import test from "node:test";
import assert from "node:assert/strict";
import { createKeyPool } from "./geminiClient.js";
import { generateContentWithRetry, keyPauseMs, withGeminiKeys } from "./geminiHelpers.js";
import { env } from "../config/env.js";

const FAST = env.geminiFastModel;
const BACKUP = env.geminiFallbackModel;
const quota = (delay = "82580s") =>
  Object.assign(new Error(`{"status":"RESOURCE_EXHAUSTED","retryDelay":"${delay}"}`), { status: 429 });
const invalidKey = () => Object.assign(new Error("API key not valid"), { status: 400 });
const aborted = () => Object.assign(new Error("This operation was aborted"), { name: "AbortError" });

/** plans: har bir kalit uchun { model: () => javob | xato } */
function setup(plans) {
  const clock = { now: 0 };
  const calls = [];
  const clients = plans.map((plan, i) => ({
    models: {
      generateContent: async ({ model, config }) => {
        calls.push(`${i + 1}:${model}`);
        const out = plan[model]?.(config) ?? "ok";
        if (out instanceof Error) throw out;
        return { text: `${i + 1}:${out}` };
      },
    },
  }));
  const pool = createKeyPool(clients, { now: () => clock.now });
  const ask = (opts = {}, params = {}) =>
    generateContentWithRetry(clients[0], { model: FAST, contents: "x", ...params }, 1, { baseDelayMs: 1, pool, ...opts });
  return { clock, calls, clients, pool, ask };
}

test("limiti tugagan kalitdan keyingisiga o'tadi, muddat tugagach birinchisiga qaytadi", async () => {
  let spent = true;
  const { clock, calls, ask } = setup([{ [FAST]: () => (spent ? quota() : "ok") }, {}]);
  assert.equal((await ask()).text, "2:ok");
  assert.equal((await ask()).text, "2:ok");
  assert.deepEqual(calls, [`1:${FAST}`, `2:${FAST}`, `2:${FAST}`], "tugagan kalit qayta so'ralmaydi");
  spent = false;
  clock.now += 60 * 60 * 1000;
  assert.equal((await ask()).text, "1:ok");
});

test("yaroqsiz kalit ham o'tkazib yuboriladi", async () => {
  const { ask } = setup([{ [FAST]: invalidKey }, {}]);
  assert.equal((await ask()).text, "2:ok");
});

test("barcha kalitlarda limit tugasa zaxira model birinchi kalitdan boshlanadi", async () => {
  const { calls, ask } = setup([{ [FAST]: () => quota() }, { [FAST]: () => quota() }]);
  assert.equal((await ask()).text, "1:ok");
  assert.deepEqual(calls, [`1:${FAST}`, `2:${FAST}`, `1:${BACKUP}`]);
});

test("hamma kalit va model tugasa 429 xatosi chiqadi (yaroqsiz kalit uni yashirmaydi)", async () => {
  const all = { [FAST]: () => quota(), [BACKUP]: () => quota() };
  const { ask } = setup([all, { [FAST]: invalidKey, [BACKUP]: invalidKey }]);
  await assert.rejects(ask, (err) => err.status === 429);
});

test("model javob bermasa: fallbackTimeoutMs bilan zaxiraga o'tadi, usiz xato qaytadi", async () => {
  let timeout;
  const plan = { [FAST]: aborted, [BACKUP]: (config) => ((timeout = config.httpOptions.timeout), "ok") };
  const { calls, ask } = setup([plan, {}]);
  assert.equal((await ask({ fallbackTimeoutMs: 45000 })).text, "1:ok");
  assert.equal(timeout, 45000);
  assert.deepEqual(calls, [`1:${FAST}`, `1:${BACKUP}`], "osilib qolgan model boshqa kalitda qayta kutilmaydi");
  await assert.rejects(() => ask(), /aborted/);
});

test("yuklangan faylli so'rov faqat o'z kalitida qoladi", async () => {
  const { calls, ask } = setup([{ [FAST]: () => quota() }, {}]);
  const contents = [{ role: "user", parts: [{ fileData: { fileUri: "u" } }] }];
  assert.equal((await ask({}, { contents })).text, "1:ok");
  assert.deepEqual(calls, [`1:${FAST}`, `1:${BACKUP}`]);
});

test("withGeminiKeys: limitda keyingi kalit, boshqa xatoda to'xtaydi", async () => {
  const { clients, pool } = setup([{}, {}]);
  const value = await withGeminiKeys("live", async (c) => {
    if (c === clients[0]) throw quota();
    return "token";
  }, pool);
  assert.equal(value, "token");
  let n = 0;
  await assert.rejects(() => withGeminiKeys("live", async () => { n += 1; throw new Error("boshqa"); }, pool), /boshqa/);
  assert.equal(n, 1);
});

test("keyPauseMs: Google aytgan muddat, ko'pi bilan 1 soat", () => {
  assert.equal(keyPauseMs(quota("12.5s")), 12500);
  assert.equal(keyPauseMs(quota("82580s")), 3600000);
  assert.equal(keyPauseMs({ status: 429, message: "x" }), 60000);
});
