import test from "node:test";
import assert from "node:assert/strict";
import {
  BARABAN_NAME_PRESETS,
  WHEEL_COLORS,
  cleanBarabanQuestion,
  getSliceColor,
  parseBulkNames,
} from "./barabanUtils.js";

test("parseBulkNames splits lines/commas, strips numbering, and deduplicates", () => {
  const input = "1. Aziza\n2) Jasur, Madina; aziza\n- Sardor\n\n";
  const result = parseBulkNames(input, ["Madina"]);

  assert.deepEqual(result.added, ["Aziza", "Jasur", "Sardor"]);
  assert.equal(result.skippedCount, 2);
});

test("BARABAN_NAME_PRESETS provide ready-to-use participant lists", () => {
  assert.ok(BARABAN_NAME_PRESETS.length >= 2);
  assert.equal(
    BARABAN_NAME_PRESETS.some((preset) => preset.id === "students"),
    false,
  );
  for (const preset of BARABAN_NAME_PRESETS) {
    assert.ok(preset.label);
    assert.ok(Array.isArray(preset.names) && preset.names.length >= 2);
  }
  assert.ok(WHEEL_COLORS.length >= 8);
});

test("cleanBarabanQuestion preserves correctAnswer index after dropping blank options", () => {
  const cleaned = cleanBarabanQuestion({
    question: "  2 + 2 = ?  ",
    options: ["3", "", "4", "  "],
    correctAnswer: 2,
  });

  assert.equal(cleaned.question, "2 + 2 = ?");
  assert.deepEqual(cleaned.options, ["3", "4"]);
  assert.equal(cleaned.correctAnswer, 1);
});

test("getSliceColor yonma-yon sektorlarga har xil rang beradi", () => {
  for (let count = 2; count <= 45; count += 1) {
    for (let i = 0; i < count; i += 1) {
      assert.notEqual(getSliceColor(i, count), getSliceColor((i + 1) % count, count), `${count} ta, ${i}-sektor`);
    }
  }
});
