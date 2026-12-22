import crypto from "node:crypto";
import JSZip from "jszip";
import { childElements, findAll, findFirst, firstChild, parseXml, textContent } from "./xmlLite.js";

/**
 * PowerPoint (.pptx) dan dars mazmunini ajratish: slaydlar tartibi (presentation.xml),
 * sarlavhalar, matn va ro'yxatlar, jadvallar, diagrammalar (chart) va SmartArt matni,
 * ma'ruzachi izohlari hamda mavzuga oid rasmlar (Gemini'ga ko'rsatish va darsda illyustratsiya).
 */

export class PptxError extends Error {}

const MAX_ENTRIES = 5000;
const MAX_PART_BYTES = 8 * 1024 * 1024;
// Zip-bomba himoyasi: jami o'qiladigan XML hajmi
const MAX_TOTAL_XML_BYTES = 120 * 1024 * 1024;
const MAX_SLIDES = 400;
const IMAGE_MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
const MIN_IMAGE_BYTES = 8 * 1024;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_CHART_POINTS = 40;
// Slayd raqami, sana va pastki yozuv — mazmun emas
const SKIP_PLACEHOLDERS = new Set(["sldNum", "dt", "ftr", "sldImg", "hdr"]);
const TITLE_PLACEHOLDERS = new Set(["title", "ctrTitle"]);

function relsPathFor(partPath) {
  const parts = partPath.split("/");
  const file = parts.pop();
  return [...parts, "_rels", `${file}.rels`].join("/");
}

function resolvePartPath(basePath, target) {
  if (target.startsWith("/")) return target.slice(1);
  const dir = basePath.split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (seg === "..") dir.pop();
    else if (seg && seg !== ".") dir.push(seg);
  }
  return dir.join("/");
}

function uncompressedSize(entry) {
  const size = entry?._data?.uncompressedSize;
  return Number.isFinite(size) ? size : null;
}

async function readPart(zip, path, budget) {
  const entry = zip.file(path);
  if (!entry) return null;
  const declared = uncompressedSize(entry);
  if (declared !== null && declared > MAX_PART_BYTES) return null;
  if (budget.bytes + (declared ?? 0) > MAX_TOTAL_XML_BYTES) {
    throw new PptxError("Fayl haddan tashqari katta yoki buzilgan (siqilgan ma'lumot juda ko'p)");
  }
  const text = await entry.async("string");
  budget.bytes += text.length;
  if (text.length > MAX_PART_BYTES || budget.bytes > MAX_TOTAL_XML_BYTES) return null;
  return text;
}

async function readRels(zip, partPath, budget) {
  const xml = await readPart(zip, relsPathFor(partPath), budget);
  const rels = new Map();
  if (!xml) return rels;
  for (const rel of findAll(parseXml(xml), "Relationship")) {
    const { Id, Type = "", Target = "", TargetMode } = rel.attrs;
    if (!Id || !Target || TargetMode === "External") continue;
    rels.set(Id, { type: Type, path: resolvePartPath(partPath, Target) });
  }
  return rels;
}

function cleanLine(text) {
  return String(text || "")
    // oxlint-disable-next-line no-control-regex -- boshqaruv belgilari ataylab tozalanadi
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ")
    .replace(/[ \t\u00a0]+/g, " ")
    .trim();
}

function paragraphText(p) {
  let out = "";
  for (const c of childElements(p)) {
    if (c.name === "a:r" || c.name === "a:fld") out += textContent(firstChild(c, "a:t"));
    else if (c.name === "a:br") out += "\n";
  }
  return out
    .split("\n")
    .map(cleanLine)
    .filter(Boolean)
    .join(" / ");
}

/** Matn maydoni paragraflari: ro'yxat darajasi chekinish bilan saqlanadi. */
function txBodyLines(txBody) {
  if (!txBody) return [];
  const lines = [];
  for (const p of findAll(txBody, "a:p")) {
    const text = paragraphText(p);
    if (!text) continue;
    const lvl = Number(firstChild(p, "a:pPr")?.attrs?.lvl || 0);
    lines.push(lvl > 0 ? `${"  ".repeat(Math.min(lvl, 4))}- ${text}` : text);
  }
  return lines;
}

function tableLines(tbl) {
  const rows = [];
  for (const tr of findAll(tbl, "a:tr")) {
    const cells = findAll(tr, "a:tc").map((tc) =>
      txBodyLines(firstChild(tc, "a:txBody")).join(" ").trim(),
    );
    if (cells.some(Boolean)) rows.push(cells.join(" | "));
  }
  return rows;
}

function chartSummary(xml) {
  const root = parseXml(xml);
  const title = findAll(findFirst(root, "c:title") || { children: [] }, "a:t")
    .map((t) => cleanLine(textContent(t)))
    .filter(Boolean)
    .join(" ");
  const parts = [];
  let points = 0;
  for (const ser of findAll(root, "c:ser")) {
    const name = cleanLine(textContent(findFirst(firstChild(ser, "c:tx") || { children: [] }, "c:v")));
    const cats = findAll(firstChild(ser, "c:cat") || { children: [] }, "c:v").map((v) =>
      cleanLine(textContent(v)),
    );
    const vals = findAll(firstChild(ser, "c:val") || { children: [] }, "c:v").map((v) =>
      cleanLine(textContent(v)),
    );
    const pairs = [];
    for (let i = 0; i < vals.length && points < MAX_CHART_POINTS; i++, points++) {
      pairs.push(cats[i] ? `${cats[i]}=${vals[i]}` : vals[i]);
    }
    if (name || pairs.length) parts.push(`${name || "Seriya"}: ${pairs.join(", ")}`);
  }
  if (!title && parts.length === 0) return "";
  return `Diagramma${title ? ` "${title}"` : ""}${parts.length ? ` — ${parts.join("; ")}` : ""}`;
}

function smartArtSummary(xml) {
  const texts = findAll(parseXml(xml), "a:t")
    .map((t) => cleanLine(textContent(t)))
    .filter(Boolean);
  return texts.length ? `Sxema: ${texts.join("; ")}` : "";
}

/** Slayd daraxtidagi shakllarni hujjat tartibida yig'adi (guruhlar ichiga ham kiradi). */
function collectShapes(container, out, depth = 0) {
  if (depth > 12) return;
  for (const el of childElements(container)) {
    if (el.name === "p:sp" || el.name === "p:pic" || el.name === "p:graphicFrame") {
      out.push(el);
    } else if (el.name === "p:grpSp") {
      collectShapes(el, out, depth + 1);
    } else if (el.name === "mc:AlternateContent") {
      const branch = firstChild(el, "mc:Choice") || firstChild(el, "mc:Fallback");
      if (branch) collectShapes(branch, out, depth + 1);
    }
  }
}

function placeholderType(shape) {
  const ph = findFirst(shape, "p:ph");
  if (!ph) return null;
  return ph.attrs.type || "body";
}

async function readSlide({ zip, slidePath, budget }) {
  const xml = await readPart(zip, slidePath, budget);
  if (!xml) return null;
  const root = parseXml(xml);
  const sld = findFirst(root, "p:sld");
  const hidden = sld?.attrs?.show === "0";
  const rels = await readRels(zip, slidePath, budget);
  const spTree = findFirst(root, "p:spTree");
  const shapes = [];
  if (spTree) collectShapes(spTree, shapes);

  let title = "";
  const lines = [];
  const imagePaths = [];
  // Sarlavha joy egasisiz yasalgan slaydlar uchun: birinchi bir qatorli qisqa matn maydoni
  let firstTextShape = null;

  for (const shape of shapes) {
    for (const blip of findAll(shape, "a:blip")) {
      const rel = rels.get(blip.attrs["r:embed"]);
      if (rel && /\/image$/.test(rel.type)) imagePaths.push(rel.path);
    }
    if (shape.name === "p:sp") {
      const ph = placeholderType(shape);
      if (ph && SKIP_PLACEHOLDERS.has(ph)) continue;
      const shapeLines = txBodyLines(firstChild(shape, "p:txBody"));
      if (shapeLines.length === 0) continue;
      if (ph && TITLE_PLACEHOLDERS.has(ph) && !title) {
        title = shapeLines.join(" ").replace(/\s*\/\s*/g, " ").trim();
      } else {
        if (!firstTextShape) firstTextShape = { start: lines.length, lines: shapeLines };
        lines.push(...shapeLines);
      }
    } else if (shape.name === "p:graphicFrame") {
      const data = findFirst(shape, "a:graphicData");
      const uri = data?.attrs?.uri || "";
      if (uri.includes("/table")) {
        const rows = tableLines(findFirst(data, "a:tbl"));
        if (rows.length) lines.push("Jadval:", ...rows.map((r) => `  ${r}`));
      } else if (uri.includes("/chart")) {
        const rel = rels.get(findFirst(data, "c:chart")?.attrs?.["r:id"]);
        const chartXml = rel ? await readPart(zip, rel.path, budget) : null;
        const summary = chartXml ? chartSummary(chartXml) : "";
        if (summary) lines.push(summary);
      } else if (uri.includes("/diagram")) {
        const rel = rels.get(findFirst(data, "dgm:relIds")?.attrs?.["r:dm"]);
        const dataXml = rel ? await readPart(zip, rel.path, budget) : null;
        const summary = dataXml ? smartArtSummary(dataXml) : "";
        if (summary) lines.push(summary);
      }
    }
  }

  if (
    !title &&
    firstTextShape &&
    firstTextShape.start === 0 &&
    firstTextShape.lines.length === 1 &&
    firstTextShape.lines[0].length <= 100
  ) {
    title = lines.shift();
  }

  // Ma'ruzachi izohlari — ko'pincha eng batafsil tushuntirish shu yerda bo'ladi
  let notes = "";
  const notesRel = [...rels.values()].find((r) => /\/notesSlide$/.test(r.type));
  if (notesRel) {
    const notesXml = await readPart(zip, notesRel.path, budget);
    if (notesXml) {
      const noteShapes = [];
      const notesTree = findFirst(parseXml(notesXml), "p:spTree");
      if (notesTree) collectShapes(notesTree, noteShapes);
      notes = noteShapes
        .filter((s) => s.name === "p:sp" && !SKIP_PLACEHOLDERS.has(placeholderType(s) || ""))
        .flatMap((s) => txBodyLines(firstChild(s, "p:txBody")))
        .filter((line) => !/^\d+$/.test(line))
        .join("\n");
    }
  }

  return { hidden, title, lines, notes, imagePaths };
}

/** presentation.xml dagi haqiqiy slayd tartibi; topilmasa — fayl raqami bo'yicha. */
async function slideOrder(zip, budget) {
  const presPath = "ppt/presentation.xml";
  const presXml = await readPart(zip, presPath, budget);
  if (presXml) {
    const rels = await readRels(zip, presPath, budget);
    const ordered = findAll(parseXml(presXml), "p:sldId")
      .map((el) => rels.get(el.attrs["r:id"])?.path)
      .filter((path) => path && zip.file(path));
    if (ordered.length) return ordered;
  }
  return Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)[1]) - Number(/(\d+)\.xml$/.exec(b)[1]));
}

function slideBlock({ title, lines, notes }) {
  const parts = [];
  if (lines.length) parts.push(lines.join("\n"));
  if (notes) parts.push(`Ma'ruzachi izohi: ${notes}`);
  return { title, text: parts.join("\n") };
}

/**
 * @returns {Promise<{unitType: "slide", unitCount: number, units: Array, images: Array,
 *   warnings: string[], textChars: number}>}
 */
export async function extractPptx(buffer, { maxImages = 12 } = {}) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new PptxError("PowerPoint faylini ochib bo'lmadi — fayl buzilgan bo'lishi mumkin");
  }
  const entries = Object.keys(zip.files);
  if (entries.length > MAX_ENTRIES) {
    throw new PptxError("Fayl tuzilishi juda murakkab yoki buzilgan");
  }
  const budget = { bytes: 0 };
  const contentTypes = await readPart(zip, "[Content_Types].xml", budget);
  if (!contentTypes || !/presentationml\./.test(contentTypes) || !zip.file("ppt/presentation.xml")) {
    throw new PptxError("Bu fayl PowerPoint taqdimoti emas");
  }

  const order = (await slideOrder(zip, budget)).slice(0, MAX_SLIDES);
  if (order.length === 0) throw new PptxError("Taqdimotda slaydlar topilmadi");

  const units = [];
  const mediaUsage = new Map(); // media yo'li -> { slides: Set<n>, first: n }
  let hiddenCount = 0;
  let emptyCount = 0;

  for (let i = 0; i < order.length; i++) {
    const n = i + 1;
    const slide = await readSlide({ zip, slidePath: order[i], budget });
    if (!slide) continue;
    if (slide.hidden) {
      hiddenCount += 1;
      continue;
    }
    for (const path of slide.imagePaths) {
      const usage = mediaUsage.get(path) || { slides: new Set(), first: n };
      usage.slides.add(n);
      mediaUsage.set(path, usage);
    }
    const block = slideBlock(slide);
    if (!block.title && !block.text) {
      emptyCount += 1;
      // Faqat rasmdan iborat slayd: rasm tanlovida hisobga olinadi, matn birligi qo'shilmaydi
      continue;
    }
    units.push({ n, title: block.title.slice(0, 300), text: block.text.slice(0, 6000) });
  }

  const visibleSlides = order.length - hiddenCount;
  const images = await pickImages(zip, mediaUsage, visibleSlides, maxImages);
  const textChars = units.reduce((sum, u) => sum + u.title.length + u.text.length, 0);

  const warnings = [];
  if (order.length >= MAX_SLIDES) {
    warnings.push(`Taqdimot juda uzun — faqat dastlabki ${MAX_SLIDES} ta slayd o'qildi.`);
  }
  if (hiddenCount > 0) warnings.push(`${hiddenCount} ta yashirin slayd o'tkazib yuborildi.`);
  if (emptyCount > 0) {
    warnings.push(`${emptyCount} ta slaydda matn yo'q (faqat rasm) — ular rasmlar orqali tahlil qilinadi.`);
  }

  if (textChars < 40 && images.length === 0) {
    throw new PptxError(
      "Slaydlarda o'qiladigan matn topilmadi. Taqdimotni PDF ko'rinishida saqlab yuklang.",
    );
  }

  // Birlik raqami — taqdimotdagi haqiqiy slayd raqami (yashirinlar ham sanaladi), shuning uchun
  // manba havolalarini tekshirish uchun jami slaydlar soni qaytariladi
  return { unitType: "slide", unitCount: order.length, units, images, warnings, textChars };
}

/**
 * Darsga oid rasmlar: logotip/fon kabi ko'p slaydda takrorlanadiganlar, juda kichik (ikonka)
 * va juda katta fayllar tashlanadi; har bir slayddan ko'pi bilan 2 ta, kattaroqlari ustun.
 */
async function pickImages(zip, mediaUsage, visibleSlides, maxImages) {
  const maxShare = Math.max(3, Math.ceil(visibleSlides * 0.4));
  const candidates = [];
  for (const [path, usage] of mediaUsage) {
    const ext = (/\.([a-z0-9]+)$/i.exec(path)?.[1] || "").toLowerCase();
    const mimeType = IMAGE_MIME[ext];
    const entry = zip.file(path);
    if (!mimeType || !entry || usage.slides.size > maxShare) continue;
    const size = uncompressedSize(entry);
    if (size !== null && (size < MIN_IMAGE_BYTES || size > MAX_IMAGE_BYTES)) continue;
    candidates.push({ path, mimeType, unit: usage.first, size: size ?? 0 });
  }
  candidates.sort((a, b) => b.size - a.size);

  const perSlide = new Map();
  const picked = [];
  const seen = new Set();
  for (const c of candidates) {
    if (picked.length >= maxImages) break;
    if ((perSlide.get(c.unit) || 0) >= 2) continue;
    const buffer = await zip.file(c.path).async("nodebuffer");
    if (buffer.length < MIN_IMAGE_BYTES || buffer.length > MAX_IMAGE_BYTES) continue;
    const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
    if (seen.has(sha256)) continue;
    seen.add(sha256);
    perSlide.set(c.unit, (perSlide.get(c.unit) || 0) + 1);
    picked.push({ unit: c.unit, mimeType: c.mimeType, buffer, size: buffer.length });
  }
  // Dars tartibida (slayd raqami bo'yicha) va barqaror identifikatorlar bilan
  picked.sort((a, b) => a.unit - b.unit);
  return picked.map((img, i) => ({ ...img, id: `img${i + 1}` }));
}
