import assert from "node:assert/strict";
import test from "node:test";
import QuizGame from "../db/Quiz/QuizGame.js";
import { buildLibrary } from "./index.js";
import { rankLibrary } from "./seed.js";

const library = buildLibrary();

test("kamida 1000 ta viktorina, kalit va nomlar takrorlanmaydi", () => {
  assert.ok(library.length >= 1000, `hozir ${library.length} ta`);
  assert.equal(new Set(library.map((q) => q.library.key)).size, library.length);
  const names = library.map((q) => [q.library.level, q.library.subject, q.library.grade, q.title].join("|"));
  assert.equal(new Set(names).size, names.length);
});

test("har bir viktorina baza sxemasidan o'tadi", () => {
  for (const quiz of library) {
    const error = new QuizGame({ ...quiz, isPublic: true }).validateSync();
    assert.equal(error, undefined, `${quiz.title}: ${error?.message}`);
    assert.equal(quiz.questionCount, quiz.questions.length);
  }
});

test("har savolda 4 xil variant va bitta to'g'ri javob bor, savollar takrorlanmaydi", () => {
  for (const quiz of library) {
    assert.equal(new Set(quiz.questions.map((q) => q.text)).size, quiz.questions.length, quiz.title);
    for (const q of quiz.questions) {
      const where = `${quiz.title}: ${q.text}`;
      assert.equal(new Set(q.options.map((o) => o.toLowerCase())).size, 4, where);
      assert.ok(q.correctIndex >= 0 && q.correctIndex < 4, where);
      assert.ok(q.text.length <= 200 && q.options.every((o) => o && o.length <= 100), where);
      assert.doesNotMatch([q.text, ...q.options].join(" "), /undefined|NaN|Infinity|\[object/, where);
    }
  }
});

test("to'g'ri javob o'rni bir xil taqsimlangan", () => {
  const counts = [0, 0, 0, 0];
  let total = 0;
  for (const q of library.flatMap((quiz) => quiz.questions)) {
    counts[q.correctIndex] += 1;
    total += 1;
  }
  for (const count of counts) assert.ok(count / total > 0.22 && count / total < 0.28, counts.join(", "));
});

test("qayta yaratilganda natija aynan bir xil (qayta yuklash dublikat qilmaydi)", () => {
  assert.deepEqual(buildLibrary(), library);
});

test("fan ichida tartib sinf bo'yicha o'sadi", () => {
  const math = rankLibrary(library)
    .filter((q) => q.library.subject === "Matematika")
    .sort((a, b) => a.library.rank - b.library.rank);
  math.forEach((q, i) => assert.equal(q.library.rank, i));
  for (let i = 1; i < math.length; i += 1) assert.ok(math[i].library.grade >= math[i - 1].library.grade);
});

test("egasiz viktorina faqat to'plamda bo'lishi mumkin", () => {
  const { library: _mark, ...plain } = library[0];
  assert.ok(new QuizGame(plain).validateSync()?.errors.host);
});
