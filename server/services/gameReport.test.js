import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { buildGameReport, buildReportWorkbook } from "./gameReport.js";

const answer = (questionIndex, chosenIndex, isCorrect) => ({ questionIndex, chosenIndex, isCorrect });
const question = (text) => ({ text, options: ["A", "B"], correctIndex: 0 });
const session = {
  _id: "s1",
  currentQuestion: 1,
  startedAt: new Date("2026-12-28T10:00:00Z"),
  quizSnapshot: { title: "Test", questions: [question("1 < 2 & 3?"), question("Ikkinchi"), question("O'ynalmagan")] },
  players: [
    { name: "Vali", score: 0, answers: [answer(0, 1, false)] },
    { name: "=1+1", score: 200, answers: [answer(1, 0, true), answer(0, 0, true)] },
    { name: "Lola\u0001", score: 200, answers: [answer(0, 0, true), answer(1, 1, false)] },
  ],
};

test("hisobot: o'rin, javobsiz savollar va faqat o'ynalgan savollar", () => {
  const report = buildGameReport(session);
  assert.equal(report.questions.length, 2);
  assert.equal(report.totalQuestions, 3);
  assert.deepEqual(report.players.map((p) => [p.name, p.rank, p.correct, p.wrong, p.unanswered]), [
    ["=1+1", 1, 2, 0, 0],
    ["Lola\u0001", 1, 1, 1, 0],
    ["Vali", 3, 0, 1, 1],
  ]);
  assert.deepEqual(report.questions[0].optionCounts, [2, 1]);
  assert.equal(report.questions[0].accuracy, 67);
  assert.equal(report.questions[1].unanswered, 1);
  assert.equal(report.accuracy, 50);
  assert.equal(report.players[2].answers[1], null);
});

test("bo'sh yoki eski yozuv hisobotni yiqitmaydi", () => {
  const report = buildGameReport({ _id: "s2" });
  assert.deepEqual([report.players, report.questions, report.accuracy], [[], [], 0]);
});

test("Excel: ism formula bo'lmaydi, maxsus belgilar faylni buzmaydi", async () => {
  const zip = await JSZip.loadAsync(await buildReportWorkbook(buildGameReport(session)));
  const players = await zip.file("xl/worksheets/sheet1.xml").async("string");
  const questions = await zip.file("xl/worksheets/sheet2.xml").async("string");
  assert.ok(players.includes('t="inlineStr"><is><t xml:space="preserve">=1+1</t>'));
  assert.ok(!players.includes("<f>") && !players.includes("\u0001"));
  assert.ok(questions.includes("1 &lt; 2 &amp; 3?"));
});
