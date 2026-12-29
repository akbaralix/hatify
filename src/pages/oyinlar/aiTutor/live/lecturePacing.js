/**
 * Ma'ruza — darsning birinchi qismi: ustoz mavzuni o'zi uzluksiz tushuntiradi (kamida 6,
 * ko'pi bilan 15 daqiqa), so'ng savol-javob boshlanadi. Ilova ustozning eshitilgan ovozini
 * o'lchaydi, har bir navbatdan keyin unga nima deyishni hal qiladi va ma'ruzani tugatish
 * so'rovini (end_lecture) qabul qiladi yoki rad etadi. Sof funksiyalar — testlanadi.
 *
 * Chegaralar serverdagi livePrompt.planLecture bilan bir xil; sessiyada lecturePlan bo'lmasa
 * (eski javob) — shu standart qiymatlar ishlatiladi.
 */

export const DEFAULT_LECTURE_PLAN = Object.freeze({
  minSeconds: 6 * 60,
  maxSeconds: 15 * 60,
  targetSeconds: 9 * 60,
  sectionSeconds: Object.freeze([]),
});

// Ma'ruza chegarasiga shuncha qolganda ustozga "yakunlang" deyiladi
export const WRAP_UP_LEAD_SECONDS = 90;
// Chegaradan keyin ham gapirsa — shuncha soniyadan so'ng ilova o'zi savol-javobga o'tkazadi
export const FORCE_QA_GRACE_SECONDS = 40;
// O'quvchi so'nggi shuncha vaqt ichida gapirgan/tugma bosgan bo'lsa, "o'quvchi so'radi" sababi qabul qilinadi
export const STUDENT_REQUEST_WINDOW_MS = 2 * 60 * 1000;
// Bo'limlar o'tilmagan bo'lsa, ma'ruzani tugatish shuncha marta qaytariladi (keyin qabul qilinadi)
const MAX_SECTION_REJECTIONS = 2;

// Ma'ruza qismlari bir xil ohangda boshlanmasin: uzoq darsda model tizim ko'rsatmasidagi hissiyotni "unutadi"
const PART_TONES = Object.freeze([
  "calm and clear, slow on the key words",
  "curious and excited, as if sharing a discovery",
  "warm and smiling, like telling a story to friends",
  "mysterious and full of suspense, then joyful at the answer",
  "honest amazement at how this works",
]);

/** Ma'ruzaning n-qismi (0 dan) qaysi ohangda boshlanishi. */
export function partTone(part) {
  return PART_TONES[part % PART_TONES.length];
}

function positive(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function normalizeLecturePlan(plan) {
  const minSeconds = positive(plan?.minSeconds, DEFAULT_LECTURE_PLAN.minSeconds);
  const maxSeconds = Math.max(minSeconds + 60, positive(plan?.maxSeconds, DEFAULT_LECTURE_PLAN.maxSeconds));
  const targetSeconds = Math.min(maxSeconds, Math.max(minSeconds, positive(plan?.targetSeconds, DEFAULT_LECTURE_PLAN.targetSeconds)));
  const sectionSeconds = Array.isArray(plan?.sectionSeconds) ? plan.sectionSeconds.map((s) => positive(s, 60)) : [];
  return { minSeconds, maxSeconds, targetSeconds, sectionSeconds };
}

/** 250 → "4:10" */
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Ustoz navbati tugagach unga yuboriladigan buyruq. Eng kam vaqtga yetilmaguncha u ham ko'rsatiladi —
 * ustoz ma'ruzani erta tugatmasin. Ustozning oxirgi gapi savol bilan tugagan bo'lsa (o'quvchidan javob
 * kutib qolgan), xabar o'quvchi javobi emasligi va nima qilish kerakligi aniq aytiladi.
 * @param {object} a
 * @param {number} a.seconds  ma'ruzada ustoz gapirgan vaqt
 * @param {object} a.plan  normalizeLecturePlan natijasi
 * @param {boolean} [a.wrapUpSent]
 * @param {boolean} [a.tutorAsked]  ustozning oxirgi gapi savol bilan tugagan
 * @param {string} [a.notOver]  ilova ma'ruzani tugatishni rad etdi — ustozga nima qilish kerakligi
 * @param {string} [a.tone]  shu qism boshlanadigan ohang (partTone)
 * @returns {{ type: "continue"|"wrap_up"|"qa", text: string }}
 */
export function lectureStep({ seconds, plan, wrapUpSent = false, tutorAsked = false, notOver = "", tone = "" }) {
  if (seconds >= plan.maxSeconds - 20) return { type: "qa", text: "QA" };
  if (!wrapUpSent && seconds >= plan.maxSeconds - WRAP_UP_LEAD_SECONDS) return { type: "wrap_up", text: "WRAP_UP" };
  const early = seconds < plan.minSeconds;
  const timing = `lecture ${formatClock(seconds)}; target ~${formatClock(plan.targetSeconds)}${early ? `, minimum ${formatClock(plan.minSeconds)}` : ""}${tone ? `; tone: ${tone}` : ""}`;
  let note = "";
  if (notOver) {
    note = ` — this is the app, not the student's answer: the lecture is not over yet. ${notOver}`;
  } else if (tutorAsked) {
    note = early
      ? " — this is the app, not the student's answer: the lecture is not over yet, do not wait for answers, keep teaching"
      : " — this is the app, not the student's answer: if you have taught every section, give the summary and call end_lecture now; otherwise keep teaching";
  }
  return { type: "continue", text: `CONTINUE (${timing})${note}` };
}

// Ustoz ilovaning QA xabarini o'zi "o'ylab topgan" — transkriptida chiqqan (haqiqiy sinov, 2026-12-22)
const CLAIMED_QA = /\[\s*HATIFY\s*\]\s*QA\b/i;
// O'quvchini savol berishga taklif qilish — ustoz ma'ruza tugadi, deb hisoblagan
const INVITES = [
  /savol(?:ingiz|laringiz|lar)?\s+(?:bormi|bo['‘’ʻʼ`]?lsa|qolmadimi|qoldimi)/i,
  /(?:tushunarsiz|tushunmagan|tushunilmagan)\s+(?:joy|narsa|qism|tomon|savol)/i,
  /so['‘’ʻʼ`]?rashingiz\s+mumkin/i,
  /bemalol\s+(?:so['‘’ʻʼ`]?rang|ayting|so['‘’ʻʼ`]?rashingiz)/i,
  /есть\s+(?:ли\s+)?(?:у\s+вас\s+)?(?:какие-?(?:нибудь|то)\s+)?вопрос/i,
  /\b(?:any|have)\s+questions\b/i,
];

/**
 * Ustoz ma'ruzani o'zicha yakunlab, savol-javobga o'tib ketdimi (end_lecture'ni chaqirmasdan)?
 * Ilovaning QA xabarini o'zi yozgan yoki gapining oxirgi ikki jumlasida o'quvchini savolga chorlagan.
 * @param {object} a
 * @param {string} a.raw  navbatning xom transkripti (belgilar olib tashlanmagan)
 * @param {string} a.text  tozalangan matn
 */
export function tutorMovedToQa({ raw = "", text = "" }) {
  if (CLAIMED_QA.test(String(raw))) return true;
  const sentences = String(text).trim().split(/(?<=[.!?…])\s+/);
  const ending = sentences.slice(-2).join(" ");
  return INVITES.some((re) => re.test(ending));
}

/**
 * Ustoz ma'ruzani tugatmoqchi — qabul qilinadimi?
 * @param {object} a
 * @param {number} a.seconds  ma'ruzada ustoz gapirgan vaqt
 * @param {object} a.plan  normalizeLecturePlan natijasi
 * @param {"completed"|"student_request"} a.reason
 * @param {boolean} a.studentAsked  o'quvchi yaqinda gapirgan yoki oxirgi bo'limda "keyingi"ni bosgan
 * @param {Array<{index: number, title: string}>} a.untaught  hali boshlanmagan bo'limlar
 * @param {boolean} a.tracked  ustoz start_section'ni chaqirib kelgan (bo'limlarni kuzatish mumkin)
 * @param {number} a.sectionRejections  shu sabab bilan necha marta qaytarilgan
 */
export function judgeLectureEnd({ seconds, plan, reason, studentAsked = false, untaught = [], tracked = true, sectionRejections = 0 }) {
  if (reason === "student_request" && studentAsked) return { ok: true };
  if (seconds >= plan.maxSeconds - WRAP_UP_LEAD_SECONDS) return { ok: true };
  if (seconds < plan.minSeconds) {
    return { ok: false, reason: "too_early", missingSeconds: Math.ceil(plan.minSeconds - seconds) };
  }
  if (tracked && untaught.length > 0 && sectionRejections < MAX_SECTION_REJECTIONS) {
    return { ok: false, reason: "sections_left" };
  }
  return { ok: true };
}

/** Rad etilgan end_lecture uchun ustozga javob: nima qilishi kerakligi aniq yoziladi. */
export function lectureRejection(verdict, { seconds, plan, untaught = [], focus = [] }) {
  if (verdict.reason === "too_early") {
    const minutes = Math.max(1, Math.round(verdict.missingSeconds / 60));
    const topics = focus.length ? ` (especially: ${focus.join("; ")})` : "";
    return {
      ok: false,
      reason: "too_early",
      lecture_time: formatClock(seconds),
      minimum: formatClock(plan.minSeconds),
      instruction: `Do not mention this and do not start the questions yet. The lecture must last at least ${Math.round(plan.minSeconds / 60)} minutes, so about ${minutes} more minute(s) are needed. Go deeper into the key ideas${topics}: another example from the material, why it matters, a common mistake, how the ideas connect. Do not repeat what you already said and never invent facts. Then close with a one-sentence summary and call end_lecture again.`,
    };
  }
  const list = untaught.map((s) => `${s.index} "${s.title}"`).join(", ");
  return {
    ok: false,
    reason: "sections_left",
    instruction: `Do not mention this. These sections have not been taught yet: ${list}. Teach them now in order (call start_section first), then summarise the lesson and call end_lecture again.`,
  };
}
