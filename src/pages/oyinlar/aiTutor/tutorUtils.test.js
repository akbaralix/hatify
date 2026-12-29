import test from "node:test";
import assert from "node:assert/strict";

import { buildResumeNote } from "./live/resumeNote.js";
import { createNetworkMonitor } from "./live/networkMonitor.js";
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
import {
  DEFAULT_LECTURE_PLAN,
  WRAP_UP_LEAD_SECONDS,
  formatClock,
  judgeLectureEnd,
  lectureRejection,
  lectureStep,
  normalizeLecturePlan,
  partTone,
  tutorMovedToQa,
} from "./live/lecturePacing.js";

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

test("cleanTranscript: ustoz o'zicha yozgan ilova xabarlari olib tashlanadi", () => {
  // Haqiqiy sinovda kelgan ko'rinishlar (2026-12-22)
  assert.equal(
    cleanTranscript("ko'rib chiqamiz. <!-- [HATIFY] CONTINUE (lecture 1:12; target ~7:00, minimum 6:00) --> Ya'ni, birinchi bosqich"),
    "ko'rib chiqamiz. Ya'ni, birinchi bosqich",
  );
  assert.equal(cleanTranscript("kunlaymiz.  [HATIFY] WRAP_UP  Shu bilan"), "kunlaymiz. Shu bilan");
  assert.equal(cleanTranscript("bilib olamiz.  [HATIFY] QA").trim(), "bilib olamiz.");
  assert.equal(cleanTranscript("Matn. [HATIFY] CONTINUE (lecture 1:12; target ~7:00)").trim(), "Matn.");
  // Oqim davomida — hali yopilmagan bo'laklar ko'rinmaydi
  assert.equal(cleanTranscript("Matn <!-- [HATIFY] CONT").trim(), "Matn");
  assert.equal(cleanTranscript("Matn [HATIFY] CONTINUE (lecture 1:1").trim(), "Matn");
  assert.equal(cleanTranscript("Matn [HATI").trim(), "Matn");
  // Oddiy matn o'zgarmaydi
  assert.equal(cleanTranscript("Formula (6CO2 + 6H2O) va [1] manba"), "Formula (6CO2 + 6H2O) va [1] manba");
  assert.equal(cleanTranscript("Suv [H2O] molekulasi"), "Suv [H2O] molekulasi");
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

// ------------------------------- Ma'ruza sur'ati -------------------------------

const PLAN = normalizeLecturePlan({ minSeconds: 360, maxSeconds: 900, targetSeconds: 540, sectionSeconds: [120, 180] });

test("normalizeLecturePlan: buzilgan yoki yo'q reja standart qiymatlarga keltiriladi", () => {
  assert.deepEqual(normalizeLecturePlan(null), { ...DEFAULT_LECTURE_PLAN, sectionSeconds: [] });
  const fixed = normalizeLecturePlan({ minSeconds: 360, maxSeconds: 100, targetSeconds: 5000, sectionSeconds: [60, "x"] });
  assert.equal(fixed.maxSeconds, 420, "yuqori chegara pastkidan kichik bo'lmaydi");
  assert.equal(fixed.targetSeconds, 420, "maqsad chegaralar ichida");
  assert.deepEqual(fixed.sectionSeconds, [60, 60]);
  assert.deepEqual(PLAN.sectionSeconds, [120, 180]);
});

test("formatClock: daqiqa:soniya", () => {
  assert.equal(formatClock(0), "0:00");
  assert.equal(formatClock(59.9), "0:59");
  assert.equal(formatClock(250), "4:10");
  assert.equal(formatClock(900), "15:00");
  assert.equal(formatClock(Number.NaN), "0:00");
});

test("lectureStep: davom, oxirida yakunlash, chegarada savol-javobga o'tish", () => {
  const cont = lectureStep({ seconds: 250, plan: PLAN });
  assert.equal(cont.type, "continue");
  assert.equal(cont.text, "CONTINUE (lecture 4:10; target ~9:00, minimum 6:00)", "eng kam vaqtgacha u ham aytiladi");
  assert.equal(lectureStep({ seconds: 400, plan: PLAN }).text, "CONTINUE (lecture 6:40; target ~9:00)");
  assert.equal(lectureStep({ seconds: 900 - WRAP_UP_LEAD_SECONDS - 1, plan: PLAN }).type, "continue");
  assert.equal(lectureStep({ seconds: 900 - WRAP_UP_LEAD_SECONDS, plan: PLAN }).type, "wrap_up");
  assert.equal(lectureStep({ seconds: 860, plan: PLAN, wrapUpSent: true }).type, "continue", "yakunlash bir marta aytiladi");
  assert.equal(lectureStep({ seconds: 880, plan: PLAN, wrapUpSent: true }).type, "qa");
  assert.equal(lectureStep({ seconds: 1200, plan: PLAN }).type, "qa");
});

test("lectureStep: ustoz savol bilan to'xtagan bo'lsa — bu o'quvchi javobi emasligi aytiladi", () => {
  const early = lectureStep({ seconds: 300, plan: PLAN, tutorAsked: true }).text;
  assert.ok(early.startsWith("CONTINUE (lecture 5:00; target ~9:00, minimum 6:00) — this is the app, not the student's answer"));
  assert.ok(early.includes("the lecture is not over yet") && early.includes("keep teaching"));
  assert.ok(!early.includes("end_lecture"), "eng kam vaqtgacha tugatish taklif qilinmaydi");
  const late = lectureStep({ seconds: 420, plan: PLAN, tutorAsked: true }).text;
  assert.ok(late.includes("call end_lecture now") && late.includes("otherwise keep teaching"));
  assert.equal(lectureStep({ seconds: 900 - WRAP_UP_LEAD_SECONDS, plan: PLAN, tutorAsked: true }).text, "WRAP_UP");
});

test("partTone: ketma-ket qismlar ohangi har xil, matnga chiqib ketsa ham o'chiriladi", () => {
  for (let part = 0; part < 12; part += 1) {
    assert.notEqual(partTone(part), partTone(part + 1));
    const { text } = lectureStep({ seconds: 250, plan: PLAN, tone: partTone(part) });
    assert.equal(text, `CONTINUE (lecture 4:10; target ~9:00, minimum 6:00; tone: ${partTone(part)})`);
    assert.equal(cleanTranscript(`[HATIFY] ${text}Davom etamiz`).trim(), "Davom etamiz");
  }
  assert.equal(lectureStep({ seconds: 880, plan: PLAN, tone: partTone(0) }).text, "QA");
});

test("lectureStep: ilova tugatishni rad etgan bo'lsa — sababi ustozga aytiladi", () => {
  const text = lectureStep({ seconds: 400, plan: PLAN, tutorAsked: true, notOver: "Teach section 2 now." }).text;
  assert.equal(
    text,
    "CONTINUE (lecture 6:40; target ~9:00) — this is the app, not the student's answer: the lecture is not over yet. Teach section 2 now.",
  );
});

test("tutorMovedToQa: ustoz end_lecture'siz savol-javobga o'tib ketganini aniqlaydi", () => {
  // Haqiqiy sinovdagi navbatlar (2026-12-22)
  const claimed = "butun mavzu bo'yicha qisqacha xulosa qilsak: ... shuni bilib olamiz.  [HATIFY] QA";
  assert.equal(tutorMovedToQa({ raw: claimed, text: "butun mavzu bo'yicha qisqacha xulosa qilsak: ... shuni bilib olamiz." }), true);
  const invites = [
    "Bugungi mavzu bo'yicha tushunarsiz joylari qolmadimi? Bemalol so'rashingiz mumkin, javob berishga tayyorman.",
    "Sizni qiziqtirgan har qanday savolga javob berishdan xursand bo'laman. Marhamat, maruzamiz yuzasidan fikrlaringiz yoki savollaringiz bo'lsa, bemalol ayting.",
    "Shu bilan ma'ruzamiz tugadi. Savollaringiz bormi?",
    "Ma'ruza yakunlandi. Mavzu bo‘yicha savolingiz bo‘lsa, marhamat.",
    "Лекция окончена. Есть ли у вас вопросы?",
    "That is the end of the lecture. Do you have any questions?",
  ];
  for (const text of invites) assert.equal(tutorMovedToQa({ raw: text, text }), true, text);

  // Oddiy ma'ruza qismlari — o'tib ketmagan
  const lecture = [
    "Xlorofill asosan qizil va ko'k nurlarni yutadi, yashil nurni esa qaytaradi. Bu juda o'rinli savol edi! Yaxshi, davom etamiz.",
    "Xo'sh, nima uchun barglar yashil? Gap shundaki, xlorofill yashil nurni qaytaradi.",
    "Savolingiz bo'lsa, istalgan payt to'xtatib so'rashingiz mumkin. Keling, boshlaymiz. Fotosintez — bu o'simliklarda kechadigan jarayon. Uning ikki bosqichi bor.",
    "Many questions arise here. Let us look at the first stage.",
    "",
  ];
  for (const text of lecture) assert.equal(tutorMovedToQa({ raw: text, text }), false, text);
  // Ustoz ilovaning boshqa xabarini o'ylab topgan bo'lsa (masalan WRAP_UP) — hali o'tib ketmagan
  assert.equal(tutorMovedToQa({ raw: "kunlaymiz. [HATIFY] WRAP_UP Shu bilan", text: "kunlaymiz. Shu bilan" }), false);
});

test("judgeLectureEnd: 6 daqiqadan oldin tugatilmaydi, o'tilmagan bo'lim qaytariladi", () => {
  const all = { plan: PLAN, reason: "completed", untaught: [], tracked: true, sectionRejections: 0 };
  assert.deepEqual(judgeLectureEnd({ ...all, seconds: 200 }), { ok: false, reason: "too_early", missingSeconds: 160 });
  assert.deepEqual(judgeLectureEnd({ ...all, seconds: 359.2 }), { ok: false, reason: "too_early", missingSeconds: 1 });
  assert.deepEqual(judgeLectureEnd({ ...all, seconds: 360 }), { ok: true });

  // O'quvchi o'zi so'rasa — vaqtidan oldin ham
  assert.deepEqual(judgeLectureEnd({ ...all, seconds: 100, reason: "student_request", studentAsked: true }), { ok: true });
  // Ustoz "o'quvchi so'radi" desa-yu, o'quvchi hech narsa demagan bo'lsa — oddiy tekshiruv
  assert.equal(judgeLectureEnd({ ...all, seconds: 100, reason: "student_request", studentAsked: false }).ok, false);

  const left = { ...all, seconds: 500, untaught: [{ index: 2, title: "Kalvin sikli" }] };
  assert.deepEqual(judgeLectureEnd(left), { ok: false, reason: "sections_left" });
  assert.deepEqual(judgeLectureEnd({ ...left, sectionRejections: 2 }), { ok: true }, "ikki marta qaytarilgach qabul qilinadi");
  assert.deepEqual(judgeLectureEnd({ ...left, tracked: false }), { ok: true }, "bo'limlar kuzatilmagan bo'lsa tekshirilmaydi");
  // Vaqt tugay deb qolganda — har qanday holatda qabul
  assert.deepEqual(judgeLectureEnd({ ...left, seconds: 900 - WRAP_UP_LEAD_SECONDS }), { ok: true });
});

test("lectureRejection: ustozga aniq ko'rsatma", () => {
  const early = lectureRejection({ ok: false, reason: "too_early", missingSeconds: 150 }, { seconds: 210, plan: PLAN, focus: ["Kalvin sikli"] });
  assert.equal(early.ok, false);
  assert.equal(early.lecture_time, "3:30");
  assert.equal(early.minimum, "6:00");
  assert.ok(early.instruction.includes("at least 6 minutes"));
  assert.ok(early.instruction.includes("about 3 more minute(s)"));
  assert.ok(early.instruction.includes("Kalvin sikli"));
  assert.ok(early.instruction.includes("call end_lecture again"));

  const left = lectureRejection(
    { ok: false, reason: "sections_left" },
    { seconds: 500, plan: PLAN, untaught: [{ index: 2, title: "Kalvin sikli" }, { index: 3, title: "Xulosa" }] },
  );
  assert.equal(left.reason, "sections_left");
  assert.ok(left.instruction.includes('2 "Kalvin sikli", 3 "Xulosa"'));
  assert.ok(left.instruction.includes("call start_section first"));
});

test("buildResumeNote: ustoz to'xtagan joyidan davom etadi", () => {
  const cut = buildResumeNote({
    lines: [
      { role: "tutor", text: "Eski dars", history: true },
      { role: "tutor", text: 'Barg "yashil"\npigment tufayli …', interrupted: true },
    ],
    exam: false,
  });
  assert.ok(cut.includes('heard from you: "Barg yashil pigment tufayli".'));
  assert.ok(cut.includes("cut off"));
  assert.ok(!cut.includes("Eski dars") && !cut.includes("\n"));

  const exam = buildResumeNote({
    lines: [
      { role: "tutor", text: "Xlorofill nima?" },
      { role: "student", text: "Yashil pigment" },
    ],
    exam: true,
    questionId: "q2",
    evaluatedIds: ["q1"],
  });
  assert.ok(exam.includes('not replied yet: "Yashil pigment"'));
  assert.ok(exam.includes("already evaluated (do not ask them again): q1."));
  assert.ok(exam.includes("not evaluated yet: q2."));

  const long = buildResumeNote({ lines: [{ role: "tutor", text: "soz ".repeat(400) + "oxiri" }], exam: false });
  assert.ok(long.includes('oxiri"') && long.length < 1000);
});

test("createNetworkMonitor: uzilish tasdiqlanadi, tiklanish o'zi seziladi", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const events = {};
  globalThis.window = { addEventListener: (n, fn) => (events[n] = fn), removeEventListener: (n) => delete events[n] };
  t.after(() => delete globalThis.window);
  const flush = async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  };
  let ok = true;
  const seen = [];
  const monitor = createNetworkMonitor({ onChange: (v) => seen.push(v), probe: async () => ok });

  ok = false;
  t.mock.timers.tick(5000);
  await flush();
  assert.deepEqual(seen, [], "bitta muvaffaqiyatsiz so'rov uzilish emas");
  t.mock.timers.tick(500);
  await flush();
  assert.deepEqual(seen, [false]);
  ok = true;
  t.mock.timers.tick(2500);
  await flush();
  assert.deepEqual(seen, [false, true]);
  events.offline();
  assert.deepEqual(seen, [false, true, false], "brauzer hodisasi darhol qabul qilinadi");
  events.online();
  await flush();
  assert.deepEqual(seen, [false, true, false, true]);
  monitor.stop();
  assert.deepEqual(events, {});
});
