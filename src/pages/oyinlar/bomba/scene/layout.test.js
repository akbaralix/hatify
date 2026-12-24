import assert from "node:assert/strict";
import { test } from "node:test";
import { arenaLayout } from "./layout.js";

test("arenaLayout: har bir o'yinchiga alohida joy, hammasi maydon ichida", () => {
  for (const stretch of [1, 1.45]) {
    for (let n = 0; n <= 60; n++) {
      const { slots, radius } = arenaLayout(n, stretch);
      assert.equal(slots.length, n);
      slots.forEach((a, i) => {
        assert.ok(Number.isFinite(a.x) && Number.isFinite(a.z));
        assert.ok(Math.hypot(a.x / stretch, a.z) <= radius + 0.01, `n=${n}`);
        for (const b of slots.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1.3, `n=${n}: o'rinlar ustma-ust`);
      });
    }
  }
});

test("arenaLayout: birinchi o'rin kameraga eng yaqin", () => {
  const { slots } = arenaLayout(12, 1.45);
  assert.ok(slots.every((s) => s.z <= slots[0].z + 1e-9));
});
