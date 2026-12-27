import test from "node:test";
import assert from "node:assert/strict";
import { getPollDelay } from "./pollDelay.js";

const visible = (waitedMs, status = 0) => getPollDelay({ waitedMs, hidden: false, status });

test("kutish cho'zilgan sari tekshiruv siyraklashadi", () => {
  assert.equal(visible(0), 2000);
  assert.equal(visible(29_999), 2000);
  assert.equal(visible(30_000), 3000);
  assert.equal(visible(120_000), 5000);
});

test("yashirin oyna va 429 javobidan keyin 10 soniya kutiladi", () => {
  assert.equal(getPollDelay({ waitedMs: 0, hidden: true, status: 0 }), 10_000);
  assert.equal(visible(0, 429), 10_000);
});

test("boshqa server xatosi tekshiruvni sekinlashtirmaydi", () => {
  assert.equal(visible(0, 503), 2000);
});
