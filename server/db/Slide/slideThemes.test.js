import { test } from "node:test";
import assert from "node:assert/strict";
import { SLIDE_TEMPLATES, VALID_SLIDE_THEMES } from "./SlideDeck.js";
import { TEMPLATES, getTemplate } from "../../../src/pages/slayd/slideTemplates.js";

test("server va sayt bir xil andozalarni biladi", () => {
  assert.deepEqual([...SLIDE_TEMPLATES].sort(), TEMPLATES.map((t) => t.id).sort());
});

test("eski uslubdagi har bir taqdimot mavjud andozada ochiladi", () => {
  for (const id of [...VALID_SLIDE_THEMES, "noma'lum", undefined]) {
    assert.ok(TEMPLATES.includes(getTemplate(id)), String(id));
  }
});
