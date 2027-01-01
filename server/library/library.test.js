import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import QuizGame from "../db/Quiz/QuizGame.js";
import { buildQuizSnapshot, drawSettingsOf } from "../utils/quizSnapshot.js";
import { COUNTRIES, flagImage } from "./flags.js";
import { buildLibrary } from "./index.js";
import { rankLibrary } from "./seed.js";

const library = buildLibrary();
/** Foydalanuvchi o'zi tuzgan viktorina: savollari tasodifiy tanlanmaydi. */
const userQuiz = { title: "Meniki", questions: library[0].questions.slice(0, 10) };

test("kalit va nomlar takrorlanmaydi, mavzu qismlarga bo'linmagan, har birida 25 tadan kam savol yo'q", () => {
  for (const quiz of library) assert.ok(quiz.questions.length >= 25, `${quiz.title}: ${quiz.questions.length}`);
  for (const { title } of library) assert.doesNotMatch(title, /\d+-(variant|qism)/);
  assert.equal(new Set(library.map((q) => q.library.key)).size, library.length);
  const names = library.map((q) => [q.library.level, q.library.subject, q.library.grade, q.title].join("|"));
  assert.equal(new Set(names).size, names.length);
});

test("har bir viktorina baza sxemasidan o'tadi", () => {
  for (const quiz of library) {
    const error = new QuizGame({ ...quiz, isPublic: true }).validateSync();
    assert.equal(error, undefined, `${quiz.title}: ${error?.message}`);
    assert.equal(quiz.questionCount, quiz.drawCount);
    assert.deepEqual([quiz.library.size, quiz.library.timeLimit], [quiz.questions.length, quiz.questions[0].timeLimit]);
    assert.ok(quiz.questions.every((q) => q.timeLimit === quiz.library.timeLimit), quiz.title);
  }
});

test("har savolda 4 xil variant va bitta to'g'ri javob bor, savollar takrorlanmaydi", () => {
  for (const quiz of library) {
    assert.equal(new Set(quiz.questions.map((q) => `${q.text}|${q.image ?? ""}`)).size, quiz.questions.length, quiz.title);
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

test("bayroqlar: 195 davlat, har birining rasmi bor, har o'yinga tasodifiy 20 tasi chiqadi", () => {
  const flags = library.find((q) => q.title === "Davlatlar bayroqlari");
  assert.equal(flags.questions.length, 195);
  assert.deepEqual([flags.library.level, flags.library.alsoLevel], ["maktab", "institut"]);
  assert.equal(new Set(COUNTRIES.map((c) => c.name)).size, 195);
  for (const { code, name } of COUNTRIES) {
    const question = flags.questions.find((q) => q.image === flagImage(code));
    assert.equal(question.options[question.correctIndex], name);
    assert.ok(existsSync(new URL(`../../public${question.image}`, import.meta.url)), name);
  }
  const draw = () => buildQuizSnapshot(new QuizGame(flags)).questions.map((q) => q.image);
  const [first, second] = [draw(), draw()];
  assert.equal(new Set(first).size, 20);
  assert.notDeepEqual(first, second);
  assert.equal(flags.questions.length, 195);
  // Oddiy viktorinada savollar tartibi o'zgarmaydi
  assert.deepEqual(buildQuizSnapshot(userQuiz).questions, userQuiz.questions);
});

test("poytaxtlar va qit'alar qismlarsiz bitta viktorina, har o'yinga 20 ta tasodifiy savol", () => {
  for (const [title, size] of [["Davlatlar va poytaxtlar", 214], ["Davlat qaysi qit'ada?", 100]]) {
    const found = library.filter((q) => q.title.startsWith(title));
    assert.equal(found.length, 1, title);
    assert.equal(found[0].questions.length, size);
    const texts = buildQuizSnapshot(found[0]).questions.map((q) => q.text);
    assert.equal(new Set(texts).size, 20);
    assert.notDeepEqual(texts, buildQuizSnapshot(found[0]).questions.map((q) => q.text));
  }
});

test("birlashtirilgan mavzuda nechta tanlansa shuncha savol chiqadi va bir bilim ikki marta so'ralmaydi", () => {
  const paired = library.filter((q) => q.library.paired);
  assert.ok(paired.length > 60);
  for (const quiz of paired) {
    const facts = new Set(quiz.questions.map((q) => q.explanation)).size;
    for (const questionCount of [5, 17, 25]) {
      const { questions } = buildQuizSnapshot(new QuizGame(quiz), { questionCount });
      assert.equal(questions.length, questionCount, quiz.title);
      const shown = new Set(questions.map((q) => q.explanation)).size;
      assert.equal(shown, Math.min(questionCount, facts), quiz.title);
    }
  }
});

test("boshlovchi tanlagan savollar soni, vaqt va ball faqat tasodifiy viktorinaga qo'llanadi", () => {
  const flags = library.find((q) => q.title === "Davlatlar bayroqlari");
  const settings = { questionCount: 10, timeLimit: 30, points: 200 };
  const snapshot = buildQuizSnapshot(flags, settings);
  assert.equal(snapshot.questions.length, 10);
  assert.ok(snapshot.questions.every((q) => q.timeLimit === 30 && q.points === 200 && q.image));
  assert.deepEqual(drawSettingsOf(snapshot), settings);
  // Chegaradan tashqari yoki buzuq qiymatlar
  assert.equal(buildQuizSnapshot(flags, { questionCount: 9999 }).questions.length, 25);
  assert.equal(buildQuizSnapshot(flags, { questionCount: -3 }).questions.length, 5);
  assert.equal(buildQuizSnapshot(flags, { questionCount: "x", timeLimit: "x", points: {} }).questions.length, 20);
  assert.equal(buildQuizSnapshot(flags, null).questions.length, 20);
  assert.deepEqual(buildQuizSnapshot(userQuiz, settings).questions, userQuiz.questions);
});

test("25 tadan ko'p savol faqat drawCount bilan, rasm faqat saytning o'zidan", () => {
  const flags = library.find((q) => q.title === "Davlatlar bayroqlari");
  assert.ok(new QuizGame({ ...flags, drawCount: undefined }).validateSync()?.errors.questions);
  const [question, ...rest] = library[0].questions;
  const outside = { ...library[0], questions: [{ ...question, image: "https://example.com/a.webp" }, ...rest] };
  assert.ok(new QuizGame(outside).validateSync());
});

test("egasiz viktorina faqat to'plamda bo'lishi mumkin", () => {
  const { library: _mark, ...plain } = library[0];
  assert.ok(new QuizGame(plain).validateSync()?.errors.host);
});
