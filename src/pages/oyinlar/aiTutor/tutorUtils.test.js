import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_TUTOR_FILES,
  cleanTranscript,
  TUTOR_FILE_LIMITS,
  fileKind,
  formatBytes,
  formatTutorDate,
  lessonProgress,
  scoreTone,
  sourceLabel,
  titleFromFileName,
  validateTutorFile,
} from "./tutorUtils.js";
import { base64ToBuffer, bufferToBase64, createEchoGate } from "./live/audioCapture.js";

const MB = 1024 * 1024;
const file = (name, size = 1000, type = "") => ({ name, size, type });

test("fileKind: kengaytma, so'ng MIME turi bo'yicha", () => {
  assert.equal(fileKind(file("Dars.PDF")), "pdf");
  assert.equal(fileKind(file("slaydlar.pptx")), "pptx");
  assert.equal(fileKind(file("eski.ppt")), "ppt");
  assert.equal(fileKind(file("nomsiz", 10, "application/pdf")), "pdf");
  assert.equal(fileKind(file("hujjat.docx")), null);
  assert.equal(fileKind(null), null);
});

test("validateTutorFile: tur, bo'sh fayl, hajm, soni va takror", () => {
  assert.deepEqual(validateTutorFile(file("a.pdf")), { ok: true, kind: "pdf" });
  assert.match(validateTutorFile(file("a.docx")).error, /Faqat PDF, PPTX yoki PPT/);
  assert.match(validateTutorFile(file("a.pdf", 0)).error, /bo‘sh/);

  const big = validateTutorFile(file("katta.pdf", TUTOR_FILE_LIMITS.pdf + 1));
  assert.equal(big.ok, false);
  assert.match(big.error, /25 MB dan oshmasligi kerak/);
  // PPTX uchun chegara kattaroq
  assert.equal(validateTutorFile(file("katta.pptx", 40 * MB)).ok, true);

  const five = Array.from({ length: MAX_TUTOR_FILES }, (_, i) => file(`${i}.pdf`));
  assert.match(validateTutorFile(file("yana.pdf"), five).error, /5 tagacha/);
  assert.match(validateTutorFile(file("a.pdf", 1000), [file("a.pdf", 1000)]).error, /allaqachon/);
  // Bir xil nom, boshqa hajm — boshqa fayl
  assert.equal(validateTutorFile(file("a.pdf", 1001), [file("a.pdf", 1000)]).ok, true);
});

test("formatBytes", () => {
  assert.equal(formatBytes(500), "500 B");
  assert.equal(formatBytes(2048), "2 KB");
  assert.equal(formatBytes(1.5 * MB), "1.5 MB");
  assert.equal(formatBytes(25 * MB), "25 MB");
  assert.equal(formatBytes(undefined), "0 B");
});

test("titleFromFileName: fayl nomidan dars sarlavhasi", () => {
  assert.equal(titleFromFileName("02_Fotosintez-darsi.final.pptx"), "Fotosintez darsi final");
  assert.equal(titleFromFileName("o‘simliklar hujayrasi.pdf"), "O‘simliklar hujayrasi");
  assert.equal(titleFromFileName(".pdf"), "");
  assert.equal(titleFromFileName(""), "");
});

test("formatTutorDate: bugun, kecha va boshqa kunlar", () => {
  const now = new Date(2026, 11, 22, 15, 0);
  assert.equal(formatTutorDate(new Date(2026, 11, 22, 9, 5), now), "Bugun, 09:05");
  assert.equal(formatTutorDate(new Date(2026, 11, 21, 23, 59), now), "Kecha, 23:59");
  assert.equal(formatTutorDate(new Date(2026, 2, 5, 10, 7), now), "5-mart, 10:07");
  assert.equal(formatTutorDate(new Date(2025, 0, 1, 8, 0), now), "1-yanvar 2025, 08:00");
  assert.equal(formatTutorDate("noto'g'ri", now), "");
  // 1-yanvar: "kecha" — o'tgan yilning 31-dekabri
  assert.equal(formatTutorDate(new Date(2026, 11, 31, 12, 0), new Date(2027, 0, 1, 9, 0)), "Kecha, 12:00");
});

test("lessonProgress: bo'limlar va imtihon birgalikda", () => {
  assert.equal(lessonProgress({ status: "completed" }), 100);
  assert.equal(lessonProgress({}), 0);
  // 4 bo'limdan 2 tasi + 5 savoldan 1 tasi = 3/9
  assert.equal(lessonProgress({ sectionCount: 4, completedSections: 2, answeredCount: 1, questionCount: 8 }), 33);
  // Savollar 5 tadan kam bo'lsa maqsad ham shuncha
  assert.equal(lessonProgress({ sectionCount: 2, completedSections: 2, answeredCount: 3, questionCount: 3 }), 100);
  // Ortiqcha qiymatlar 100% dan oshirmaydi
  assert.equal(lessonProgress({ sectionCount: 2, completedSections: 9, answeredCount: 9, questionCount: 5 }), 100);
});

test("scoreTone", () => {
  assert.equal(scoreTone(null), "none");
  assert.equal(scoreTone(80), "great");
  assert.equal(scoreTone(79), "good");
  assert.equal(scoreTone(50), "good");
  assert.equal(scoreTone(0), "weak");
});

test("sourceLabel: bitta va bir nechta material", () => {
  const one = [{ _id: "a", unitType: "slide" }];
  const two = [{ _id: "a", unitType: "slide" }, { _id: "b", unitType: "page" }];
  assert.equal(sourceLabel({ materialId: "a", material: 0, unit: 5 }, one), "5-slayd");
  assert.equal(sourceLabel({ materialId: "b", material: 1, unit: 3 }, two), "2-material, 3-sahifa");
  assert.equal(sourceLabel(null, two), "");
});

test("cleanTranscript: Gemini transkriptidagi ichki belgilash kesiladi", () => {
  // Haqiqiy sinovda kelgan ko'rinish (2026-12-22)
  const leaked = [
    "gaplashishni boshlagan edik. Tayyor bo'lsangiz, davom ettiramiz!",
    "",
    "<speaker",
    " {",
    ' "id": 1,',
    ' "start": 0.444,',
    ' "text": "Xush kelibsiz!',
  ].join("\n");
  assert.equal(cleanTranscript(leaked).trim(), "gaplashishni boshlagan edik. Tayyor bo'lsangiz, davom ettiramiz!");
  assert.equal(cleanTranscript("Matn < 5 va > 2 bo'lsa ham o'zgarmaydi"), "Matn < 5 va > 2 bo'lsa ham o'zgarmaydi");
  assert.equal(cleanTranscript("</speaker> qoldiq"), "");
  assert.equal(cleanTranscript(undefined), "");
});

// ------------------------------------ Exo darvozasi ------------------------------------

const chunk = (id, level) => ({ id, level, pcm: new ArrayBuffer(4) });
const ids = (list) => list.map((c) => c.id);

test("createEchoGate: ustoz jim bo'lsa hamma bo'lak o'tadi", () => {
  const gate = createEchoGate();
  assert.deepEqual(ids(gate.push(chunk(1, 0.001), { tutorSpeaking: false })), [1]);
  assert.deepEqual(ids(gate.push(chunk(2, 0.5), { tutorSpeaking: false })), [2]);
  // Quloqchin rejimi — darvoza chetlab o'tiladi
  assert.deepEqual(ids(gate.push(chunk(3, 0.001), { tutorSpeaking: true, bypass: true })), [3]);
});

test("createEchoGate: ustoz gapirayotganda exo ushlanadi, o'quvchi gapirsa so'z boshi bilan ochiladi", () => {
  const gate = createEchoGate({ preRollChunks: 4, openChunks: 3, threshold: 0.05 });
  const speaking = { tutorSpeaking: true };
  // Past darajadagi exo yuborilmaydi
  for (let i = 1; i <= 5; i++) assert.deepEqual(gate.push(chunk(i, 0.01), speaking), []);
  // Bitta baland bo'lak (masalan, karnaydan zarba) darvozani ochmaydi
  assert.deepEqual(gate.push(chunk(6, 0.2), speaking), []);
  assert.deepEqual(gate.push(chunk(7, 0.01), speaking), []);
  assert.deepEqual(gate.push(chunk(8, 0.2), speaking), []);
  assert.deepEqual(gate.push(chunk(9, 0.2), speaking), []);
  assert.equal(gate.isOpen, false);
  // 3 ta ketma-ket baland bo'lak — ochiladi va oldingi 4 ta bo'lak (so'z boshi) ham yuboriladi
  assert.deepEqual(ids(gate.push(chunk(10, 0.2), speaking)), [7, 8, 9, 10]);
  assert.equal(gate.isOpen, true);
  // Ochiq darvoza — hamma narsa o'tadi
  assert.deepEqual(ids(gate.push(chunk(11, 0.001), speaking)), [11]);
});

test("createEchoGate: ustoz to'xtaganda yig'ilgan exo tashlanadi", () => {
  const gate = createEchoGate({ preRollChunks: 8, openChunks: 3 });
  gate.push(chunk(1, 0.3), { tutorSpeaking: true });
  gate.push(chunk(2, 0.3), { tutorSpeaking: true });
  // Ustoz jim bo'ldi — oldingi ikki bo'lak (exo) yuborilmaydi, faqat hozirgisi
  assert.deepEqual(ids(gate.push(chunk(3, 0.3), { tutorSpeaking: false })), [3]);
  // Keyingi gapda hisob boshidan boshlanadi
  assert.deepEqual(gate.push(chunk(4, 0.3), { tutorSpeaking: true }), []);
  assert.deepEqual(gate.push(chunk(5, 0.3), { tutorSpeaking: true }), []);
  assert.deepEqual(ids(gate.push(chunk(6, 0.3), { tutorSpeaking: true })), [4, 5, 6]);
  gate.reset();
  assert.equal(gate.isOpen, false);
});

test("bufferToBase64 / base64ToBuffer: katta bufer ham to'liq qaytadi", () => {
  const bytes = new Uint8Array(100_003).map((_, i) => (i * 31) % 256);
  const back = new Uint8Array(base64ToBuffer(bufferToBase64(bytes.buffer)));
  assert.equal(back.length, bytes.length);
  assert.deepEqual(back, bytes);
  assert.equal(bufferToBase64(new Uint8Array([104, 105]).buffer), "aGk=");
});
