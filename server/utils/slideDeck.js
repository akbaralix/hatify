/**
 * AI qaytargan slaydlarni mantiqiy taqdimotga keltirish.
 *
 * Model ko'rsatmaga doim ham to'liq amal qilmaydi (sarlavhani "chiroyli" qilib
 * o'zgartiradi, rejani unutadi, xulosani o'rtaga qo'yadi). Shuning uchun tartib
 * server tomonida kafolatlanadi:
 *
 *   1. Muqova  — sarlavha foydalanuvchi kiritgan mavzuning AYNAN o'zi
 *   2. Reja    — bandlari keyingi slaydlarning haqiqiy sarlavhalaridan yig'iladi
 *   3..n-1     — asosiy qism (kirish → tushunchalar → tafsilotlar → amaliyot)
 *   n.         — Xulosa
 */

export const BODY_LAYOUTS = ["split", "cards", "stats", "process", "comparison"];
const FIXED_LAYOUTS = new Set(["cover", "agenda", "conclusion"]);
const MEDIA_FIELDS = ["imageKeyword", "imageUrl", "imageKey"];

const AGENDA_DEFAULTS = {
  badge: "Reja",
  title: "Taqdimot rejasi",
  subtitle: "Bugun ko'rib chiqiladigan asosiy masalalar",
};

function cleanText(value, max = 400) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function cleanSlide(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const slide = { ...raw };
  for (const field of MEDIA_FIELDS) delete slide[field];
  return slide;
}

/** Reja bandlari: asosiy qism va xulosa sarlavhalari (takrorlarsiz). */
export function buildAgendaItems(slides) {
  const seen = new Set();
  const items = [];
  for (const s of slides) {
    const title = cleanText(s?.title, 120);
    const key = title.toLowerCase();
    if (!title || seen.has(key)) continue;
    seen.add(key);
    items.push(title);
  }
  return items;
}

/**
 * @param {unknown[]} rawSlides AI javobidagi massiv
 * @param {string} topic foydalanuvchi kiritgan mavzu (o'zgartirilmaydi)
 * @param {number} count so'ralgan slaydlar soni (5..20)
 */
export function arrangeSlideDeck(rawSlides, topic, count) {
  const slides = (Array.isArray(rawSlides) ? rawSlides : [])
    .map(cleanSlide)
    .filter(Boolean);

  const aiCover = slides.find((s) => s.layout === "cover") || {};
  const aiAgenda = slides.find((s) => s.layout === "agenda") || {};
  const aiConclusion =
    [...slides].reverse().find((s) => s.layout === "conclusion") || null;

  // Asosiy qism: muqova/reja/xulosa bo'lmagan slaydlar, tanish bo'lmagan layout → matn
  const body = slides
    .filter((s) => !FIXED_LAYOUTS.has(s.layout))
    .map((s) => ({
      ...s,
      layout: BODY_LAYOUTS.includes(s.layout) ? s.layout : "split",
    }));

  // Muqova + reja + xulosa = 3 ta; qolgani asosiy qismga
  const bodyLimit = Math.max(1, count - 3);
  const trimmedBody = body.slice(0, bodyLimit);

  const conclusion = {
    ...(aiConclusion || {}),
    layout: "conclusion",
    badge: cleanText(aiConclusion?.badge, 60) || "Xulosa",
    title: cleanText(aiConclusion?.title, 160) || "Xulosa",
    subtitle: cleanText(aiConclusion?.subtitle) || "Asosiy fikrlar va xulosalar",
    bullets: Array.isArray(aiConclusion?.bullets) ? aiConclusion.bullets : [],
    quote: cleanText(aiConclusion?.quote, 400),
  };

  const cover = {
    ...aiCover,
    layout: "cover",
    badge: cleanText(aiCover.badge, 60) || "Taqdimot",
    // Mavzu foydalanuvchi yozganidek qoladi — AI uni qayta nomlay olmaydi
    title: topic,
    subtitle: cleanText(aiCover.subtitle),
    bullets: Array.isArray(aiCover.bullets) ? aiCover.bullets.slice(0, 3) : [],
  };

  const agenda = {
    layout: "agenda",
    badge: cleanText(aiAgenda.badge, 60) || AGENDA_DEFAULTS.badge,
    title: cleanText(aiAgenda.title, 160) || AGENDA_DEFAULTS.title,
    subtitle: cleanText(aiAgenda.subtitle) || AGENDA_DEFAULTS.subtitle,
    bullets: buildAgendaItems([...trimmedBody, conclusion]),
  };

  return [cover, agenda, ...trimmedBody, conclusion].map((s, idx) => ({
    ...s,
    id: idx + 1,
  }));
}
