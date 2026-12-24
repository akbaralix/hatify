/**
 * Aloqa tiklangach ustozga beriladigan izoh: o'quvchi eshitgan oxirgi gap va javobsiz qolgan savol.
 * Serverdagi suhbat nusxasi (resumption handle) uzilgan navbatdan oldingi bo'lishi mumkin — shu izohsiz
 * ustoz qayerda to'xtaganini aniq bilmaydi. Yangi qatorsiz va qo'shtirnoqsiz: matn iqtibos ichida turadi.
 */

const TUTOR_TAIL = 260;
const STUDENT_TAIL = 400;

function quote(text, max) {
  const clean = String(text || "")
    .replace(/["“”\s]+/g, " ")
    .replace(/\s*…\s*$/, "")
    .trim();
  if (clean.length <= max) return clean;
  const tail = clean.slice(-max);
  return tail.slice(tail.indexOf(" ") + 1);
}

/**
 * @param {object} opts
 * @param {Array<{ role: string, text: string, interrupted?: boolean, history?: boolean }>} opts.lines
 * @param {boolean} opts.exam  savol-javob qismi
 * @param {string} [opts.questionId]  ekrandagi savol
 * @param {string[]} [opts.evaluatedIds]  baholanib bo'lgan savollar
 */
export function buildResumeNote({ lines, exam, questionId = "", evaluatedIds = [] }) {
  const said = lines.filter((l) => !l.history);
  const tutorAt = said.map((l) => l.role).lastIndexOf("tutor");
  const tutor = said[tutorAt];
  const student = said
    .slice(tutorAt + 1)
    .filter((l) => l.role === "student")
    .map((l) => l.text)
    .join(" ");

  const parts = ["the internet connection was lost for a while and is back now."];
  const heard = quote(tutor?.text, TUTOR_TAIL);
  if (heard) {
    parts.push(`The last words the student heard from you: "${heard}".`);
    if (tutor.interrupted) parts.push("You were cut off there: say that last sentence again from its beginning and go on from exactly that point.");
    else if (exam) parts.push("Go on from exactly that point; if you were waiting for an answer, ask for it again in one short sentence.");
    else parts.push("You had finished that thought: go on with what comes right after it.");
  }
  const unanswered = quote(student, STUDENT_TAIL);
  if (unanswered) parts.push(`After that the student said, and you have not replied yet: "${unanswered}". Reply to it first.`);
  if (exam && evaluatedIds.length) parts.push(`Exam questions already evaluated (do not ask them again): ${evaluatedIds.join(", ")}.`);
  if (exam && questionId && !evaluatedIds.includes(questionId)) parts.push(`The question on screen now, not evaluated yet: ${questionId}.`);
  parts.push("Begin with a phrase of two or three words such as \"let's continue\" in the lesson language. Do not greet again and do not start the lesson or the section over.");
  return parts.join(" ");
}
