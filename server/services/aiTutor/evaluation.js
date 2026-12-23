import { Type } from "@google/genai";
import { env } from "../../config/env.js";
import { createGeminiClient } from "../../utils/geminiClient.js";
import {
  GEMINI_NOT_CONFIGURED_ERROR,
  formatGeminiError,
  generateContentWithRetry,
  stripJsonCodeFence,
} from "../../utils/geminiHelpers.js";
import { LANGUAGE_INFO, UZBEK_STYLE_GUIDE } from "./lessonAnalysis.js";
import { EXAM_QUESTION_TARGET } from "./livePrompt.js";
import { computeGrade } from "./grading.js";
import { classExamPlan, isClassSession, studentKey } from "./classroom.js";

/**
 * Og'zaki imtihon javoblarini baholash va yakuniy hisobot.
 *
 * Baho kalit so'zlar mosligiga emas, ma'noga qarab qo'yiladi: Gemini javobni namunaviy javob,
 * asosiy nuqtalar va material bilan solishtirib, 5 mezon bo'yicha 0-10 ball beradi. Yakuniy
 * 0-100 ball serverda shaffof formula bilan hisoblanadi (model "chiroyli raqam" o'ylab topmaydi).
 */

export class EvaluationError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

export const RUBRIC_WEIGHTS = Object.freeze({
  factual: 30,
  understanding: 25,
  completeness: 20,
  examples: 15,
  clarity: 10,
});

const EVAL_TIMEOUT_MS = 25 * 1000;
const REPORT_TIMEOUT_MS = 60 * 1000;

const score10 = { type: Type.INTEGER, description: "0-10" };
const strList = (description) => ({ type: Type.ARRAY, items: { type: Type.STRING }, description });
const obj = (properties, required = Object.keys(properties)) => ({
  type: Type.OBJECT,
  properties,
  required,
  propertyOrdering: Object.keys(properties),
});

const EVALUATION_SCHEMA = obj({
  attempted: {
    type: Type.BOOLEAN,
    description:
      "false ONLY if there is no answer at all (silence, just 'I don't know', refusal, completely unrelated talk). Any attempt, even a wrong guess, is true.",
  },
  scores: obj({
    factual: score10,
    understanding: score10,
    completeness: score10,
    examples: { type: Type.INTEGER, nullable: true, description: "0-10, or null when the question does not call for an example and none was given" },
    clarity: score10,
  }),
  correctPoints: strList("What the student got right (short items)"),
  missingPoints: strList("Important things that were missing or wrong (short items)"),
  improvements: strList("How the answer could be explained better (short items)"),
  betterExample: { type: Type.STRING, description: "A better example if one is needed, otherwise empty" },
  recommendation: { type: Type.STRING, description: "One short, constructive recommendation" },
  feedback: { type: Type.STRING, description: "2-3 encouraging sentences addressed to the student" },
});

const REPORT_SCHEMA = obj({
  summary: { type: Type.STRING, description: "3-4 sentences on how the lesson went, addressed to the student" },
  topicsUnderstood: strList("Topics the student clearly understands"),
  topicsToImprove: strList("Topics that need more work"),
  strongestAnswers: strList("What was strongest in the student's answers"),
  importantMistakes: strList("The most important mistakes or misconceptions"),
  recommendations: strList("3-5 personalised, practical recommendations"),
  reviewTopics: strList("Specific topics or material pages to review"),
});

const clean = (value, max) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
const cleanList = (list, maxItems, maxLen) =>
  (Array.isArray(list) ? list : []).map((x) => clean(x, maxLen)).filter(Boolean).slice(0, maxItems);
const clamp10 = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(10, Math.round(n))) : 0;
};

/** Mezonlar (0-10) bo'yicha vaznli 0-100 ball. examples null bo'lsa — vaznlar qayta taqsimlanadi. */
export function computeScore(scores) {
  let total = 0;
  let weight = 0;
  for (const [key, w] of Object.entries(RUBRIC_WEIGHTS)) {
    const value = scores?.[key];
    if (key === "examples" && (value === null || value === undefined)) continue;
    total += (clamp10(value) / 10) * w;
    weight += w;
  }
  return weight ? Math.round((total / weight) * 100) : 0;
}

export function verdictFor(score, attempted = true) {
  if (!attempted) return "skipped";
  if (score >= 80) return "correct";
  if (score >= 50) return "partial";
  return "incorrect";
}

function parseJson(response) {
  const raw = stripJsonCodeFence(String(response?.text || "").trim());
  try {
    return JSON.parse(raw);
  } catch {
    throw new EvaluationError("AI baholash javobini o'qib bo'lmadi. Qayta urinib ko'ring.", 502);
  }
}

function languageNote(language) {
  const info = LANGUAGE_INFO[language] || LANGUAGE_INFO.uz;
  return `Write every text field in ${info.name}.${language === "uz" ? ` ${UZBEK_STYLE_GUIDE}` : ""}`;
}

function sourceExcerptFor(question, materials) {
  const parts = [];
  for (const ref of question.sources || []) {
    const material = materials[ref.material];
    const unit = material?.units?.find((u) => u.n === ref.unit);
    if (unit) parts.push(`[${material.name}, ${ref.unit}] ${unit.title ? `${unit.title}: ` : ""}${String(unit.text).slice(0, 1500)}`);
  }
  return parts.join("\n").slice(0, 4000);
}

/**
 * @param {object} args
 * @param {object} args.session  { level, language, lesson }
 * @param {object} args.question  lesson.examQuestions[i]
 * @param {Array} args.materials  units bilan (manba parchasi uchun)
 * @param {string} args.answerText  o'quvchi javobi (nutqdan matnga yoki yozma)
 * @param {string} [args.liveSummary]  ovozli ustozning javob haqidagi qisqa xulosasi
 * @param {string} [args.liveVerdict]
 */
export async function evaluateAnswer({ session, question, materials, answerText, liveSummary, liveVerdict }) {
  const answer = clean(answerText, 4000);
  const summary = clean(liveSummary, 1000);
  const base = {
    questionId: question.id,
    question: question.question,
    answerText: answer,
    liveVerdict: clean(liveVerdict, 20),
    liveSummary: summary,
    evaluatedAt: new Date(),
  };

  // Javob umuman yo'q — AI chaqirmasdan "o'tkazib yuborildi"
  if (!answer && !summary) {
    return {
      ...base,
      scores: { factual: 0, understanding: 0, completeness: 0, examples: null, clarity: 0 },
      score: 0,
      verdict: "skipped",
      correctPoints: [],
      missingPoints: question.keyPoints.slice(0, 4),
      improvements: [],
      betterExample: "",
      recommendation: "",
      feedback: "",
    };
  }

  const ai = createGeminiClient();
  if (!ai) throw new EvaluationError(GEMINI_NOT_CONFIGURED_ERROR, 503);

  const prompt = `You are a fair, kind and rigorous examiner evaluating ONE spoken answer in an oral exam.

Student level: ${session.level}. Judge what is reasonable for this level.
Question (${question.type}, ${question.difficulty}): ${question.question}
Reference answer (from the lesson material): ${question.expectedAnswer}
A good answer must contain: ${question.keyPoints.join(" | ") || "—"}
Example required: ${question.requiresExample ? "yes" : "no"}
Relevant lesson material:
${sourceExcerptFor(question, materials) || "(see the reference answer)"}

Student's answer (automatic speech-to-text; it may contain recognition errors, missing punctuation or broken words, so judge the intended meaning):
"""${answer || "(no transcript)"}"""
${summary ? `The voice teacher's note on what the student said: "${summary}"` : ""}

How to evaluate:
- Evaluate MEANING and understanding, not keyword overlap. Accept correct ideas expressed in other words, other languages or with everyday vocabulary.
- Do not reward keywords used without understanding: a jumble or list of terms that does not state relationships, causes or a process shows little understanding, so understanding, completeness and clarity must be low (0-3) and factual can be at most 4.
- A wrong guess is still an attempt: score it low, explain kindly what is correct.
- Calibrate every criterion the same way for every student: 10 = fully correct and complete for this level; 7-8 = correct with small gaps; 5-6 = about half right; 3-4 = mostly wrong or very thin; 1-2 = only a trace of a correct idea; 0 = nothing correct. Do not inflate scores to be kind (kindness belongs in the feedback text) and do not punish nervous or informal wording.
- Score each criterion 0-10: factual (correctness, no false claims), understanding (grasps the why/how), completeness (covers the key points), examples (quality and relevance of examples; null if not required and none given), clarity (clear and logical; do not penalise speech-recognition artefacts or accent).
- If the student asked for a hint or the teacher helped, still evaluate what the student finally showed.
- Base every judgement only on the reference answer and the material; do not invent requirements.
- Feedback must be specific, constructive and encouraging. Address the student directly ("siz").
${languageNote(session.language)}`;

  try {
    const response = await generateContentWithRetry(ai, {
      model: env.geminiModel,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: EVALUATION_SCHEMA,
        temperature: 0.2,
        maxOutputTokens: 4096,
        thinkingConfig: { thinkingLevel: "LOW" },
        httpOptions: { timeout: EVAL_TIMEOUT_MS },
      },
    });
    const raw = parseJson(response);
    const scores = {
      factual: clamp10(raw?.scores?.factual),
      understanding: clamp10(raw?.scores?.understanding),
      completeness: clamp10(raw?.scores?.completeness),
      examples:
        raw?.scores?.examples === null || raw?.scores?.examples === undefined
          ? question.requiresExample
            ? 0
            : null
          : clamp10(raw.scores.examples),
      clarity: clamp10(raw?.scores?.clarity),
    };
    const attempted = raw?.attempted !== false;
    const score = attempted ? computeScore(scores) : 0;
    return {
      ...base,
      scores,
      score,
      verdict: verdictFor(score, attempted),
      correctPoints: cleanList(raw?.correctPoints, 5, 240),
      missingPoints: cleanList(raw?.missingPoints, 5, 240),
      improvements: cleanList(raw?.improvements, 4, 240),
      betterExample: clean(raw?.betterExample, 500),
      recommendation: clean(raw?.recommendation, 300),
      feedback: clean(raw?.feedback, 600),
    };
  } catch (err) {
    if (err instanceof EvaluationError) throw err;
    const { status, error } = formatGeminiError(err, "Javobni baholab bo'lmadi. Qayta urinib ko'ring.");
    console.error("AI Tutor baholash xatosi:", err?.status, String(err?.message || err).slice(0, 200));
    throw new EvaluationError(error, status);
  }
}

// ------------------------------- Yakuniy hisobot -------------------------------

function conceptMastery(lesson, evaluations) {
  const byConcept = new Map();
  const questionById = new Map(lesson.examQuestions.map((q) => [q.id, q]));
  for (const e of evaluations) {
    const q = questionById.get(e.questionId);
    for (const cid of q?.conceptIds || []) {
      const list = byConcept.get(cid) || [];
      list.push(e.score);
      byConcept.set(cid, list);
    }
  }
  return lesson.concepts
    .map((c) => {
      const scores = byConcept.get(c.id) || [];
      return {
        id: c.id,
        name: c.name,
        score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
        answered: scores.length,
      };
    })
    .filter((c) => c.answered > 0);
}

/**
 * Sinf rejimi: har bir talabaning natijasi. Baho o'sha talabaga berilgan savollar soni bo'yicha
 * (rejadagi perStudent) — javobsiz qolgani 0 ball; yetarli javob bo'lmasa baho qo'yilmaydi.
 */
function studentResults(answered, perStudent) {
  const byStudent = new Map();
  for (const e of answered) {
    const name = String(e.studentName || "").trim() || "Ismi aytilmagan talaba";
    const key = studentKey(name);
    const entry = byStudent.get(key) || { name, evaluations: [] };
    entry.evaluations.push(e);
    byStudent.set(key, entry);
  }
  return [...byStudent.values()].map(({ name, evaluations }) => ({
    name,
    answered: evaluations.length,
    questionIds: evaluations.map((e) => e.questionId),
    grade: computeGrade(
      evaluations.map((e) => e.score),
      perStudent,
    ),
  }));
}

/** Hisobotning raqamli qismi — faqat haqiqiy baholardan hisoblanadi. */
export function computeReportStats(session) {
  const lesson = session.lesson;
  const evaluations = session.evaluations || [];
  const questionById = new Map(lesson.examQuestions.map((q) => [q.id, q]));
  const answered = evaluations.filter((e) => questionById.has(e.questionId));
  const overallScore = answered.length
    ? Math.round(answered.reduce((sum, e) => sum + e.score, 0) / answered.length)
    : null;
  const counts = { correct: 0, partial: 0, incorrect: 0, skipped: 0 };
  for (const e of answered) counts[e.verdict] = (counts[e.verdict] || 0) + 1;
  const criteria = {};
  for (const key of Object.keys(RUBRIC_WEIGHTS)) {
    const values = answered
      .filter((e) => e.verdict !== "skipped")
      .map((e) => e.scores?.[key])
      .filter((v) => v !== null && v !== undefined);
    criteria[key] = values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) : null;
  }
  const progress = session.progress || {};
  const isClass = isClassSession(session);
  const plan = classExamPlan(lesson.examQuestions.length);
  const questionCount = isClass ? plan.total : Math.min(lesson.examQuestions.length, EXAM_QUESTION_TARGET);
  return {
    audience: isClass ? "class" : "individual",
    overallScore,
    // 5 ballik baho: javobsiz savollar 0 ball, kamida 3 ta javob kerak (grading.js).
    // Sinfda umumiy baho yo'q — har bir talaba alohida baholanadi.
    grade: isClass
      ? null
      : computeGrade(
          answered.map((e) => e.score),
          questionCount,
        ),
    ...(isClass ? { classPlan: plan, students: studentResults(answered, plan.perStudent) } : {}),
    answeredCount: answered.length,
    questionCount,
    counts,
    criteria,
    mastery: conceptMastery(lesson, answered),
    sectionsCompleted: (progress.completedSections || []).length,
    sectionCount: lesson.sections.length,
    lectureSeconds: Math.max(0, Math.round(Number(progress.lectureSeconds) || 0)),
    questions: answered.map((e) => ({
      questionId: e.questionId,
      question: e.question || questionById.get(e.questionId)?.question || "",
      studentName: e.studentName || "",
      score: e.score,
      verdict: e.verdict,
    })),
  };
}

/**
 * Yakuniy hisobot: raqamlar serverda hisoblanadi, sharh va tavsiyalar Gemini'da yoziladi.
 * Sharh yozilmasa (AI xatosi) — hisobot raqamlar va baholardagi aniq ma'lumotlar bilan qaytadi.
 */
export async function buildReport({ session }) {
  const stats = computeReportStats(session);
  const lesson = session.lesson;
  const evaluations = (session.evaluations || []).filter((e) =>
    lesson.examQuestions.some((q) => q.id === e.questionId),
  );

  const strong = [...evaluations].filter((e) => e.score >= 70).sort((a, b) => b.score - a.score);
  const weak = [...evaluations].filter((e) => e.score < 60).sort((a, b) => a.score - b.score);
  const fallback = {
    summary: "",
    topicsUnderstood: stats.mastery.filter((c) => c.score >= 75).map((c) => c.name),
    topicsToImprove: stats.mastery.filter((c) => c.score < 60).map((c) => c.name),
    strongestAnswers: strong.slice(0, 3).map((e) => e.question),
    importantMistakes: weak.flatMap((e) => e.missingPoints.slice(0, 2)).slice(0, 5),
    recommendations: [...new Set(evaluations.map((e) => e.recommendation).filter(Boolean))].slice(0, 5),
    reviewTopics: weak
      .map((e) => lesson.examQuestions.find((q) => q.id === e.questionId))
      .flatMap((q) => q?.conceptIds || [])
      .map((cid) => lesson.concepts.find((c) => c.id === cid)?.name)
      .filter(Boolean)
      .filter((v, i, a) => a.indexOf(v) === i)
      .slice(0, 6),
  };

  const ai = createGeminiClient();
  const isClass = stats.audience === "class";
  let narrative = null;
  if (ai) {
    const evalText = evaluations.length
      ? evaluations
          .map(
            (e) =>
              `- ${isClass ? `[${e.studentName || "?"}] ` : ""}${e.question} → ${e.score}/100 (${e.verdict}). Correct: ${e.correctPoints.join("; ") || "—"}. Missing: ${e.missingPoints.join("; ") || "—"}.`,
          )
          .join("\n")
      : "(the student did not take the oral exam)";
    const masteryText = stats.mastery.map((c) => `${c.name}: ${c.score}/100`).join("; ") || "—";
    const prompt = `Write the final report of a ${isClass ? "voice lesson given to a whole class" : "personal voice lesson for the student"}.

Lesson: "${session.title}" (level: ${session.level}). Summary: ${lesson.summary}
Sections completed: ${stats.sectionsCompleted} of ${stats.sectionCount}: ${lesson.sections.map((s) => s.title).join("; ")}
Lecture listened to: about ${Math.round(stats.lectureSeconds / 60)} minutes
Key concepts: ${lesson.concepts.map((c) => c.name).join("; ")}
Oral exam results (average of answered questions ${stats.overallScore ?? "—"}/100; answered ${stats.answeredCount} of ${stats.questionCount}):
${evalText}
Concept mastery: ${masteryText}
${
  isClass
    ? `This was a CLASS lesson: the teacher ran it for the whole class, and ${stats.students.length} students answered at the microphone. Grades (5-point school scale, computed by the app and fixed; ${stats.classPlan.perStudent} question(s) per student, unanswered = 0): ${
        stats.students.map((st) => `${st.name}: ${st.grade.grade ?? "no grade (too few answers)"}`).join("; ") || "nobody answered"
      }. Write the report for the TEACHER about the class ("talabalar", "sinf"), not to one student: the summary describes how the class did and may mention students by name with their grade; recommendations are for the teacher's next lessons with this class.`
    : stats.grade.grade
    ? `Final grade on the 5-point school scale: ${stats.grade.grade} (${stats.grade.score}/100 over all ${stats.grade.total} exam questions; unanswered questions count as 0). The grade is fixed: mention it once in the summary, honestly and consistently, and never suggest a different grade.`
    : `No grade was given: at least ${stats.grade.required} exam questions must be answered for a fair grade. Say so kindly and encourage the student to retake the lesson's exam.`
}

Rules: base everything ONLY on these results; do not invent results. If the exam was not taken, say so and recommend taking it. Be specific, warm and encouraging; ${isClass ? "address the teacher politely (\"siz\") and speak about the class" : "address the student directly (\"siz\")"}. Recommendations must be practical (what to review, how to practise). Every list holds only real items: if there were no important mistakes (or nothing to improve), return an EMPTY list instead of a sentence like "no mistakes".
${languageNote(session.language)}`;
    try {
      const response = await generateContentWithRetry(ai, {
        model: env.geminiModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: REPORT_SCHEMA,
          temperature: 0.4,
          maxOutputTokens: 6000,
          thinkingConfig: { thinkingLevel: "LOW" },
          httpOptions: { timeout: REPORT_TIMEOUT_MS },
        },
      });
      const raw = JSON.parse(stripJsonCodeFence(String(response?.text || "").trim()));
      narrative = {
        summary: clean(raw?.summary, 900),
        topicsUnderstood: cleanList(raw?.topicsUnderstood, 6, 160),
        topicsToImprove: cleanList(raw?.topicsToImprove, 6, 160),
        strongestAnswers: cleanList(raw?.strongestAnswers, 4, 240),
        importantMistakes: cleanList(raw?.importantMistakes, 5, 240),
        recommendations: cleanList(raw?.recommendations, 5, 300),
        reviewTopics: cleanList(raw?.reviewTopics, 6, 160),
      };
    } catch (err) {
      console.warn("AI Tutor: hisobot sharhini yozib bo'lmadi:", err?.status, String(err?.message || err).slice(0, 200));
    }
  }

  return {
    ...stats,
    ...(narrative || fallback),
    narrativeByAi: Boolean(narrative),
    generatedAt: new Date(),
  };
}
