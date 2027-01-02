import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createDefaultQuestion,
  normalizeLoadedQuestion,
  switchQuestionType,
  toQuestionPayload,
} from "./quizBuilderUtils.js";

const quiz = { ...createDefaultQuestion("quiz"), text: "Poytaxt?", options: ["A", "B", "C", "D"], correctIndex: 2 };

test("To'g'ri/Noto'g'riga o'tib qaytganda 4 ta variant va to'g'ri javob saqlanadi", () => {
  const tf = switchQuestionType(quiz, "true_false");
  assert.deepEqual(tf.options, ["To'g'ri", "Noto'g'ri"]);
  assert.equal(tf.correctIndex, 0);
  assert.deepEqual(switchQuestionType({ ...tf, text: "Yangi matn" }, "quiz"), { ...quiz, text: "Yangi matn" });
});

test("ikkala turdagi javoblar bir necha marta almashtirilganda ham yo'qolmaydi", () => {
  const tf = { ...switchQuestionType(quiz, "true_false"), options: ["Ha", "Yo'q"], correctIndex: 1 };
  const back = switchQuestionType(switchQuestionType(tf, "quiz"), "true_false");
  assert.deepEqual(back, tf);
  assert.deepEqual(switchQuestionType(back, "quiz").options, quiz.options);
});

test("tegilmagan savol almashtirib qaytarilganda o'zgarmaydi", () => {
  for (const [from, to] of [["quiz", "true_false"], ["true_false", "quiz"]]) {
    const q = createDefaultQuestion(from);
    assert.equal(JSON.stringify(switchQuestionType(switchQuestionType(q, to), from)), JSON.stringify(q));
  }
});

test("zaxira javoblar qoralamadan keyin ham tiklanadi, serverga esa yuborilmaydi", () => {
  const tf = switchQuestionType(quiz, "true_false");
  const restored = normalizeLoadedQuestion(JSON.parse(JSON.stringify(tf)));
  assert.deepEqual(switchQuestionType(restored, "quiz").options, quiz.options);
  assert.equal("otherAnswers" in toQuestionPayload(tf), false);
});
