export const WHEEL_COLORS = [
  "#6161FF", // Electric Indigo
  "#0EA5E9", // Sky Blue
  "#10B981", // Emerald
  "#FDAB3D", // Working Orange
  "#E2445C", // Stuck Red
  "#9D50DD", // Marketing Purple
  "#EC4899", // Rose
  "#14B8A6", // Teal
  "#F97316", // Coral Orange
  "#3B82F6", // Royal Blue
];

/** Sektor rangi. Oxirgi sektor birinchisi bilan yonma-yon: ranglari bir xil chiqsa, boshqasi olinadi. */
export function getSliceColor(index, count) {
  const total = WHEEL_COLORS.length;
  const touchesFirst = index > 0 && index === count - 1 && index % total === 0;
  return WHEEL_COLORS[touchesFirst ? total / 2 : index % total];
}

export const DEFAULT_BARABAN_TITLE = "Aylanuvchi Baraban";

// localStorage kalitlari (yaratish va o'ynash sahifalari uchun umumiy)
export const ACTIVE_BARABAN_KEY = "hatify_active_baraban";
export const BARABAN_LIST_KEY = "hatify_baraban_list";
export const getBarabanStorageKey = (id) => `hatify_baraban_${id}`;

/** Variant tartib raqamini harfga aylantiradi: 0 → "A", 1 → "B" ... */
export const getOptionLetter = (index) => String.fromCharCode(65 + index);


export const BARABAN_NAME_PRESETS = [
  {
    id: "groups",
    label: "4 ta guruh",
    names: ["1-guruh", "2-guruh", "3-guruh", "4-guruh"],
  },
  {
    id: "numbers",
    label: "1–10 raqamlar",
    names: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
  },
];

export function parseBulkNames(rawInput = "", existingNames = []) {
  const existingSet = new Set(
    (Array.isArray(existingNames) ? existingNames : []).map((n) =>
      String(n).trim().toLowerCase(),
    ),
  );
  const tokens = String(rawInput)
    .split(/[\n,;\t]+/)
    .map((part) => part.replace(/^\s*(?:\d+[.)]\s*|[-•*]\s*)/, "").trim())
    .filter(Boolean);

  const added = [];
  let skippedCount = 0;

  for (const token of tokens) {
    const key = token.toLowerCase();
    if (existingSet.has(key)) {
      skippedCount += 1;
      continue;
    }
    existingSet.add(key);
    added.push(token);
  }

  return { added, skippedCount };
}

function sanitizeBarabanQuestionOptions(options = [], correctAnswer = 0) {
  const rawList = Array.isArray(options) ? options : [];
  const rawCorrect = Number(correctAnswer);
  const kept = [];

  for (let idx = 0; idx < rawList.length; idx += 1) {
    const trimmed = String(rawList[idx] ?? "").trim();
    if (trimmed.length > 0) {
      kept.push({ text: trimmed, oldIndex: idx });
    }
  }

  let nextCorrect = 0;
  if (Number.isFinite(rawCorrect)) {
    const matchedIdx = kept.findIndex((entry) => entry.oldIndex === rawCorrect);
    if (matchedIdx !== -1) {
      nextCorrect = matchedIdx;
    }
  }

  return {
    options: kept.map((entry) => entry.text),
    correctAnswer: nextCorrect,
  };
}

export function cleanBarabanQuestion(questionItem = {}) {
  const { options, correctAnswer } = sanitizeBarabanQuestionOptions(
    questionItem.options,
    questionItem.correctAnswer,
  );
  return {
    question: String(questionItem.question ?? "").trim(),
    options,
    correctAnswer,
  };
}
