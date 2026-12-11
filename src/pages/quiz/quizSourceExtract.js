/**
 * "Slayddan viktorina": AI'ga yuboriladigan materialni tayyorlash.
 *
 * - PPTX: brauzerning o'zida ochiladi (zip ichidagi slayd XML'laridan matn olinadi) —
 *   serverga og'ir fayl emas, faqat matn ketadi.
 * - PDF: base64 ko'rinishida yuboriladi, Gemini uni o'zi o'qiydi (rasm, jadval va
 *   skanerlangan sahifalar bilan birga).
 * - Hatify slaydlari: saqlangan taqdimot maydonlaridan matn yig'iladi.
 */

export const MAX_SOURCE_TEXT_CHARS = 60000;
export const MAX_PDF_BYTES = 8 * 1024 * 1024;
const MAX_PPTX_BYTES = 50 * 1024 * 1024;
const MIN_SOURCE_TEXT_CHARS = 80;

export const SOURCE_FILE_ACCEPT =
  ".pptx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation";

class SourceError extends Error {}

function fileExtension(name) {
  const match = /\.([a-z0-9]+)$/i.exec(String(name || ""));
  return match ? match[1].toLowerCase() : "";
}

/** Fayl nomidan kengaytmasiz sarlavha ("Fizika 7-dars.pptx" → "Fizika 7-dars"). */
export function baseFileName(name) {
  return String(name || "").replace(/\.[^.]+$/, "").trim();
}

function slideNumber(path) {
  return Number(/(\d+)\.xml$/.exec(path)?.[1] || 0);
}

/** Bitta slayd XML'idan paragraflar bo'yicha matn ("a:p" → qator, "a:t" → bo'lak). */
function slideXmlToText(xml) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const lines = [];
  for (const paragraph of doc.getElementsByTagName("a:p")) {
    const text = Array.from(paragraph.getElementsByTagName("a:t"))
      .map((node) => node.textContent || "")
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (text) lines.push(text);
  }
  return lines.join("\n");
}

async function extractPptxText(file) {
  const { default: JSZip } = await import("jszip");
  let zip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new SourceError("PPTX faylni ochib bo'lmadi — fayl buzilgan bo'lishi mumkin");
  }

  const readGroup = async (pattern) => {
    const paths = Object.keys(zip.files)
      .filter((path) => pattern.test(path))
      .sort((a, b) => slideNumber(a) - slideNumber(b));
    const texts = await Promise.all(
      paths.map(async (path) => slideXmlToText(await zip.file(path).async("string"))),
    );
    return new Map(paths.map((path, i) => [slideNumber(path), texts[i]]));
  };

  const slides = await readGroup(/^ppt\/slides\/slide\d+\.xml$/);
  if (slides.size === 0) {
    throw new SourceError("Faylda slaydlar topilmadi");
  }
  // Ma'ruzachi izohlari ko'pincha eng ko'p ma'lumot saqlaydi
  const notes = await readGroup(/^ppt\/notesSlides\/notesSlide\d+\.xml$/);

  const blocks = [];
  let index = 0;
  for (const [number, text] of slides) {
    index += 1;
    const note = (notes.get(number) || "")
      .split("\n")
      // izoh sahifasidagi yolg'iz slayd raqamini tashlab yuboramiz
      .filter((line) => !/^\d+$/.test(line))
      .join("\n")
      .trim();
    if (!text && !note) continue;
    let block = `--- ${index}-slayd ---\n${text}`;
    if (note) block += `\nIzoh: ${note}`;
    blocks.push(block);
  }
  return blocks.join("\n\n");
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new SourceError("Faylni o'qib bo'lmadi"));
    reader.readAsDataURL(file);
  });
}

function ensureEnoughText(text) {
  const clean = text.trim();
  if (clean.length < MIN_SOURCE_TEXT_CHARS) {
    throw new SourceError(
      "Slaydlarda matn juda kam. Matnli slaydlar tanlang yoki faylni PDF ko'rinishida yuklang.",
    );
  }
  return {
    sourceText: clean.slice(0, MAX_SOURCE_TEXT_CHARS),
    truncated: clean.length > MAX_SOURCE_TEXT_CHARS,
  };
}

/**
 * Tanlangan faylni AI so'roviga tayyorlaydi:
 * PPTX → { sourceText }, PDF → { sourceFile: { mimeType, data } }.
 */
export async function prepareSourceFromFile(file) {
  const ext = fileExtension(file?.name);
  if (ext === "ppt") {
    throw new SourceError(
      "Eski .ppt formati qo'llab-quvvatlanmaydi. PowerPoint'da .pptx yoki PDF qilib saqlang.",
    );
  }
  if (ext === "pdf" || file?.type === "application/pdf") {
    if (file.size > MAX_PDF_BYTES) {
      throw new SourceError("PDF hajmi 8 MB dan oshmasligi kerak");
    }
    const data = await readFileAsBase64(file);
    return { sourceFile: { mimeType: "application/pdf", data } };
  }
  if (ext === "pptx") {
    if (file.size > MAX_PPTX_BYTES) {
      throw new SourceError("PPTX hajmi 50 MB dan oshmasligi kerak");
    }
    return ensureEnoughText(await extractPptxText(file));
  }
  throw new SourceError("Faqat .pptx yoki .pdf fayl yuklang");
}

/** Hatify'da saqlangan taqdimotdan matn yig'adi. */
export function prepareSourceFromDeck(deck) {
  const slides = Array.isArray(deck?.slides) ? deck.slides : [];
  const join = (...parts) =>
    parts
      .flat()
      .map((part) => String(part ?? "").trim())
      .filter(Boolean)
      .join(" — ");

  const blocks = slides.map((slide, i) => {
    const lines = [
      slide.badge,
      slide.title,
      slide.subtitle,
      ...(slide.bullets || []),
      ...(slide.cards || []).map((c) => join(c.title, c.desc)),
      ...(slide.stats || []).map((s) => join(s.value, s.label, s.desc)),
      ...(slide.steps || []).map((s) => join(s.step, s.title, s.desc)),
      ...(slide.columns || []).map((c) => join(c.title, c.points || [])),
      slide.quote,
    ]
      .map((line) => String(line ?? "").trim())
      .filter(Boolean);
    return lines.length ? `--- ${i + 1}-slayd ---\n${lines.join("\n")}` : "";
  });

  const header = deck?.title ? `Taqdimot: ${deck.title}\n\n` : "";
  return ensureEnoughText(header + blocks.filter(Boolean).join("\n\n"));
}

export function isSourceError(err) {
  return err instanceof SourceError;
}
