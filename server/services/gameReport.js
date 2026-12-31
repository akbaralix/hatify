import JSZip from "jszip";

/** Tugagan jonli o'yinning o'qituvchi uchun hisoboti. Sof funksiyalar — testlanadi. */

const percent = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);

/** O'yin erta tugatilgan bo'lsa faqat o'ynalgan savollar hisoblanadi. */
function countPlayedQuestions(session, total) {
  let last = Number.isInteger(session.currentQuestion) ? session.currentQuestion : -1;
  for (const player of session.players || []) {
    for (const answer of player.answers || []) last = Math.max(last, answer.questionIndex);
  }
  return Math.min(total, last + 1);
}

export function buildGameReport(session) {
  const quiz = session.quizSnapshot || {};
  const allQuestions = Array.isArray(quiz.questions) ? quiz.questions : [];
  const questions = allQuestions.slice(0, countPlayedQuestions(session, allQuestions.length));

  const sorted = [...(session.players || [])].sort((a, b) => (b.score || 0) - (a.score || 0));
  let rank = 0;
  const players = sorted.map((p, i) => {
    if (i === 0 || (sorted[i - 1].score || 0) !== (p.score || 0)) rank = i + 1;
    const byQuestion = new Map((p.answers || []).map((a) => [a.questionIndex, a]));
    // Har savolga: { chosenIndex, isCorrect } yoki javob bermagan bo'lsa null
    const answers = questions.map((_, q) => {
      const answer = byQuestion.get(q);
      return answer ? { chosenIndex: answer.chosenIndex, isCorrect: Boolean(answer.isCorrect) } : null;
    });
    const correct = answers.filter((a) => a?.isCorrect).length;
    const wrong = answers.filter((a) => a && !a.isCorrect).length;
    return {
      rank,
      name: p.name,
      score: p.score || 0,
      correct,
      wrong,
      unanswered: questions.length - correct - wrong,
      accuracy: percent(correct, questions.length),
      answers,
    };
  });

  const questionStats = questions.map((question, q) => {
    const answers = players.map((p) => p.answers[q]);
    const correct = answers.filter((a) => a?.isCorrect).length;
    const wrong = answers.filter((a) => a && !a.isCorrect).length;
    const options = question.options || [];
    return {
      text: question.text || "",
      image: question.image,
      options,
      correctIndex: question.correctIndex,
      optionCounts: options.map((_, o) => answers.filter((a) => a?.chosenIndex === o).length),
      correct,
      wrong,
      unanswered: players.length - correct - wrong,
      accuracy: percent(correct, players.length),
    };
  });

  return {
    id: String(session._id),
    title: quiz.title || "Viktorina",
    playedAt: session.startedAt || session.createdAt || null,
    totalQuestions: allQuestions.length,
    accuracy: percent(
      players.reduce((sum, p) => sum + p.correct, 0),
      players.length * questions.length,
    ),
    players,
    questions: questionStats,
  };
}

// ================================ Excel (.xlsx) ================================

const escapeXml = (value) =>
  String(value)
    // oxlint-disable-next-line no-control-regex -- XML 1.0 da taqiqlangan belgilar Excel faylini buzadi
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/** 0 → "A", 26 → "AA" */
function columnName(index) {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

/** Matn doim "inlineStr" bo'ladi: "=..." bilan boshlangan ism Excel'da formula bo'lib ishlamaydi. */
function sheetXml(rows, widths) {
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const body = rows
    .map((cells, r) => {
      const style = r === 0 ? ' s="1"' : "";
      const xml = cells
        .map((value, c) => {
          const ref = `${columnName(c)}${r + 1}`;
          return typeof value === "number"
            ? `<c r="${ref}"${style}><v>${value}</v></c>`
            : `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value ?? "")}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${xml}</row>`;
    })
    .join("");
  return (
    `${XML_HEAD}<worksheet xmlns="${MAIN_NS}"><sheetViews><sheetView workbookViewId="0">` +
    `<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${cols}</cols><sheetData>${body}</sheetData></worksheet>`
  );
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships";
const SHEET_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

const STYLES_XML =
  `${XML_HEAD}<styleSheet xmlns="${MAIN_NS}">` +
  `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
  `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
  `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`;

const answerMark = (answer) => (!answer ? "–" : answer.isCorrect ? "✓" : "✗");

function playerRows(report) {
  return [
    ["O'rin", "Ism", "Ball", "To'g'ri", "Xato", "Javobsiz", "Natija, %", ...report.questions.map((_, i) => `S${i + 1}`)],
    ...report.players.map((p) => [
      p.rank,
      p.name,
      p.score,
      p.correct,
      p.wrong,
      p.unanswered,
      p.accuracy,
      ...p.answers.map(answerMark),
    ]),
  ];
}

function questionRows(report) {
  return [
    ["№", "Savol", "To'g'ri javob", "To'g'ri", "Xato", "Javobsiz", "Natija, %"],
    ...report.questions.map((q, i) => [
      i + 1,
      q.text,
      q.options[q.correctIndex] ?? "",
      q.correct,
      q.wrong,
      q.unanswered,
      q.accuracy,
    ]),
  ];
}

/** Ikki varaqli Excel: o'quvchilar (har savolga ✓/✗/–) va savollar. */
export async function buildReportWorkbook(report) {
  const sheets = [
    ["O'quvchilar", sheetXml(playerRows(report), [7, 28, 9, 9, 8, 10, 11, ...report.questions.map(() => 5)])],
    ["Savollar", sheetXml(questionRows(report), [5, 60, 32, 9, 8, 10, 11])],
  ];
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="${SHEET_TYPE}.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="${SHEET_TYPE}.styles+xml"/>` +
      sheets
        .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${SHEET_TYPE}.worksheet+xml"/>`)
        .join("") +
      `</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `${XML_HEAD}<Relationships xmlns="${PKG_REL_NS}"><Relationship Id="rId1" Type="${REL_NS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  zip.file(
    "xl/workbook.xml",
    `${XML_HEAD}<workbook xmlns="${MAIN_NS}" xmlns:r="${REL_NS}"><sheets>` +
      sheets.map(([name], i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
      `</sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `${XML_HEAD}<Relationships xmlns="${PKG_REL_NS}">` +
      sheets
        .map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL_NS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join("") +
      `<Relationship Id="rId${sheets.length + 1}" Type="${REL_NS}/styles" Target="styles.xml"/></Relationships>`,
  );
  zip.file("xl/styles.xml", STYLES_XML);
  sheets.forEach(([, xml], i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, xml));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
