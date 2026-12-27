import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createMicroCache } from "./microCache.js";
import { getClientIp, getClientIpFromHeaders } from "./clientIp.js";
import { createConcurrencyGate } from "../middleware/concurrencyGate.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

function mockRes() {
  const res = new EventEmitter();
  res.statusCode = 200;
  res.headers = {};
  res.set = (k, v) => {
    res.headers[k] = v;
    return res;
  };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    res.emit("finish");
    return res;
  };
  return res;
}

test("microCache: parallel so'rovlar bitta yuklashni kutadi va natija keshlanadi", async () => {
  const cache = createMicroCache({ ttlMs: 1000 });
  let calls = 0;
  const loader = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 20));
    return { n: calls };
  };
  const results = await Promise.all(Array.from({ length: 50 }, () => cache.get("k", loader)));
  assert.equal(calls, 1);
  assert.ok(results.every((r) => r.n === 1));
  await cache.get("k", loader);
  assert.equal(calls, 1, "TTL ichida qayta yuklanmaydi");
  cache.clear();
  await cache.get("k", loader);
  assert.equal(calls, 2, "clear() dan keyin qayta yuklanadi");
});

test("microCache: xato keshlanmaydi, keyingi so'rov qayta urinadi", async () => {
  const cache = createMicroCache({ ttlMs: 1000 });
  let calls = 0;
  await assert.rejects(
    cache.get("x", async () => {
      calls += 1;
      throw new Error("db down");
    }),
  );
  const v = await cache.get("x", async () => {
    calls += 1;
    return 42;
  });
  assert.equal(v, 42);
  assert.equal(calls, 2);
});

test("clientIp: Cloudflare sarlavhasi ustun, noto'g'ri qiymat e'tiborsiz", () => {
  assert.equal(getClientIpFromHeaders({ "cf-connecting-ip": "203.0.113.7" }, "10.0.0.1"), "203.0.113.7");
  assert.equal(getClientIpFromHeaders({ "cf-connecting-ip": "not-an-ip" }, "10.0.0.1"), "10.0.0.1");
  assert.equal(getClientIp({ headers: {}, ip: "198.51.100.2" }), "198.51.100.2");
  assert.equal(getClientIp({ headers: {} }), "unknown");
});

test("concurrencyGate: chegara to'lsa 503, javob tugagach joy bo'shaydi", () => {
  const gate = createConcurrencyGate({ max: 2 });
  const passed = [];
  const responses = [mockRes(), mockRes(), mockRes()];
  for (const res of responses) gate({}, res, () => passed.push(res));
  assert.equal(passed.length, 2);
  assert.equal(responses[2].statusCode, 503);
  assert.equal(responses[2].body.busy, true);

  // finish va close ikkalasi kelsa ham joy faqat bir marta bo'shaydi
  responses[0].emit("finish");
  responses[0].emit("close");
  const later = [mockRes(), mockRes()];
  for (const res of later) gate({}, res, () => passed.push(res));
  assert.equal(passed.length, 3);
  assert.equal(later[1].statusCode, 503);
});

test("rateLimiter: IP bo'yicha alohida hisoblaydi va 429 qaytaradi", () => {
  const limiter = createRateLimiter({ windowMs: 60000, max: 2 });
  const reqA = { headers: { "cf-connecting-ip": "203.0.113.1" }, ip: "172.16.0.1" };
  const reqB = { headers: { "cf-connecting-ip": "203.0.113.2" }, ip: "172.16.0.1" };
  let nextCalls = 0;
  const next = () => (nextCalls += 1);
  limiter(reqA, mockRes(), next);
  limiter(reqA, mockRes(), next);
  const blocked = mockRes();
  limiter(reqA, blocked, next);
  assert.equal(blocked.statusCode, 429);
  // Bir xil proksi IP (172.16.0.1) ortidagi boshqa foydalanuvchi bloklanmaydi
  limiter(reqB, mockRes(), next);
  assert.equal(nextCalls, 3);
});

test("rateLimiter: skip qaytargan so'rovlar hisoblanmaydi", () => {
  const limiter = createRateLimiter({ windowMs: 60000, max: 1, skip: (req) => req.path === "/check" });
  const send = (path) => {
    const res = mockRes();
    let passed = false;
    limiter({ headers: {}, ip: "198.51.100.2", path }, res, () => (passed = true));
    return passed;
  };
  assert.ok(send("/check") && send("/check") && send("/boshqa"), "o'tkazib yuborilgan yo'l umumiy hisobga kirmaydi");
  assert.equal(send("/boshqa"), false);
  assert.equal(send("/check"), true);
});
