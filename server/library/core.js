/**
 * Hatify to'plami: tayyor viktorinalarni tuzish yordamchilari. Natija har safar bir xil chiqadi
 * (tasodif viktorina kalitidan boshlanadi), shuning uchun qayta yuklash dublikat yaratmaydi.
 */
const QUESTIONS_PER_QUIZ = 10;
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

export function makeQuiz({ subject, level, grade, title, description, questions }, suffix) {
  const key = `${level}:${slug(subject)}:${slug(title)}${suffix ? `:${suffix.n}` : ""}`;
  return {
    title: suffix ? `${title} (${suffix.n}-${suffix.word})` : title,
    description,
    gameMode: "quiz",
    questionCount: questions.length,
    questions,
    library: { key, level, subject, ...(grade ? { grade } : {}) },
  };
}

/** Hisoblanadigan mavzu: har variantda 10 ta savol, variantlar orasida savol takrorlanmaydi. */
export function computed({ variants, time = 30, gen, ...info }) {
  const used = new Set();
  return Array.from({ length: variants }, (_, v) => {
    const r = seededRandom(`${info.level}:${info.subject}:${info.title}:${v}`);
    const questions = [];
    for (let tries = 0; questions.length < QUESTIONS_PER_QUIZ; tries += 1) {
      if (tries > MAX_TRIES) throw new Error(`Savol yetmadi: ${info.subject} / ${info.title}, ${v + 1}-variant`);
      const question = toQuestion(r, gen(r), time);
      if (!question || used.has(question.text)) continue;
      used.add(question.text);
      questions.push(question);
    }
    return makeQuiz({ ...info, questions }, variants > 1 ? { n: v + 1, word: "variant" } : null);
  });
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
 * `draw` berilsa qismlarga bo'linmaydi: hamma savol bitta viktorinada, har o'yinga `draw` tasi tasodifiy olinadi.
 */
export function table({ rows, ask, wrongs, time = 20, explain, draw, ...info }) {
  const r = seededRandom(`${info.level}:${info.subject}:${info.title}`);
  const count = draw ? 1 : Math.max(1, Math.floor(rows.length / QUESTIONS_PER_QUIZ));
  const buckets = Array.from({ length: count }, () => []);
  r.shuffle(rows).forEach((row, i) => buckets[i % count].push(row));
  return buckets.map((bucket, n) => {
    const questions = bucket.map(([left, right]) => {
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
    const quiz = makeQuiz({ ...info, questions }, count > 1 ? { n: n + 1, word: "qism" } : null);
    if (!draw) return quiz;
    const description = `${info.description} ${questions.length} ta savoldan har o'yinda tasodifiy ${draw} tasi chiqadi.`;
    return { ...quiz, description, questionCount: draw, drawCount: draw };
  });
}

export const flip = (rows) => rows.map(([a, b]) => [b, a]);
