import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";

import { decodeEntities, findAll, parseXml, textContent } from "./xmlLite.js";
import { PptxError, extractPptx } from "./pptxExtract.js";
import { MAX_PDF_PAGES, PdfError, inspectPdf, looksLikePdf } from "./pdfInspect.js";
import { IntakeError, MATERIAL_LIMITS, cleanFileName, inspectMaterial } from "./materialIntake.js";
import { RUBRIC_WEIGHTS, computeReportStats, computeScore, verdictFor } from "./evaluation.js";
import { GRADE_MIN_ANSWERED, computeGrade, gradeForScore, gradeOfReport } from "./grading.js";
import { classExamPlan, cleanStudentName } from "./classroom.js";
import { AnalysisError, normalizeDigest, normalizeLessonPlan } from "./lessonAnalysis.js";
import {
  LECTURE_MAX_SECONDS,
  LECTURE_MIN_SECONDS,
  LIVE_TOOL_NAMES,
  CLASS_TOOL_NAMES,
  buildLiveConfig,
  buildSourceExcerpt,
  buildSystemInstruction,
  formatClock,
  planLecture,
} from "./livePrompt.js";

// ------------------------------- yordamchi fayl yasovchilar -------------------------------

const BS = "\\";
function makePdf(pages, { extraTrailer = "" } = {}) {
  const esc = (s) => s.split(BS).join(BS + BS).split("(").join(`${BS}(`).split(")").join(`${BS})`);
  const objs = [];
  const add = (body) => objs.push(body);
  add(null); // 1: katalog
  add(null); // 2: sahifalar
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"); // 3
  const kids = [];
  for (const text of pages) {
    const stream = `BT /F1 12 Tf 60 780 Td (${esc(text)}) Tj ET`;
    add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const contentId = objs.length;
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    kids.push(objs.length);
  }
  objs[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let body = "%PDF-1.4\n";
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R ${extraTrailer}>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/** paragraphs: ["matn" | ["matn", daraja]] */
function shape(ph, paragraphs) {
  const phXml = ph === "body" ? '<p:ph idx="1"/>' : ph ? `<p:ph type="${ph}"/>` : "";
  const paras = paragraphs
    .map((p) => {
      const [text, lvl] = Array.isArray(p) ? p : [p, 0];
      return `<a:p>${lvl ? `<a:pPr lvl="${lvl}"/>` : ""}<a:r><a:t>${text}</a:t></a:r></a:p>`;
    })
    .join("");
  return `<p:sp><p:nvSpPr><p:cNvPr id="2" name="s"/><p:cNvSpPr/><p:nvPr>${phXml}</p:nvPr></p:nvSpPr><p:txBody><a:bodyPr/>${paras}</p:txBody></p:sp>`;
}

function table(rows) {
  const cell = (t) => `<a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>${t}</a:t></a:r></a:p></a:txBody></a:tc>`;
  return `<p:graphicFrame><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>${rows
    .map((r) => `<a:tr>${r.map(cell).join("")}</a:tr>`)
    .join("")}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

const slideXml = (shapes, { hidden = false } = {}) =>
  `<?xml version="1.0" encoding="UTF-8"?><p:sld ${NS}${hidden ? ' show="0"' : ""}><p:cSld><p:spTree>${shapes.join("")}</p:spTree></p:cSld></p:sld>`;

/**
 * slides: [{ xml, notes? }], order: presentation.xml dagi tartib (1 dan boshlangan fayl raqamlari)
 */
async function makePptx(slides, { order, presentation = true } = {}) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>',
  );
  const ids = order || slides.map((_, i) => i + 1);
  if (presentation) {
    zip.file(
      "ppt/presentation.xml",
      `<?xml version="1.0"?><p:presentation ${NS}><p:sldIdLst>${ids
        .map((n, k) => `<p:sldId id="${256 + k}" r:id="rId${n}"/>`)
        .join("")}</p:sldIdLst></p:presentation>`,
    );
  }
  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slides
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL_NS}/slide" Target="slides/slide${i + 1}.xml"/>`)
      .join("")}</Relationships>`,
  );
  slides.forEach((slide, i) => {
    const n = i + 1;
    zip.file(`ppt/slides/slide${n}.xml`, slide.xml);
    if (slide.notes) {
      zip.file(
        `ppt/slides/_rels/slide${n}.xml.rels`,
        `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="${REL_NS}/notesSlide" Target="../notesSlides/notesSlide${n}.xml"/></Relationships>`,
      );
      zip.file(
        `ppt/notesSlides/notesSlide${n}.xml`,
        `<?xml version="1.0"?><p:notes ${NS}><p:cSld><p:spTree>${shape("body", [slide.notes])}${shape("sldNum", ["7"])}</p:spTree></p:cSld></p:notes>`,
      );
    }
  });
  return zip.generateAsync({ type: "nodebuffer" });
}

const LESSON_DECK = [
  // 1-fayl: taqdimotda ikkinchi o'rinda
  { xml: slideXml([shape("title", ["Fotosintez bosqichlari"]), shape("body", ["Yorug'lik bosqichi", ["Tilakoidda boradi", 1]])]) },
  // 2-fayl: birinchi o'rinda, izohli
  {
    xml: slideXml([shape("title", ["Fotosintez nima?"]), shape("body", ["CO2 &amp; H2O dan glyukoza hosil bo'ladi"]), shape("sldNum", ["2"])]),
    notes: "Xlorofill yorug'likni yutishini tushuntiring",
  },
  // 3-fayl: yashirin
  { xml: slideXml([shape("title", ["Yashirin slayd"]), shape("body", ["Ko'rinmasligi kerak"])], { hidden: true }) },
  // 4-fayl: sarlavha joy egasisiz + jadval
  {
    xml: slideXml([
      shape(null, ["Bosqichlar jadvali"]),
      table([
        ["Bosqich", "Joyi"],
        ["Yorug'lik", "Tilakoid"],
        ["Kalvin sikli", "Stroma"],
      ]),
    ]),
  },
];

// ------------------------------------ xmlLite ------------------------------------

test("xmlLite: entity'lar bir marta ochiladi va matn yig'iladi", () => {
  assert.equal(decodeEntities("a &amp;lt; b &#65;&#x42; &quot;q&quot;"), 'a &lt; b AB "q"');
  const root = parseXml('<r><a:t>Salom</a:t><x><a:t> dunyo</a:t></x></r>');
  assert.deepEqual(
    findAll(root, "a:t").map((el) => textContent(el)),
    ["Salom", " dunyo"],
  );
});

// --------------------------------- PPTX ajratish ---------------------------------

test("extractPptx: slayd tartibi, sarlavha, ro'yxat darajasi, izoh va jadval", async () => {
  const buffer = await makePptx(LESSON_DECK, { order: [2, 1, 3, 4] });
  const result = await extractPptx(buffer);

  assert.equal(result.unitType, "slide");
  // Yashirin slayd ham taqdimotdagi o'rnini saqlaydi — raqamlar PowerPoint'dagi bilan bir xil
  assert.equal(result.unitCount, 4);
  assert.deepEqual(
    result.units.map((u) => [u.n, u.title]),
    [
      [1, "Fotosintez nima?"],
      [2, "Fotosintez bosqichlari"],
      [4, "Bosqichlar jadvali"],
    ],
  );
  const [first, second, third] = result.units;
  assert.equal(first.text, "CO2 & H2O dan glyukoza hosil bo'ladi\nMa'ruzachi izohi: Xlorofill yorug'likni yutishini tushuntiring");
  assert.ok(!first.text.includes("2\n"), "slayd raqami joy egasi matnga qo'shilmaydi");
  assert.equal(second.text, "Yorug'lik bosqichi\n  - Tilakoidda boradi");
  assert.equal(third.text, "Jadval:\n  Bosqich | Joyi\n  Yorug'lik | Tilakoid\n  Kalvin sikli | Stroma");
  assert.ok(result.warnings.some((w) => w.includes("1 ta yashirin slayd")));
  assert.equal(result.textChars, result.units.reduce((s, u) => s + u.title.length + u.text.length, 0));
});

test("extractPptx: presentation.xml bo'lmasa yoki fayl buzilgan bo'lsa tushunarli xato", async () => {
  const notDeck = await makePptx(LESSON_DECK, { presentation: false });
  await assert.rejects(() => extractPptx(notDeck), (err) => err instanceof PptxError && /PowerPoint taqdimoti emas/.test(err.message));
  await assert.rejects(() => extractPptx(Buffer.from("PK\u0003\u0004 buzilgan")), PptxError);
});

test("extractPptx: matnsiz va rasmsiz taqdimot rad etiladi", async () => {
  const blank = await makePptx([{ xml: slideXml([]) }, { xml: slideXml([shape("sldNum", ["1"])]) }]);
  await assert.rejects(() => extractPptx(blank), /o'qiladigan matn topilmadi/);
});

// ------------------------------------- PDF -------------------------------------

test("inspectPdf: sahifalar soni, shifrlash va buzilgan fayllar", () => {
  const pdf = makePdf(["Birinchi sahifa", "Ikkinchi (sahifa)", "Uchinchi"]);
  assert.equal(looksLikePdf(pdf), true);
  assert.deepEqual(inspectPdf(pdf), { pageCount: 3, encrypted: false, warnings: [] });

  const encrypted = inspectPdf(makePdf(["x"], { extraTrailer: "/Encrypt 9 0 R " }));
  assert.equal(encrypted.encrypted, true);
  assert.equal(encrypted.warnings.length, 1);

  assert.throws(() => inspectPdf(pdf.subarray(0, Math.floor(pdf.length * 0.6))), (err) => err instanceof PdfError && /to'liq emas/.test(err.message));
  assert.throws(() => inspectPdf(Buffer.from("oddiy matn")), PdfError);
  const huge = Buffer.from(`%PDF-1.4\n1 0 obj << /Type /Pages /Kids [] /Count ${MAX_PDF_PAGES + 1} >> endobj\n%%EOF\n`, "latin1");
  assert.throws(() => inspectPdf(huge), /juda katta/);
});

// --------------------------------- Fayl qabul qilish ---------------------------------

async function intakeError(buffer, name) {
  try {
    await inspectMaterial(buffer, name);
  } catch (err) {
    assert.ok(err instanceof IntakeError, `IntakeError kutilgan edi: ${err}`);
    return err;
  }
  assert.fail("xato kutilgan edi");
}

test("inspectMaterial: qo'llab-quvvatlanmaydigan, bo'sh, katta va soxta fayllar", async () => {
  let err = await intakeError(Buffer.from("salom"), "dars.docx");
  assert.equal(err.code, "UNSUPPORTED_TYPE");
  assert.equal(err.status, 415);

  err = await intakeError(Buffer.alloc(0), "dars.pdf");
  assert.equal(err.code, "EMPTY_FILE");

  err = await intakeError(Buffer.alloc(MATERIAL_LIMITS.pdf + 1), "dars.pdf");
  assert.equal(err.code, "FILE_TOO_LARGE");
  assert.equal(err.status, 413);

  err = await intakeError(Buffer.from("Bu PDF emas. ".repeat(50)), "dars.pdf");
  assert.equal(err.code, "CORRUPTED_FILE");

  const pdf = makePdf(["a", "b"]);
  err = await intakeError(pdf.subarray(0, pdf.length - 30), "yarim.pdf");
  assert.equal(err.code, "CORRUPTED_FILE");
  assert.match(err.message, /to'liq emas/);

  // .pdf nomli PowerPoint (ZIP) — PDF sifatida qabul qilinmaydi
  err = await intakeError(await makePptx(LESSON_DECK), "aslida-pptx.pdf");
  assert.equal(err.code, "CORRUPTED_FILE");
});

test("inspectMaterial: PDF va noto'g'ri kengaytmali PPTX haqiqiy formati bo'yicha o'qiladi", async () => {
  const pdf = await inspectMaterial(makePdf(["a", "b", "c"]), "Fotosintez.pdf");
  assert.equal(pdf.kind, "pdf");
  assert.equal(pdf.unitType, "page");
  assert.equal(pdf.unitCount, 3);
  assert.match(pdf.sha256, /^[0-9a-f]{64}$/);

  const deck = await inspectMaterial(await makePptx(LESSON_DECK), "eski-nom.ppt");
  assert.equal(deck.kind, "pptx");
  assert.equal(deck.mimeType, "application/vnd.openxmlformats-officedocument.presentationml.presentation");
  assert.equal(deck.units.length, 3);
});

test("cleanFileName: yo'l, boshqaruv va taqiqlangan belgilar olib tashlanadi", () => {
  assert.equal(cleanFileName("../../etc/pa<ss>wd.pdf"), "pa ss wd.pdf");
  assert.equal(cleanFileName("C:\\Users\\x\\Dars 1.pptx"), "Dars 1.pptx");
  assert.equal(cleanFileName("a\u0000b\u0007c.pdf"), "a b c.pdf");
  assert.equal(cleanFileName("   "), "material");
  assert.ok(cleanFileName(`${"x".repeat(300)}.pdf`).length <= 160);
});

// ------------------------------------ Baholash ------------------------------------

test("computeScore: vaznli ball, misol mezoni yo'q bo'lsa vaznlar qayta taqsimlanadi", () => {
  assert.equal(Object.values(RUBRIC_WEIGHTS).reduce((a, b) => a + b, 0), 100);
  const all = (v) => ({ factual: v, understanding: v, completeness: v, examples: v, clarity: v });
  assert.equal(computeScore(all(10)), 100);
  assert.equal(computeScore(all(0)), 0);
  assert.equal(computeScore({ factual: 8, understanding: 6, completeness: 5, examples: 4, clarity: 10 }), 65);
  assert.equal(computeScore({ factual: 10, understanding: 10, completeness: 10, examples: null, clarity: 10 }), 100);
  // examples=null: (8*30 + 6*25 + 5*20 + 10*10) / 85 = 69.4
  assert.equal(computeScore({ factual: 8, understanding: 6, completeness: 5, examples: null, clarity: 10 }), 69);
  // Chegaradan tashqari va noto'g'ri qiymatlar
  assert.equal(computeScore({ factual: 15, understanding: -3, completeness: "x", examples: 10, clarity: 10 }), 55);
  assert.equal(computeScore(null), 0);
});

test("verdictFor: chegaralar", () => {
  assert.equal(verdictFor(80), "correct");
  assert.equal(verdictFor(79), "partial");
  assert.equal(verdictFor(50), "partial");
  assert.equal(verdictFor(49), "incorrect");
  assert.equal(verdictFor(95, false), "skipped");
});

const LESSON = {
  summary: "Fotosintez haqida",
  concepts: [
    { id: "c1", name: "Fotosintez", definition: "Yorug'likda glyukoza hosil bo'lishi", importance: "high", difficulty: "medium", sources: [] },
    { id: "c2", name: "Xlorofill", definition: "Yashil pigment", importance: "medium", difficulty: "easy", sources: [] },
    { id: "c3", name: "Kalvin sikli", definition: "Stromadagi bosqich", importance: "medium", difficulty: "hard", sources: [] },
  ],
  sections: [0, 1, 2].map((i) => ({
    id: `s${i + 1}`,
    title: `Bo'lim ${i + 1}`,
    objective: "",
    keyPoints: ["nuqta"],
    explanation: "Tushuntirish",
    steps: [],
    documentExamples: [],
    realLifeExample: "",
    analogy: "",
    checkQuestion: "",
    checkAnswer: "",
    conceptIds: [],
    sources: [{ materialId: "m1", material: 0, unit: i + 1 }],
    visual: { kind: "none", title: "", columns: [], items: [], formula: "" },
    imageIds: [],
  })),
  examQuestions: [1, 2, 3, 4, 5, 6].map((n) => ({
    id: `q${n}`,
    question: `Savol ${n}?`,
    type: "explanation",
    difficulty: "medium",
    conceptIds: n === 1 ? ["c1", "c2"] : n === 2 ? ["c1"] : [],
    expectedAnswer: `Javob ${n}`,
    keyPoints: [],
    requiresExample: false,
    hint: "",
    sources: [],
  })),
  images: [],
  warnings: [],
};

const evaluation = (questionId, score, verdict, scores) => ({ questionId, question: "", score, verdict, scores });

test("computeReportStats: faqat haqiqiy baholardan hisoblanadi", () => {
  const session = {
    lesson: LESSON,
    progress: { completedSections: [0, 1] },
    evaluations: [
      evaluation("q1", 90, "correct", { factual: 9, understanding: 9, completeness: 9, examples: null, clarity: 9 }),
      evaluation("q2", 60, "partial", { factual: 6, understanding: 7, completeness: 5, examples: 4, clarity: 6 }),
      evaluation("q3", 0, "skipped", { factual: 0, understanding: 0, completeness: 0, examples: 0, clarity: 0 }),
      evaluation("q99", 100, "correct", {}), // darsda yo'q savol — e'tiborsiz
    ],
  };
  const stats = computeReportStats(session);
  assert.equal(stats.overallScore, 50); // (90 + 60 + 0) / 3
  assert.equal(stats.answeredCount, 3);
  assert.equal(stats.questionCount, 5);
  // 150 / 5 savol = 30 → 2 (javob berilmagan q4, q5 — 0 ball)
  assert.deepEqual(stats.grade, { grade: 2, score: 30, answered: 3, total: 5, required: 3 });
  assert.deepEqual(stats.counts, { correct: 1, partial: 1, incorrect: 0, skipped: 1 });
  // Javob berilmagan savol mezon o'rtachalariga qo'shilmaydi; examples faqat q2 da bor
  assert.deepEqual(stats.criteria, { factual: 75, understanding: 80, completeness: 70, examples: 40, clarity: 75 });
  assert.deepEqual(stats.mastery, [
    { id: "c1", name: "Fotosintez", score: 75, answered: 2 },
    { id: "c2", name: "Xlorofill", score: 90, answered: 1 },
  ]);
  assert.equal(stats.sectionsCompleted, 2);
  assert.equal(stats.sectionCount, 3);
  assert.deepEqual(
    stats.questions.map((q) => [q.questionId, q.question]),
    [
      ["q1", "Savol 1?"],
      ["q2", "Savol 2?"],
      ["q3", "Savol 3?"],
    ],
  );

  const empty = computeReportStats({ lesson: LESSON, evaluations: [] });
  assert.equal(empty.overallScore, null);
  assert.equal(empty.grade.grade, null);
  assert.deepEqual(empty.mastery, []);
  assert.equal(empty.criteria.factual, null);
});

test("gradeForScore: 86/71/55 chegaralari", () => {
  assert.deepEqual(
    [100, 86, 85, 71, 70, 55, 54, 0].map(gradeForScore),
    [5, 5, 4, 4, 3, 3, 2, 2],
  );
  assert.equal(gradeForScore(null), null);
});

test("computeGrade: javobsiz savollar 0 ball, kam javobga baho yo'q", () => {
  // 5 savolning hammasiga javob
  assert.deepEqual(computeGrade([90, 90, 80, 90, 85], 5), { grade: 5, score: 87, answered: 5, total: 5, required: 3 });
  // 1 ta a'lo javob bilan chiqib ketish — "5" emas, baho yo'q
  assert.equal(computeGrade([100], 5).grade, null);
  assert.equal(computeGrade([100, 100], 5).grade, null);
  // 3 ta a'lo javob, 2 tasi javobsiz: 300/5 = 60 → 3
  assert.deepEqual(computeGrade([100, 100, 100], 5), { grade: 3, score: 60, answered: 3, total: 5, required: GRADE_MIN_ANSWERED });
  // "bilmayman" ham javob sifatida sanaladi (0 ball)
  assert.equal(computeGrade([0, 0, 0, 0, 0], 5).grade, 2);
  // Imtihonda 2 ta savol bo'lsa, ikkalasi yetarli
  assert.equal(computeGrade([80, 70], 2).grade, 4);
  assert.equal(computeGrade([], 5).grade, null);
  assert.equal(computeGrade([], 0).grade, null);
});

test("gradeOfReport: eski hisobotdan savol ballari bo'yicha tiklanadi", () => {
  assert.equal(gradeOfReport({ questionCount: 5, questions: [{ score: 100 }, { score: 90 }, { score: 80 }, { score: 70 }, { score: 70 }] }).grade, 4); // 410/5 = 82
  assert.equal(gradeOfReport({ grade: { grade: 5, score: 90 } }).grade, 5);
  assert.equal(gradeOfReport(null), null);
  assert.equal(gradeOfReport({}), null);
});

test("classExamPlan: bir savol ikki talabaga berilmaydi", () => {
  assert.deepEqual(classExamPlan(10), { students: 4, perStudent: 2, total: 8 });
  assert.deepEqual(classExamPlan(8), { students: 4, perStudent: 2, total: 8 });
  assert.deepEqual(classExamPlan(6), { students: 3, perStudent: 2, total: 6 });
  assert.deepEqual(classExamPlan(5), { students: 4, perStudent: 1, total: 4 });
  assert.deepEqual(classExamPlan(3), { students: 3, perStudent: 1, total: 3 });
  assert.deepEqual(classExamPlan(0), { students: 0, perStudent: 1, total: 0 });
  assert.equal(cleanStudentName("  Ali   <Valiyev> "), "Ali Valiyev");
});

test("computeReportStats (sinf): har bir talaba alohida baholanadi", () => {
  const lesson = {
    ...LESSON,
    examQuestions: Array.from({ length: 8 }, (_, i) => ({ ...LESSON.examQuestions[0], id: `q${i + 1}`, question: `Savol ${i + 1}?` })),
  };
  const ev = (id, name, score) => ({ ...evaluation(id, score, score >= 80 ? "correct" : "partial", {}), studentName: name });
  const stats = computeReportStats({
    audience: "class",
    lesson,
    evaluations: [ev("q1", "Ali", 90), ev("q2", "ali ", 85), ev("q3", "Zarina", 60), ev("q4", "Zarina", 70), ev("q5", "Bobur", 100)],
  });
  assert.equal(stats.grade, null, "sinfda umumiy baho yo'q");
  assert.deepEqual(stats.classPlan, { students: 4, perStudent: 2, total: 8 });
  assert.equal(stats.questionCount, 8);
  const byName = Object.fromEntries(stats.students.map((st) => [st.name, st]));
  assert.equal(byName.Ali.answered, 2, "ism katta-kichik harfga sezgir emas");
  assert.equal(byName.Ali.grade.grade, 5); // (90 + 85) / 2 = 88
  assert.equal(byName.Zarina.grade.grade, 3); // (60 + 70) / 2 = 65
  assert.equal(byName.Bobur.grade.grade, null, "2 savoldan biriga javob — baho yo'q");
  assert.equal(stats.questions[0].studentName, "Ali");
});

test("buildLiveConfig (sinf): register_student, past sezgirlik, auditoriya ko'rsatmasi", () => {
  const session = { title: "Fotosintez", level: "beginner", language: "uz", audience: "class", lesson: LESSON, progress: {}, evaluations: [] };
  const materials = [{ name: "a.pdf", unitType: "page", units: [{ n: 1, title: "Kirish", text: "Matn" }] }];
  const config = buildLiveConfig({ session, materials, messages: [] });
  assert.deepEqual(config.tools[0].functionDeclarations.map((t) => t.name), [...CLASS_TOOL_NAMES]);
  assert.equal(config.realtimeInputConfig.automaticActivityDetection.startOfSpeechSensitivity, "START_SENSITIVITY_LOW");
  const prompt = config.systemInstruction.parts[0].text;
  assert.ok(prompt.includes("WHOLE CLASS"));
  assert.ok(prompt.includes("register_student"));
  assert.ok(!prompt.includes("one-to-one"));

  const personal = buildLiveConfig({ session: { ...session, audience: "individual" }, materials, messages: [] });
  assert.ok(!personal.tools[0].functionDeclarations.some((t) => t.name === "register_student"));
  assert.ok(personal.systemInstruction.parts[0].text.includes("one-to-one"));
});

// --------------------------------- Dars rejasi normallashtirish ---------------------------------

const MATERIALS = [
  { _id: "mat-a", name: "a.pptx", unitType: "slide", unitCount: 5 },
  { _id: "mat-b", name: "b.pptx", unitType: "slide", unitCount: 3 },
];
const IMAGES = [
  { id: "m1-img1", imageId: "img1", materialIndex: 0, materialId: "mat-a", unit: 2 },
  { id: "m2-img1", imageId: "img1", materialIndex: 1, materialId: "mat-b", unit: 1 },
  { id: "m2-img2", imageId: "img2", materialIndex: 1, materialId: "mat-b", unit: 3 },
];
const question = (q, extra = {}) => ({ question: q, expectedAnswer: `${q} javobi`, type: "explanation", ...extra });

function rawPlan(overrides = {}) {
  return {
    summary: "  Qisqa   mazmun  ",
    concepts: [
      { id: "photo", name: "Fotosintez", definition: "ta'rif", importance: "high", difficulty: "hard", sources: [{ material: 1, unit: 2 }] },
      { id: "chl", name: "Xlorofill", importance: "nonsense", difficulty: "nonsense" },
      { name: "" },
    ],
    imageNotes: [
      { id: "m1-img1", description: "Logotip", relevant: false },
      { id: "m2-img1", description: "Barg sxemasi", relevant: true },
    ],
    sections: [
      {
        title: "Kirish",
        explanation: "Fotosintez — bu ...",
        conceptIds: ["photo", "Xlorofill", "yo'q"],
        sources: [
          { material: 1, unit: 2 },
          { material: 1, unit: 2 }, // takror
          { material: 2, unit: 9 }, // diapazondan tashqari
          { material: 3, unit: 1 }, // bunday material yo'q
          { material: 1, unit: 0 },
        ],
        imageIds: ["m1-img1", "m2-img1", "m9-img9"],
        visual: { kind: "comparison", title: "Jadval", columns: ["Bosqich"], items: [{ label: "A" }] },
      },
      { title: "", explanation: "sarlavhasiz — tashlanadi" },
      {
        title: "Formula",
        explanation: "Tenglama",
        visual: { kind: "formula", formula: "6CO2 + 6H2O -> C6H12O6 + 6O2" },
      },
    ],
    examQuestions: [
      question("Fotosintez nima?", { conceptIds: ["photo"], sources: [{ material: 2, unit: 3 }] }),
      question("fotosintez nima?"), // katta-kichik harfdan qat'i nazar takror
      { question: "Javobsiz savol" },
      question("Misol keltiring", { type: "example" }),
      question("Xlorofill vazifasi?", { difficulty: "hard" }),
    ],
    warnings: ["Ogohlantirish"],
    ...overrides,
  };
}

test("normalizeLessonPlan: identifikatorlar, manbalar, rasmlar va vizual sxemalar tekshiriladi", () => {
  const lesson = normalizeLessonPlan(rawPlan(), MATERIALS, IMAGES);

  assert.equal(lesson.summary, "Qisqa mazmun");
  assert.deepEqual(
    lesson.concepts.map((c) => [c.id, c.name, c.importance, c.difficulty]),
    [
      ["c1", "Fotosintez", "high", "hard"],
      ["c2", "Xlorofill", "medium", "medium"],
    ],
  );
  assert.deepEqual(lesson.concepts[0].sources, [{ materialId: "mat-a", material: 0, unit: 2 }]);

  assert.deepEqual(lesson.sections.map((s) => s.id), ["s1", "s2"]);
  const [intro, formula] = lesson.sections;
  assert.deepEqual(intro.conceptIds, ["c1", "c2"]);
  assert.deepEqual(intro.sources, [{ materialId: "mat-a", material: 0, unit: 2 }]);
  // Ahamiyatsiz deb belgilangan va mavjud bo'lmagan rasmlar tashlanadi
  assert.deepEqual(intro.imageIds, ["m2-img1"]);
  // 1 ustunli "taqqoslash" jadval bo'la olmaydi
  assert.equal(intro.visual.kind, "keyterms");
  assert.equal(formula.visual.kind, "formula");

  // Har xil materialdagi bir xil nomli rasmlar to'qnashmaydi
  assert.deepEqual(
    lesson.images.map((img) => [img.id, img.imageId, img.materialId, img.description]),
    [
      ["m2-img1", "img1", "mat-b", "Barg sxemasi"],
      ["m2-img2", "img2", "mat-b", ""],
    ],
  );

  assert.deepEqual(lesson.examQuestions.map((q) => [q.id, q.question]), [
    ["q1", "Fotosintez nima?"],
    ["q2", "Misol keltiring"],
    ["q3", "Xlorofill vazifasi?"],
  ]);
  assert.deepEqual(lesson.examQuestions[0].conceptIds, ["c1"]);
  assert.deepEqual(lesson.examQuestions[0].sources, [{ materialId: "mat-b", material: 1, unit: 3 }]);
  assert.equal(lesson.examQuestions[1].requiresExample, true);
  assert.equal(lesson.examQuestions[2].difficulty, "hard");
  assert.deepEqual(lesson.warnings, ["Ogohlantirish"]);
});

test("normalizeLessonPlan: bo'limsiz yoki savollari kam reja rad etiladi", () => {
  assert.throws(
    () => normalizeLessonPlan(rawPlan({ examQuestions: [question("Bitta?"), question("Ikkita?")] }), MATERIALS, IMAGES),
    (err) => err instanceof AnalysisError && err.status === 422,
  );
  assert.throws(() => normalizeLessonPlan(rawPlan({ sections: [] }), MATERIALS, IMAGES), AnalysisError);
  assert.throws(() => normalizeLessonPlan(null, MATERIALS, IMAGES), AnalysisError);
});

test("normalizeDigest: sahifalar diapazoni, takrorlar va tartib", () => {
  const digest = normalizeDigest(
    {
      totalPages: 4,
      pages: [
        { page: 3, title: "Uch", content: "uchinchi" },
        { page: 1, title: "Bir", content: "birinchi" },
        { page: 1, title: "Takror", content: "e'tiborsiz" },
        { page: 9, title: "Yo'q", content: "diapazondan tashqari" },
        { page: 2, title: "", content: "" },
        { page: "x", content: "raqam emas" },
      ],
    },
    10,
  );
  assert.equal(digest.unitCount, 4);
  assert.deepEqual(digest.units, [
    { n: 1, title: "Bir", text: "birinchi" },
    { n: 3, title: "Uch", text: "uchinchi" },
  ]);
  assert.equal(digest.textChars, "Bir".length + "birinchi".length + "Uch".length + "uchinchi".length);
  // totalPages noto'g'ri bo'lsa — PDF tekshiruvidagi sahifalar soni
  assert.equal(normalizeDigest({ totalPages: -1, pages: [] }, 7).unitCount, 7);
});

// ------------------------------------- Live prompt -------------------------------------

test("buildSourceExcerpt: manba belgilari va hajm chegarasi", () => {
  const materials = [
    { unitType: "page", units: [{ n: 1, title: "Kirish", text: "Fotosintez matni" }] },
    { unitType: "slide", units: [{ n: 3, title: "", text: "Slayd matni" }, { n: 4, title: "", text: "" }] },
  ];
  assert.equal(buildSourceExcerpt(materials), "[M1 p.1] Kirish\nFotosintez matni\n\n[M2 slide 3]\nSlayd matni");

  const long = [{ unitType: "page", units: Array.from({ length: 40 }, (_, i) => ({ n: i + 1, title: "", text: "x".repeat(2000) })) }];
  const excerpt = buildSourceExcerpt(long, 20_000);
  assert.ok(excerpt.length <= 20_000 * 1.05 + 200, `excerpt juda uzun: ${excerpt.length}`);
  assert.ok(excerpt.includes("…"), "uzun birliklar qisqartiriladi");
  assert.ok(excerpt.includes("[M1 p.1]"));
});

test("buildLiveConfig: faqat audio, vositalar, transkripsiya va davom ettirish", () => {
  const session = { title: "Fotosintez", level: "beginner", language: "uz", lesson: LESSON, progress: {}, evaluations: [] };
  const materials = [{ name: "a.pdf", unitType: "page", units: [{ n: 1, title: "Kirish", text: "Matn" }] }];
  const config = buildLiveConfig({ session, materials, messages: [], voice: "Kore", resumeHandle: "handle-1" });

  assert.deepEqual(config.responseModalities, ["AUDIO"]);
  assert.equal(config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, "Kore");
  assert.deepEqual(config.sessionResumption, { handle: "handle-1" });
  assert.ok(config.outputAudioTranscription);
  assert.ok(config.inputAudioTranscription);
  assert.deepEqual(
    config.tools[0].functionDeclarations.map((t) => t.name),
    [...LIVE_TOOL_NAMES],
  );
  for (const name of ["start_section", "end_lecture", "start_exam", "ask_exam_question", "finish_exam_question", "end_lesson"]) {
    assert.ok(LIVE_TOOL_NAMES.includes(name), name);
  }
  const endLecture = config.tools[0].functionDeclarations.find((t) => t.name === "end_lecture");
  assert.deepEqual(endLecture.parameters.properties.reason.enum, ["completed", "student_request"]);
  const prompt = config.systemInstruction.parts[0].text;
  assert.ok(prompt.includes("Fotosintez"));
  assert.ok(prompt.includes("Savol 1?"), "imtihon savollari ko'rsatmada bor");
  assert.ok(prompt.includes("[M1 p.1]"), "material matni ko'rsatmada bor");

  const fresh = buildLiveConfig({ session, materials, messages: [] });
  assert.deepEqual(fresh.sessionResumption, {});
  assert.equal(fresh.speechConfig.voiceConfig, undefined);
});

const lectureSection = (chars) => ({ ...LESSON.sections[0], explanation: "x".repeat(chars), keyPoints: [], steps: [] });

test("planLecture: ma'ruza 7-14 daqiqaga rejalanadi, bo'limlarga hajmiga qarab bo'linadi", () => {
  const short = planLecture({ sections: [lectureSection(100)] }, "beginner");
  assert.equal(short.minSeconds, LECTURE_MIN_SECONDS);
  assert.equal(short.maxSeconds, LECTURE_MAX_SECONDS);
  assert.equal(short.targetSeconds, 7 * 60, "kichik material ham kamida 7 daqiqalik ma'ruza");
  assert.ok(short.targetSeconds >= LECTURE_MIN_SECONDS + 60, "maqsad pastki chegaradan yuqorida");

  const huge = planLecture({ sections: Array.from({ length: 8 }, () => lectureSection(2400)) }, "intermediate");
  assert.equal(huge.targetSeconds, 14 * 60, "katta material ham 14 daqiqadan oshmaydi");
  assert.ok(huge.targetSeconds < LECTURE_MAX_SECONDS);

  const mixed = planLecture({ sections: [lectureSection(300), lectureSection(1800), lectureSection(900)] }, "intermediate");
  assert.equal(mixed.sectionSeconds.length, 3);
  assert.ok(mixed.sectionSeconds[1] > mixed.sectionSeconds[2] && mixed.sectionSeconds[2] > mixed.sectionSeconds[0], "kattaroq bo'limga ko'proq vaqt");
  const sum = mixed.sectionSeconds.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - mixed.targetSeconds) <= 3 * 15, `bo'limlar yig'indisi maqsadga yaqin: ${sum} / ${mixed.targetSeconds}`);
  assert.equal(mixed.targetSeconds % 30, 0);

  // Chegaraga tegmaydigan hajm (~12 daqiqa): daraja sur'atga ta'sir qiladi
  const pace = (level) => planLecture({ sections: [lectureSection(2000), lectureSection(2000), lectureSection(2000)] }, level).targetSeconds;
  assert.ok(pace("beginner") > pace("intermediate") && pace("intermediate") > pace("advanced"), "boshlang'ich daraja sekinroq");

  const empty = planLecture({ sections: [] }, "beginner");
  assert.equal(empty.targetSeconds, 7 * 60);
  assert.deepEqual(empty.sectionSeconds, []);
  assert.equal(formatClock(250), "4:10");
  assert.equal(formatClock(-3), "0:00");
});

test("buildSystemInstruction: avval to'liq ma'ruza, so'ng savol-javob; qaytgan o'quvchi uchun ma'ruza vaqti", () => {
  const materials = [{ name: "a.pdf", unitType: "page", units: [{ n: 1, title: "Kirish", text: "Matn" }] }];
  const base = { title: "Fotosintez", level: "beginner", language: "uz", lesson: LESSON, evaluations: [] };
  const target = planLecture(LESSON, "beginner").targetSeconds / 60;

  const first = buildSystemInstruction({ session: { ...base, progress: {} }, materials, messages: [] });
  assert.ok(first.includes("# PART 1 — THE LECTURE") && first.includes("# PART 2 — QUESTIONS AND ANSWERS"));
  assert.ok(first.indexOf("PART 1") < first.indexOf("PART 2"), "ma'ruza savol-javobdan oldin");
  assert.ok(first.includes("Never ask the student a question during the lecture"), "ma'ruzada javob kutilmaydi");
  assert.ok(first.includes("[HATIFY] CONTINUE"), "ilova ma'ruzani davom ettiradi");
  assert.ok(first.includes("call end_lecture"), "ma'ruza end_lecture bilan tugaydi");
  assert.ok(first.includes("Only end_lecture can end the lecture"), "ustoz ma'ruzani o'zicha tugatmaydi");
  assert.ok(first.includes("minimum m:ss"), "CONTINUE eng kam vaqtni ko'rsatadi");
  assert.ok(first.includes("Call ask_exam_question before EVERY exam question"), "har bir imtihon savoli ro'yxatga olinadi");
  assert.ok(first.includes("never say or write [HATIFY] yourself"), "ustoz ilova xabarlarini o'zi o'ylab topmaydi");
  assert.ok(!first.includes("no need to call end_lecture"), "QA xabarisiz ma'ruza end_lecture'siz tugamaydi");
  assert.ok(first.includes(`about ${target} minutes`), "rejalashtirilgan uzunlik ko'rsatmada");
  assert.ok(first.includes("at least 6 and at most 15 minutes"));
  assert.ok(/### Section 0 \(about [\d.]+ min\)/.test(first), "bo'lim vaqti ko'rsatmada");
  assert.ok(first.includes("This is the first meeting") && first.includes("Do not ask the student anything yet"));
  assert.ok(!first.includes("ask ONE short warm-up question"), "eski 'avval savol' oqimi yo'q");

  const midLecture = buildSystemInstruction({
    session: { ...base, startedAt: new Date(), progress: { phase: "teaching", sectionIndex: 1, completedSections: [0], lectureSeconds: 250 } },
    materials,
    messages: [{ role: "tutor", text: "Avvalgi gap" }],
  });
  assert.ok(midLecture.includes("you are in PART 1 (the lecture)"));
  assert.ok(midLecture.includes("Lecture time so far: 4:10"));
  assert.ok(midLecture.includes("do not wait for an answer"));
  assert.ok(midLecture.includes("call start_section(1) first"));
  assert.ok(midLecture.includes("Teacher: Avvalgi gap"));

  const inQa = buildSystemInstruction({
    session: {
      ...base,
      startedAt: new Date(),
      progress: { phase: "exam", lectureSeconds: 600 },
      evaluations: [{ questionId: "q2", score: 80 }],
    },
    materials,
    messages: [],
  });
  assert.ok(inQa.includes("The lecture is already finished"));
  assert.ok(inQa.includes("q2 (score 80/100)"));
});

// ------------------------------------- Gemini xatolari -------------------------------------

test("isTransientError: tarmoq uzilishi qayta urinadi, o'z vaqt chegaramiz va 4xx — yo'q", async () => {
  const { isNetworkError, isTransientError } = await import("../../utils/geminiHelpers.js");
  const socketClosed = Object.assign(new TypeError("fetch failed"), { cause: { code: "UND_ERR_SOCKET", message: "other side closed" } });
  assert.equal(isNetworkError(socketClosed), true);
  assert.equal(isTransientError(socketClosed), true);
  assert.equal(isTransientError(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } })), true);
  assert.equal(isTransientError(Object.assign(new Error("This operation was aborted"), { name: "AbortError" })), false);
  assert.equal(isTransientError(Object.assign(new Error("Bad request"), { status: 400 })), false);
  assert.equal(isTransientError({ status: 503, message: "UNAVAILABLE" }), true);
});

test("generateContentWithRetry: band modelni kutib qayta uradi, so'ng zaxira modelga o'tadi", async () => {
  const { generateContentWithRetry } = await import("../../utils/geminiHelpers.js");
  const { env } = await import("../../config/env.js");
  const calls = [];
  const fail = (status) => Object.assign(new Error(status === 503 ? "UNAVAILABLE: high demand" : "bad request"), { status });
  const fakeAi = (plan) => ({
    models: {
      generateContent: async (params) => {
        calls.push(params.model);
        const next = plan.shift();
        if (next instanceof Error) throw next;
        return { text: next };
      },
    },
  });
  const primary = { model: env.geminiModel };

  let r = await generateContentWithRetry(fakeAi([fail(503), fail(503), "ok"]), primary, 3, { baseDelayMs: 1 });
  assert.equal(r.text, "ok");
  assert.deepEqual(calls, [env.geminiModel, env.geminiModel, env.geminiModel]);

  if (env.geminiFallbackModel && env.geminiFallbackModel !== env.geminiModel) {
    calls.length = 0;
    r = await generateContentWithRetry(fakeAi([fail(503), fail(503), fail(503), "zaxira"]), primary, 2, { baseDelayMs: 1 });
    assert.equal(r.text, "zaxira");
    assert.deepEqual(calls, [env.geminiModel, env.geminiModel, env.geminiFallbackModel, env.geminiFallbackModel]);
  }

  calls.length = 0;
  await assert.rejects(() => generateContentWithRetry(fakeAi([fail(400), "hech qachon"]), primary, 3, { baseDelayMs: 1 }), /bad request/);
  assert.equal(calls.length, 1, "4xx xato qayta urinilmaydi");
});
