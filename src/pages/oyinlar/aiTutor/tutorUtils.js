/**
 * AI Tutor uchun sof yordamchilar (React'siz — testlanadi).
 * Fayl cheklovlari serverdagi materialIntake.js bilan bir xil: brauzer oldindan ogohlantiradi,
 * yakuniy tekshiruv baribir serverda (fayl ichidagi "magic bytes" bo'yicha).
 */

const MB = 1024 * 1024;

export const TUTOR_FILE_LIMITS = Object.freeze({ pdf: 25 * MB, pptx: 50 * MB, ppt: 30 * MB });
export const MAX_TUTOR_FILES = 5;
export const TUTOR_ACCEPT = ".pdf,.pptx,.ppt,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.ms-powerpoint";

export const LEVEL_OPTIONS = Object.freeze([
  { value: "beginner", label: "Boshlang‘ich", hint: "Oddiy so‘zlar, ko‘p misol" },
  { value: "intermediate", label: "O‘rta", hint: "Asosiy tushunchalar va bog‘liqliklar" },
  { value: "advanced", label: "Yuqori", hint: "Chuqur tahlil va murakkab savollar" },
]);

export const AUDIENCE_OPTIONS = Object.freeze([
  {
    value: "individual",
    label: "Shaxsiy dars",
    hint: "O‘quvchi o‘zi o‘rganadi: ustoz faqat unga dars o‘tadi va oxirida 5 ta savol bilan baholaydi.",
  },
  {
    value: "class",
    label: "Sinf uchun",
    hint: "O‘qituvchi darsda yoqadi: ustoz butun auditoriyaga dars o‘tadi, oxirida 3–4 talaba bilan savol-javob qilib, har biriga alohida baho qo‘yadi.",
  },
]);

export const isClassLesson = (session) => session?.audience === "class";

export function audienceLabel(value) {
  return AUDIENCE_OPTIONS.find((o) => o.value === value)?.label || "";
}

export const LANGUAGE_OPTIONS = Object.freeze([
  { value: "uz", label: "O‘zbekcha" },
  { value: "ru", label: "Русский" },
  { value: "en", label: "English" },
]);

export const STATUS_LABELS = Object.freeze({
  draft: "Qoralama",
  analyzing: "Tahlil qilinmoqda",
  ready: "Darsga tayyor",
  in_progress: "Davom etmoqda",
  completed: "Yakunlangan",
  failed: "Xatolik",
});

export const ANALYSIS_STAGES = Object.freeze([
  { id: "queued", label: "Navbatda" },
  { id: "reading", label: "Material o‘qilmoqda" },
  { id: "analyzing", label: "Mavzular tahlil qilinmoqda" },
  { id: "saving", label: "Dars rejasi tuzilmoqda" },
]);

const KIND_BY_EXT = { pdf: "pdf", pptx: "pptx", ppt: "ppt" };
const KIND_BY_MIME = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.ms-powerpoint": "ppt",
};
const KIND_LABEL = { pdf: "PDF", pptx: "PowerPoint", ppt: "PowerPoint (eski)" };

export function fileKind(file) {
  const ext = String(file?.name || "").split(".").pop().toLowerCase();
  return KIND_BY_EXT[ext] || KIND_BY_MIME[file?.type] || null;
}

export function kindLabel(kind) {
  return KIND_LABEL[kind] || "Fayl";
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < MB) return `${Math.round(n / 1024)} KB`;
  return `${(n / MB).toFixed(n < 10 * MB ? 1 : 0)} MB`;
}

/**
 * @param {File} file
 * @param {Array<{name: string, size: number}>} existing  allaqachon tanlangan/yuklangan fayllar
 * @returns {{ ok: true, kind: string } | { ok: false, error: string }}
 */
export function validateTutorFile(file, existing = []) {
  const kind = fileKind(file);
  if (!kind) {
    return { ok: false, error: "Faqat PDF, PPTX yoki PPT fayl yuklash mumkin." };
  }
  if (!file.size) return { ok: false, error: "Fayl bo‘sh." };
  const limit = TUTOR_FILE_LIMITS[kind];
  if (file.size > limit) {
    return { ok: false, error: `${kindLabel(kind)} fayl ${formatBytes(limit)} dan oshmasligi kerak (bu fayl ${formatBytes(file.size)}).` };
  }
  if (existing.length >= MAX_TUTOR_FILES) {
    return { ok: false, error: `Bitta darsga ${MAX_TUTOR_FILES} tagacha fayl yuklash mumkin.` };
  }
  if (existing.some((f) => f.name === file.name && f.size === file.size)) {
    return { ok: false, error: "Bu fayl allaqachon qo‘shilgan." };
  }
  return { ok: true, kind };
}

/** "02_Fotosintez-darsi.final.pptx" → "Fotosintez darsi final" */
export function titleFromFileName(name) {
  const base = String(name || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[_\-.]+/g, " ")
    .replace(/^\s*\d+\s+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  if (!base) return "";
  return base.charAt(0).toLocaleUpperCase("uz") + base.slice(1);
}

export function levelLabel(value) {
  return LEVEL_OPTIONS.find((o) => o.value === value)?.label || "";
}

export function languageLabel(value) {
  return LANGUAGE_OPTIONS.find((o) => o.value === value)?.label || "";
}

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];

export function formatTutorDate(value, now = new Date()) {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return "";
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return `Bugun, ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `Kecha, ${time}`;
  const year = d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : "";
  return `${d.getDate()}-${MONTHS[d.getMonth()]}${year}, ${time}`;
}

/** Ro'yxat kartasi yoki sessiya uchun umumiy progress (0..100). */
export function lessonProgress({ sectionCount = 0, completedSections = 0, answeredCount = 0, examTarget = 5, questionCount = 0, status }) {
  if (status === "completed") return 100;
  const target = Math.min(examTarget, questionCount || examTarget);
  const total = sectionCount + target;
  if (!total) return 0;
  return Math.round((100 * (Math.min(completedSections, sectionCount) + Math.min(answeredCount, target))) / total);
}

/** 5 ballik baho (server: services/aiTutor/grading.js — chegaralar o'sha yerda). */
export const GRADE_LABELS = { 5: "A’lo", 4: "Yaxshi", 3: "Qoniqarli", 2: "Qoniqarsiz" };
export const GRADE_BANDS = [
  [5, "86–100"],
  [4, "71–85"],
  [3, "55–70"],
  [2, "0–54"],
];

export function scoreTone(score) {
  if (score == null) return "none";
  if (score >= 80) return "great";
  if (score >= 50) return "good";
  return "weak";
}

export const VERDICT_LABELS = Object.freeze({
  correct: "To‘g‘ri",
  partial: "Qisman to‘g‘ri",
  incorrect: "Noto‘g‘ri",
  skipped: "Javob berilmadi",
});

/** Material manbasi: "2-material, 5-slayd" */
export function sourceLabel(source, materials = []) {
  if (!source) return "";
  const material = materials.find((m) => m._id === source.materialId) || materials[source.material];
  const unitName = material?.unitType === "page" ? "sahifa" : "slayd";
  const prefix = materials.length > 1 ? `${(source.material ?? 0) + 1}-material, ` : "";
  return `${prefix}${source.unit}-${unitName}`;
}

/**
 * Gemini Live ba'zan nutq transkripti oxiriga ichki belgilash qo'shib yuboradi
 * (masalan: `<speaker {"id": 1, "start": 0.44, "text": "..."}`). U ovozda yo'q — subtitr,
 * suhbat matni va hisobotga tushmasligi uchun shu joydan boshlab kesib tashlanadi.
 * Ustoz ba'zan ilova xabarlarini o'zicha "jim eslatma" qilib yozadi (`<!-- [HATIFY] CONTINUE (...) -->`,
 * `[HATIFY] QA`) — ular ham olib tashlanadi. Oqim davomida hali yopilmagan bo'lagi ham yashiriladi.
 */
export function cleanTranscript(text) {
  let value = String(text ?? "");
  const cut = value.search(/<\s*\/?\s*speaker\b/i);
  if (cut !== -1) value = value.slice(0, cut);
  return value
    .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
    .replace(/\[\s*HATIFY\s*\]\s*(?:[A-Z_]+\b)?(?:\s*\([^)]*(?:\)|$))?/g, "")
    .replace(/\[\s*H(?:A(?:T(?:I(?:F(?:Y[^\]]*)?)?)?)?)?$/, "")
    .replace(/[ \t]{2,}/g, " ");
}
