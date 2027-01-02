import { stripJsonCodeFence } from "../../utils/jsonText.js";

export const MIN_QUESTIONS = 5;
export const MAX_QUESTIONS = 25;
const DEFAULT_TIME_LIMIT = 20;
const DEFAULT_POINTS = 100;
const QUIZ_OPTION_COUNT = 4;
const TRUE_FALSE_OPTIONS = ["To'g'ri", "Noto'g'ri"];

export const TIME_LIMIT_OPTIONS = [10, 20, 30, 60];

export const AI_FORMATS = [
  { id: "quiz", label: "4 variantli test" },
  { id: "true_false", label: "To'g'ri / Noto'g'ri" },
  { id: "mixed", label: "Aralash" },
];

export function createDefaultQuestion(qType = "quiz") {
  const isTrueFalse = qType === "true_false";
  return {
    type: isTrueFalse ? "true_false" : "quiz",
    text: "",
    options: isTrueFalse
      ? [...TRUE_FALSE_OPTIONS]
      : Array(QUIZ_OPTION_COUNT).fill(""),
    correctIndex: 0,
    timeLimit: DEFAULT_TIME_LIMIT,
    points: DEFAULT_POINTS,
    explanation: "",
  };
}

const sameAnswers = (a, b) =>
  a.correctIndex === b.correctIndex &&
  a.options.length === b.options.length &&
  a.options.every((option, i) => option === b.options[i]);

/**
 * Savol turini almashtiradi ('quiz' <-> 'true_false'). Oldingi turda yozilgan javoblar
 * `otherAnswers` da saqlanadi va o'sha turga qaytilganda tiklanadi. Bu maydon faqat
 * muharrir va qoralamada yashaydi: toQuestionPayload uni serverga yubormaydi.
 */
export function switchQuestionType(question, newType) {
  if (question.type === newType) return question;
  const { otherAnswers, ...rest } = question;
  const current = {
    options: Array.isArray(question.options) ? question.options : [],
    correctIndex: question.correctIndex,
  };
  const next = otherAnswers || createDefaultQuestion(newType);
  const switched = {
    ...rest,
    type: newType,
    options: [...next.options],
    correctIndex: next.correctIndex,
  };
  // Hali tegilmagan javoblarni saqlash shart emas: savol "o'zgargan" bo'lib ko'rinmasin
  if (!sameAnswers(current, createDefaultQuestion(question.type))) {
    switched.otherAnswers = current;
  }
  return switched;
}

/** AI uchun so'raladigan savollar sonini ruxsat etilgan oraliqqa keltiradi. */
export function clampQuestionCount(rawCount) {
  return Math.min(Math.max(Number(rawCount) || 8, MIN_QUESTIONS), MAX_QUESTIONS);
}

/**
 * Saqlashdan oldingi tekshiruv. Xato bo'lsa { message, index } qaytaradi
 * (index — muammoli savol, bo'lmasa undefined), aks holda null.
 */
export function validateQuizForSave(title, questions) {
  if (!title.trim()) {
    return { message: "Iltimos, o'yin sarlavhasini kiriting!" };
  }
  if (questions.length < MIN_QUESTIONS || questions.length > MAX_QUESTIONS) {
    return {
      message: `Savollar soni ${MIN_QUESTIONS} tadan ${MAX_QUESTIONS} tagacha bo'lishi kerak!`,
    };
  }

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const fail = (message) => ({ message: `${i + 1}-${message}`, index: i });

    if (!q.text.trim()) {
      return fail("savol matni bo'sh bo'lishi mumkin emas!");
    }
    if (q.type === "true_false") {
      if (q.correctIndex !== 0 && q.correctIndex !== 1) {
        return fail("savolda To'g'ri yoki Noto'g'ri tanlanmagan!");
      }
      continue;
    }
    const filledOptions = q.options.filter((o) => o.trim() !== "");
    if (filledOptions.length < 2) {
      return fail("savolda kamida 2 ta to'ldirilgan variant bo'lishi kerak!");
    }
    if (q.options[q.correctIndex]?.trim() === "") {
      return fail("savolning to'g'ri javobi bo'sh qolgan!");
    }
  }
  return null;
}

/** Foydalanuvchi o'zi tashqi AI ga yuborishi uchun tayyor prompt matni. */
export function buildManualAiPrompt({ format, topic: rawTopic, count: rawCount }) {
  const topic = rawTopic.trim() || "Umumiy bilimlar";
  const count = clampQuestionCount(rawCount);

  if (format === "true_false") {
    return `Siz ta'lim bo'yicha ekspert AI siz. Menga '${topic}' mavzusida ${count} ta Hatify uslubidagi "To'g'ri / Noto'g'ri" (True/False) savollarini ushbu JSON formatda tuzib bering:
[
  {
    "type": "true_false",
    "text": "Fakt yoki bayon matni",
    "options": ["To'g'ri", "Noto'g'ri"],
    "correctIndex": 0,
    "explanation": "Qisqa izoh"
  }
]
Qoida: correctIndex faqat 0 ("To'g'ri") yoki 1 ("Noto'g'ri") bo'lsin va javoblar aralash bo'lsin. Javobda faqat valid JSON massivini qaytaring.`;
  }

  if (format === "mixed") {
    return `Siz ta'lim bo'yicha ekspert AI siz. Menga '${topic}' mavzusida ${count} ta aralash (ham 4 variantli test, ham "To'g'ri / Noto'g'ri") savollarini ushbu JSON formatda tuzib bering:
[
  {
    "type": "quiz",
    "text": "Test savol matni",
    "options": ["A variant", "B variant", "C variant", "D variant"],
    "correctIndex": 0,
    "explanation": "Qisqa izoh"
  },
  {
    "type": "true_false",
    "text": "To'g'ri yoki noto'g'ri bayon matni",
    "options": ["To'g'ri", "Noto'g'ri"],
    "correctIndex": 1,
    "explanation": "Qisqa izoh"
  }
]
Javobda faqat valid JSON massivini qaytaring, boshqa ortiqcha matn yozmang.`;
  }

  return `Siz ta'lim bo'yicha ekspert AI siz. Menga '${topic}' mavzusida ${count} ta test savolini aniq, variantlarni aralashtrib, qisqa variantli qilib ushbu JSON formatda tuzib bering:
[
  {
    "type": "quiz",
    "text": "Savol matni",
    "options": ["A variant", "B variant", "C variant", "D variant"],
    "correctIndex": 0,
    "explanation": "To'g'ri javob izohi"
  }
]
Javobda faqat valid JSON massivini qaytaring, boshqa ortiqcha matn yozmang.`;
}

/**
 * AI javobini (JSON matn yoki massiv) tekshirib, builder formatidagi savollar ro'yxatiga aylantiradi.
 * Turli AI lar ishlatadigan muqobil maydon nomlari (question/savol, choices/variants ...) ham qabul qilinadi.
 */
export function parseAndValidateQuestions(
  rawInput,
  { defaultFormat = "quiz", defaultTimeLimit = DEFAULT_TIME_LIMIT } = {},
) {
  let parsed = rawInput;

  if (typeof rawInput === "string") {
    parsed = JSON.parse(stripJsonCodeFence(rawInput.trim()));
  }

  if (!Array.isArray(parsed) && parsed && typeof parsed === "object") {
    if (Array.isArray(parsed.questions)) parsed = parsed.questions;
    else if (Array.isArray(parsed.tests)) parsed = parsed.tests;
    else if (Array.isArray(parsed.savollar)) parsed = parsed.savollar;
    else if (Array.isArray(parsed.data)) parsed = parsed.data;
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("JSON ma'lumot testlar massivi bo'lishi kerak!");
  }

  const validated = parsed.slice(0, MAX_QUESTIONS).map((item, idx) => {
    const questionText = item.text || item.question || item.savol;
    if (!questionText || !String(questionText).trim()) {
      throw new Error(`${idx + 1}-savol matni topilmadi.`);
    }

    const rawOpts =
      item.options || item.choices || item.variants || item.variantlar;

    const isTrueFalseItem =
      item.type === "true_false" ||
      defaultFormat === "true_false" ||
      (Array.isArray(rawOpts) && rawOpts.length === 2) ||
      typeof item.isTrue === "boolean" ||
      typeof item.correct === "boolean";

    if (isTrueFalseItem) {
      let tfCorrect = 0;
      if (typeof item.isTrue === "boolean") {
        tfCorrect = item.isTrue ? 0 : 1;
      } else if (typeof item.correct === "boolean") {
        tfCorrect = item.correct ? 0 : 1;
      } else if (item.correctIndex !== undefined) {
        tfCorrect = Number(item.correctIndex) === 1 ? 1 : 0;
      } else if (item.correctAnswer !== undefined) {
        const val = String(item.correctAnswer).trim().toLowerCase();
        tfCorrect =
          val === "1" ||
          val === "false" ||
          val === "noto'g'ri" ||
          val === "notogri" ||
          val === "yo'q"
            ? 1
            : 0;
      }

      const opt0 =
        Array.isArray(rawOpts) && rawOpts[0]
          ? String(rawOpts[0]).trim()
          : "To'g'ri";
      const opt1 =
        Array.isArray(rawOpts) && rawOpts[1]
          ? String(rawOpts[1]).trim()
          : "Noto'g'ri";

      return {
        type: "true_false",
        text: String(questionText).trim(),
        options: [opt0, opt1],
        correctIndex: tfCorrect,
        timeLimit: Number(item.timeLimit) || defaultTimeLimit || 20,
        points: Number(item.points) || 100,
        explanation: item.explanation ? String(item.explanation).trim() : "",
      };
    }

    if (!Array.isArray(rawOpts) || rawOpts.length < 2) {
      throw new Error(
        `${idx + 1}-savolda kamida 2 ta javob varianti bo'lishi kerak.`,
      );
    }

    const opts = rawOpts.map((o) => String(o).trim());
    while (opts.length < 4) {
      opts.push("");
    }
    const finalOptions = opts.slice(0, 4);

    let correct = 0;
    if (item.correctIndex !== undefined) correct = item.correctIndex;
    else if (item.correct_index !== undefined) correct = item.correct_index;
    else if (item.correctAnswer !== undefined) correct = item.correctAnswer;
    else if (item.correct !== undefined) correct = item.correct;

    if (typeof correct === "string") {
      const letterMap = { a: 0, b: 1, c: 2, d: 3, A: 0, B: 1, C: 2, D: 3 };
      if (letterMap[correct.trim()] !== undefined) {
        correct = letterMap[correct.trim()];
      } else {
        correct = Number(correct);
      }
    } else {
      correct = Number(correct);
    }

    if (isNaN(correct) || correct < 0 || correct >= 4) {
      correct = 0;
    }

    return {
      type: "quiz",
      text: String(questionText).trim(),
      options: finalOptions,
      correctIndex: correct,
      timeLimit: Number(item.timeLimit) || defaultTimeLimit || 20,
      points: Number(item.points) || 100,
      explanation: item.explanation ? String(item.explanation).trim() : "",
    };
  });

  return validated;
}

/** Serverdan kelgan savolni tahrirlash formatiga keltiradi (quiz uchun doim 4 ta variant maydoni). */
export function normalizeLoadedQuestion(q) {
  const isTf = q.type === "true_false";
  if (isTf) {
    const opts = Array.isArray(q.options) ? q.options : [];
    return {
      ...createDefaultQuestion("true_false"),
      ...q,
      type: "true_false",
      options: [
        String(opts[0] || "To'g'ri"),
        String(opts[1] || "Noto'g'ri"),
      ],
      correctIndex: Number(q.correctIndex) === 1 ? 1 : 0,
    };
  }
  const base = createDefaultQuestion("quiz");
  const opts = Array.isArray(q.options)
    ? q.options.map((o) => String(o ?? ""))
    : [];
  while (opts.length < 4) opts.push("");
  return {
    ...base,
    ...q,
    type: "quiz",
    options: opts.slice(0, 4),
  };
}

/**
 * Saqlash uchun savolni tozalaydi: bo'sh variantlar olib tashlanadi va
 * to'g'ri javob indeksi qolgan variantlarga moslab qayta hisoblanadi.
 */
export function toQuestionPayload(q) {
  if (q.type === "true_false") {
    const opt0 =
      String(q.options?.[0] || "To'g'ri").trim() || "To'g'ri";
    const opt1 =
      String(q.options?.[1] || "Noto'g'ri").trim() || "Noto'g'ri";
    return {
      type: "true_false",
      text: q.text.trim(),
      options: [opt0, opt1],
      correctIndex: Number(q.correctIndex) === 1 ? 1 : 0,
      timeLimit: Number(q.timeLimit) || DEFAULT_TIME_LIMIT,
      points: Number(q.points) || DEFAULT_POINTS,
      explanation: q.explanation ? String(q.explanation).trim() : "",
      image: q.image,
    };
  }

  const indexedEntries = q.options
    .map((o, idx) => ({
      text: typeof o === "string" ? o.trim() : String(o ?? "").trim(),
      idx,
    }))
    .filter((entry) => entry.text !== "");

  const rawCorrect = Number(q.correctIndex);
  let safeCorrect = indexedEntries.findIndex(
    (entry) => entry.idx === rawCorrect,
  );
  if (
    safeCorrect === -1 &&
    !isNaN(rawCorrect) &&
    rawCorrect >= 0 &&
    rawCorrect < indexedEntries.length
  ) {
    safeCorrect = rawCorrect;
  }
  if (safeCorrect < 0) safeCorrect = 0;

  return {
    type: "quiz",
    text: q.text.trim(),
    options: indexedEntries.map((entry) => entry.text),
    correctIndex: safeCorrect,
    timeLimit: Number(q.timeLimit) || DEFAULT_TIME_LIMIT,
    points: Number(q.points) || DEFAULT_POINTS,
    explanation: q.explanation ? String(q.explanation).trim() : "",
    image: q.image,
  };
}
