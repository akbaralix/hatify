/**
 * Hatify to'plami: tayyor viktorinalarni tuzish yordamchilari. Natija har safar bir xil chiqadi
 * (tasodif viktorina kalitidan boshlanadi), shuning uchun qayta yuklash dublikat yaratmaydi.
 */
/** O'yinga odatda shuncha savol chiqadi; boshlovchi 5 tadan 25 tagacha o'zgartira oladi. */
const DEFAULT_DRAW = 10;
const MAX_TRIES = 4000;

export function seededRandom(key) {
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  const next = () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const shuffle = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = int(0, i);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return { i: int, pick: (list) => list[int(0, list.length - 1)], shuffle };
}

const round = (n) => Math.round(n * 1e6) / 1e6;

/** 12500.5 → "12 500,5"; manfiy sonda haqiqiy minus belgisi. */
export function fmt(value) {
  const [whole, part] = String(Math.abs(round(value))).split(".");
  const grouped = whole.length > 4 ? whole.replace(/\B(?=(\d{3})+$)/g, " ") : whole;
  return `${value < 0 ? "−" : ""}${grouped}${part ? `,${part}` : ""}`;
}

/** Ifoda ichidagi manfiy son qavsda: 5 · (−3) */
export const par = (n) => (n < 0 ? `(${fmt(n)})` : fmt(n));

/** Ko'phad matni, koeffitsiyentlar yuqori darajadan: [2, -3, 1] → "2x² − 3x + 1" */
export function poly(coefs, x = "x") {
  const degree = coefs.length - 1;
  let out = "";
  coefs.forEach((c, i) => {
    if (c === 0) return;
    const p = degree - i;
    const variable = p === 0 ? "" : p === 1 ? x : `${x}${sup(p)}`;
    const abs = Math.abs(c) === 1 && variable ? "" : fmt(Math.abs(c));
    out += out ? ` ${c < 0 ? "−" : "+"} ${abs}${variable}` : `${c < 0 ? "−" : ""}${abs}${variable}`;
  });
  return out || "0";
}

export const sup = (n) => String(n).replace("-", "⁻").replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]);
export const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));

/** Qisqartirilgan kasr matni. */
export function frac(n, d) {
  const g = gcd(n, d) * Math.sign(d);
  return d / g === 1 ? fmt(n / g) : `${n / g < 0 ? "−" : ""}${Math.abs(n / g)}/${d / g}`;
}

/** Son javob uchun xato variantlar: avval odatiy xatolar, keyin yaqin sonlar. */
function numericWrongs(r, answer, mistakes) {
  const places = (String(round(answer)).split(".")[1] || "").length;
  const step = 10 ** -places;
  const abs = Math.abs(answer);
  const near = [1, -1, 2, -2, 3, -3, 5, -5].map((k) => k * step);
  const wide = places === 0 && abs >= 20 ? [10, -10, Math.round(abs / 10), -Math.round(abs / 10)] : [];
  const roundTens = places === 0 && abs >= 100 && answer % 10 === 0;
  const fill = roundTens ? [10, -10, 20, -20, 50, -50, 100, -100] : [...wide, ...near];
  const ok = (n) => Number.isFinite(n) && (answer < 0 || n >= 0) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
  return [...r.shuffle(mistakes), ...r.shuffle(fill).map((d) => answer + d)].filter(ok).map(round);
}

/** { q, a, w, u, e } → bazadagi savol. Yaroqsiz bo'lsa null (generator boshqa sonlarni sinaydi). */
function toQuestion(r, item, timeLimit) {
  if (!item) return null;
  const { q, a, w = [], u = "", e = "" } = item;
  const isNumber = typeof a === "number";
  // Javob qulay son bo'lsin: ko'pi bilan ikki xonali o'nli kasr
  if (isNumber && (!Number.isFinite(a) || Math.abs(a * 100 - Math.round(a * 100)) > 1e-6)) return null;
  const show = (v) => (isNumber ? `${fmt(v)}${u}` : String(v));
  const correct = show(isNumber ? round(a) : a);
  const wrongs = [...new Set((isNumber ? numericWrongs(r, a, w) : w).map(show))].filter((v) => v !== correct);
  if (wrongs.length < 3) return null;
  const options = r.shuffle([correct, ...wrongs.slice(0, 3)]);
  return { type: "quiz", text: q, options, correctIndex: options.indexOf(correct), timeLimit, points: 100, explanation: e };
}

const slug = (text) =>
  text.toLowerCase().replace(/['‘’ʻ]/g, "").replace(/[^a-zа-я0-9]+/gi, "-").replace(/^-|-$/g, "");

/**
 * Bitta mavzu — bitta viktorina. Bazada mavzuning hamma savoli turadi, har o'yinga ulardan `draw` tasi
 * tasodifiy olinadi (utils/quizSnapshot.js). `library.size` va `library.timeLimit` — boshlash oynasi uchun.
 */
export function makeQuiz({ subject, level, grade, title, description, questions, draw = DEFAULT_DRAW, paired }) {
  const drawCount = Math.min(draw, questions.length);
  return {
    title,
    description: questions.length > drawCount ? `${description} Har o'yinda savollar tasodifiy tanlanadi.` : description,
    gameMode: "quiz",
    questionCount: drawCount,
    drawCount,
    questions,
    library: {
      key: `${level}:${slug(subject)}:${slug(title)}`,
      level,
      subject,
      ...(grade ? { grade } : {}),
      size: questions.length,
      timeLimit: questions[0].timeLimit,
      ...(paired ? { paired } : {}),
    },
  };
}

/** Hisoblanadigan mavzu: `tens` × 10 ta bir-birini takrorlamaydigan savol. */
export function computed({ tens, time = 30, gen, ...info }) {
  const r = seededRandom(`${info.level}:${info.subject}:${info.title}`);
  const questions = new Map();
  for (let tries = 0; questions.size < tens * 10; tries += 1) {
    if (tries > MAX_TRIES * tens) throw new Error(`Savol yetmadi: ${info.subject} / ${info.title}`);
    const question = toQuestion(r, gen(r), time);
    if (question && !questions.has(question.text)) questions.set(question.text, question);
  }
  return [makeQuiz({ ...info, questions: [...questions.values()] })];
}

/** Har satr "chap = o'ng" ko'rinishidagi juftliklar. */
export const pairs = (text) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(" = ").map((s) => s.trim()));

/**
 * Juftliklar jadvali: chapi so'raladi, javobi o'ngdagi. Xato variantlar shu jadvalning boshqa
 * satrlaridan; savolga ham mos keladigan javob (bir asar — bir necha muallif kabi) xato deb berilmaydi.
 */
export function table({ rows, ask, wrongs, time = 20, explain, ...info }) {
  const r = seededRandom(`${info.level}:${info.subject}:${info.title}`);
  const questions = r.shuffle(rows).map(([left, right]) => {
    const valid = new Set(rows.filter(([l]) => l === left).map(([, v]) => v));
    const others = rows.map(([, v]) => v).filter((v) => !valid.has(v));
    const question = toQuestion(
      r,
      { q: ask(left), a: right, w: wrongs ? wrongs(r, right, left) : r.shuffle(others), e: explain?.(left, right) ?? "" },
      time,
    );
    if (!question) throw new Error(`Variant yetmadi: ${info.title} / ${left}`);
    return question;
  });
  return [makeQuiz({ ...info, questions })];
}

export const flip = (rows) => rows.map(([a, b]) => [b, a]);

/** Bir necha jadval — bitta viktorina: savollari qo'shiladi, har o'yinga hammasidan aralash tanlanadi. */
export const merge = (info, ...parts) => [
  makeQuiz({ ...info, paired: true, questions: parts.flat().flatMap((quiz) => quiz.questions) }),
];

/**
 * Juftliklar ikki tomonga so'raladi: chapidan o'ngi (`ask`) va o'ngidan chapi (`askBack`), bitta viktorinada.
 * Izoh ikkalasida bir xil: bir o'yinda ikkalasi birga tushmasligi shunga qarab ta'minlanadi.
 */
export function bothWays({ rows, backRows = flip(rows), ask, askBack, explain = (a, b) => `${a} — ${b}`, ...info }) {
  return merge(
    info,
    table({ ...info, rows, ask, explain }),
    table({ ...info, title: `${info.title}: teskari`, rows: backRows, ask: askBack, explain: (b, a) => explain(a, b) }),
  );
}
