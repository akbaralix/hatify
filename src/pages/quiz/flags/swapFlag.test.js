import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { flagList, flagQuizzes } from "../../../../server/library/flags.js";
import { swapFlag } from "./swapFlag.js";

const flags = JSON.parse(readFileSync(new URL("./flagList.json", import.meta.url), "utf8"));
const byName = (name) => flags.find((f) => f.name === name);
const question = (name) => flagQuizzes()[0].questions.find((q) => q.image === byName(name).image);

test("flagList.json serverdagi ro'yxat bilan bir xil (node scripts/buildFlagList.mjs)", () => {
  assert.deepEqual(flags, flagList());
});

test("istalgan bayroqqa almashtirilganda savol to'g'ri qoladi", () => {
  const all = flagQuizzes()[0].questions;
  all.forEach((q, i) => {
    for (const next of [flags[(i * 7 + 3) % flags.length], flags[(i + 1) % flags.length]]) {
      if (next.image === q.image) continue;
      const { question: out, synced } = swapFlag(q, next, flags);
      assert.ok(synced);
      assert.equal(out.image, next.image);
      assert.equal(out.options[out.correctIndex], next.name);
      assert.equal(new Set(out.options).size, 4);
      assert.equal(out.explanation, `${next.name} — ${next.region}.`);
      for (const option of out.options) {
        assert.equal(byName(option).region, next.region);
        assert.ok(!next.alike.includes(option), `${next.name}: ${option}`);
      }
    }
  });
});

test("ustoz o'zi yozgan javob, izoh va savol matni saqlanadi", () => {
  const japan = question("Yaponiya");
  const options = [...japan.options];
  options[japan.correctIndex] = "Kunchiqar mamlakat";
  const custom = swapFlag({ ...japan, options }, byName("Gana"), flags);
  assert.equal(custom.synced, false);
  assert.deepEqual(custom.question, { ...japan, options, image: byName("Gana").image });

  const noted = swapFlag({ ...japan, text: "Toping!", explanation: "Izohim" }, byName("Gana"), flags).question;
  assert.deepEqual([noted.text, noted.explanation], ["Toping!", "Izohim"]);

  const mixed = ["Yaponiya", "Mars", "Oy", "Gana"];
  const out = swapFlag({ ...japan, options: mixed, correctIndex: 0 }, byName("Gana"), flags).question;
  assert.deepEqual([out.options, out.correctIndex], [mixed, 3]);
});

test("bo'sh savol to'ldiriladi, To'g'ri/Noto'g'ri savolda faqat rasm almashadi", () => {
  const blank = { type: "quiz", text: "", options: ["", "", "", ""], correctIndex: 2, explanation: "" };
  const { question: out, synced } = swapFlag(blank, byName("Gana"), flags);
  assert.ok(synced && out.text);
  assert.equal(out.options[2], "Gana");
  assert.equal(new Set(out.options).size, 4);

  const tf = { type: "true_false", text: "Bu Yaponiya", options: ["To'g'ri", "Noto'g'ri"], correctIndex: 0, explanation: "" };
  assert.deepEqual(swapFlag(tf, byName("Gana"), flags), { question: { ...tf, image: byName("Gana").image }, synced: false });
});
