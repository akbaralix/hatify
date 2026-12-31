/**
 * Imlo xatosiga chidamli qidiruv: "bayrog", "матемтика", "ozbekiston" ham to'g'ri viktorinani topadi.
 * Aniq mos kelgani bo'lsa faqat o'shalar chiqadi; bo'lmasa eng yaqin yozilganlari.
 */
const CYRILLIC = {
  а: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", қ: "q",
  л: "l", м: "m", н: "n", о: "o", ў: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ҳ: "h", ц: "ts",
  ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
};

/** Umumiy so'zlar natijani toraytirmaydi: "bayroqlar viktorinasi" = "bayroqlar". */
const STOP_WORDS = /^(va|haqida|boyicha|uchun|viktorina\p{L}*|test|testlar\p{L}*|savol|savollar\p{L}*)$/u;

/** Kichik harf, kirill → lotin, apostrofsiz, x = h. "6-sinf" bitta so'z bo'lib qoladi. */
export function normalizeText(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[а-яёўғқҳ]/g, (ch) => CYRILLIC[ch] ?? ch)
    .replace(/['`´‘’ʻʼ]/g, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/x/g, "h")
    .replace(/(\d+)[\s-]*sinf/g, "$1sinf")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const wordsOf = (text) => text.split(" ").filter(Boolean);
const maxEditsFor = (token) => (/\d/.test(token) || token.length < 4 ? 0 : token.length < 8 ? 1 : 2);

/** So'z ichidagi aniq moslik narxi: 0 — to'liq, 0.2 — boshi, 0.4 — o'rtasi; mos kelmasa Infinity. */
function exactCost(token, word) {
  if (word === token) return 0;
  if (/^\d+$/.test(token)) return word.startsWith(token) && !/\d/.test(word[token.length]) ? 0.2 : Infinity;
  if (word.startsWith(token)) return 0.2;
  return token.length >= 4 && word.includes(token) ? 0.4 : Infinity;
}

/**
 * Harf qo'shilgan, tushib qolgan, almashgan yoki o'rni almashgan xatolar soni (Damerau–Levenshtein).
 * Uzun so'zning boshi bilan ham solishtiriladi: "bayrog" → "bayroqlari".
 */
function typoCost(token, word, maxEdits) {
  if (maxEdits === 0 || word.length < token.length - maxEdits) return Infinity;
  const target = word.slice(0, token.length + maxEdits);
  let before = [];
  let prev = Array.from({ length: target.length + 1 }, (_, j) => j);
  for (let i = 1; i <= token.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= target.length; j += 1) {
      const same = token[i - 1] === target[j - 1];
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && token[i - 1] === target[j - 2] && token[i - 2] === target[j - 1]) {
        row[j] = Math.min(row[j], before[j - 2] + 1);
      }
    }
    before = prev;
    prev = row;
  }
  const whole = target === word ? prev[target.length] : Infinity;
  // Qisqa so'zda boshini solishtirish tasodifiy o'xshashlikni ko'paytiradi
  const start = token.length < 5 ? Infinity : Math.min(...prev.slice(token.length)) + 0.5;
  const cost = Math.min(whole, start);
  if (cost > maxEdits + 0.5) return Infinity;
  // Birinchi harfda kam adashiladi: "tarx" — avval "tarix", keyin "narx"
  return token[0] === word[0] ? cost : cost + 0.3;
}

/** Qidiriladigan yozuv: `fields` muhimlik tartibida (nom, fan, tavsif). */
export function indexEntry(item, fields) {
  const texts = fields.map(normalizeText);
  return { item, fields: texts.map(wordsOf), compact: texts[0].replaceAll(" ", "") };
}

/** Mos yozuvlar eng yaqinidan boshlab; bir xil yaqinlarida berilgan tartib saqlanadi. */
export function searchEntries(entries, query) {
  const all = wordsOf(normalizeText(query));
  const meaningful = all.filter((token) => !STOP_WORDS.test(token));
  const tokens = [...new Set(meaningful.length > 0 ? meaningful : all)];
  if (tokens.length === 0) return [];

  const compactQuery = tokens.join("");
  // Bir so'z ko'p yozuvda uchraydi — har token uchun bir marta hisoblanadi
  const memo = tokens.map(() => new Map());
  const costOf = (t, word) => {
    if (!memo[t].has(word)) {
      const exact = exactCost(tokens[t], word);
      memo[t].set(word, exact < Infinity ? exact : 1 + typoCost(tokens[t], word, maxEditsFor(tokens[t])));
    }
    return memo[t].get(word);
  };

  const hits = [];
  for (const entry of entries) {
    let matched = 0;
    let typos = 0;
    let cost = 0;
    for (let t = 0; t < tokens.length; t += 1) {
      let best = Infinity;
      entry.fields.forEach((words, f) => {
        // Bir xil yaqinlikda nomdagi moslik fan va tavsifdagidan oldin turadi
        for (const word of words) best = Math.min(best, costOf(t, word) + f * 0.05);
      });
      if (best === Infinity) continue;
      matched += 1;
      cost += best;
      if (best >= 1) typos += Math.floor(best) - 1;
    }
    // Bo'sh joysiz yoki noto'g'ri bo'lib yozilgan: "davlatlarbayroqlari"
    if (compactQuery.length >= 5 && entry.compact.includes(compactQuery)) {
      matched = tokens.length;
      typos = 0;
      cost = Math.min(cost || Infinity, 0.5);
    }
    if (matched > 0) hits.push({ item: entry.item, matched, typos, cost });
  }
  if (hits.length === 0) return [];

  // Hamma so'zi topilganlari; bunday yozuv yo'q bo'lsa — ko'p so'zi topilganlari (kamida yarmi)
  const mostMatched = hits.reduce((max, hit) => Math.max(max, hit.matched), 0);
  if (mostMatched * 2 < tokens.length) return [];
  const full = hits.filter((hit) => hit.matched === mostMatched);
  const fewestTypos = full.reduce((min, hit) => Math.min(min, hit.typos), Infinity);
  return full
    .filter((hit) => hit.typos === fewestTypos)
    .sort((a, b) => a.cost - b.cost)
    .map((hit) => hit.item);
}
