import { readCfb } from "./cfbReader.js";

/**
 * Eski PowerPoint 97-2003 (.ppt, [MS-PPT]) dan slaydlar matnini ajratish.
 *
 * To'g'ri yo'l: "Current User" → oxirgi UserEditAtom → PersistDirectory xaritasi →
 * DocumentContainer → SlideListWithText (slaydlar tartibi va joy egalari matni) → har bir
 * Slide konteyneridagi matn maydonlari. Fayl tuzilishi buzilgan bo'lsa — butun oqimdagi
 * matn yozuvlari ketma-ket yig'iladi (hech bo'lmasa mazmun yo'qolmasin).
 */

export class PptError extends Error {}

const RT = {
  Document: 0x03e8,
  Slide: 0x03ee,
  SlidePersistAtom: 0x03f3,
  SlideListWithText: 0x0ff0,
  TextHeaderAtom: 0x0f9f,
  TextCharsAtom: 0x0fa0,
  TextBytesAtom: 0x0fa8,
  UserEditAtom: 0x0ff5,
  PersistDirectoryAtom: 0x1772,
};
const TITLE_TYPES = new Set([0, 6]); // Tx_TYPE_TITLE, Tx_TYPE_CENTERTITLE
const NOTES_TYPE = 2;
const ENCRYPTED_HEADER_TOKEN = 0xf3d1c4df;
const MAX_DEPTH = 48;
const MAX_RECORDS = 400000;
const MAX_SLIDES = 400;

function header(buf, off) {
  if (off < 0 || off + 8 > buf.length) return null;
  const verInst = buf.readUInt16LE(off);
  return {
    ver: verInst & 0x0f,
    inst: verInst >> 4,
    type: buf.readUInt16LE(off + 2),
    len: buf.readUInt32LE(off + 4),
    off,
    data: off + 8,
  };
}

function* children(buf, rec) {
  const end = Math.min(rec.data + rec.len, buf.length);
  let p = rec.data;
  while (p + 8 <= end) {
    const h = header(buf, p);
    if (!h || h.data + h.len > end) return;
    yield h;
    p = h.data + h.len;
  }
}

function decodeText(buf, rec) {
  const end = Math.min(rec.data + rec.len, buf.length);
  const raw =
    rec.type === RT.TextCharsAtom
      ? buf.subarray(rec.data, end - ((end - rec.data) % 2)).toString("utf16le")
      : buf.subarray(rec.data, end).toString("latin1");
  return raw
    // oxlint-disable-next-line no-control-regex -- boshqaruv belgilari ataylab tozalanadi
    .replace(/[\r\u000b]/g, "\n")
    // oxlint-disable-next-line no-control-regex -- boshqaruv belgilari ataylab tozalanadi
    .replace(/[\u0000-\u0008\u000c\u000e-\u001f]/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function isText(rec) {
  return rec.type === RT.TextCharsAtom || rec.type === RT.TextBytesAtom;
}

/** Konteyner ichidagi barcha matn yozuvlari (ichma-ich, hujjat tartibida). */
function collectTexts(buf, rec, out, state, depth = 0) {
  if (depth > MAX_DEPTH) return;
  for (const child of children(buf, rec)) {
    if (++state.count > MAX_RECORDS) return;
    if (isText(child)) {
      const text = decodeText(buf, child);
      if (text) out.push(text);
    } else if (child.ver === 0x0f) {
      collectTexts(buf, child, out, state, depth + 1);
    }
  }
}

/** UserEdit zanjiri bo'ylab persistId → oqimdagi joylashuv xaritasi (yangi tahrir ustun). */
function buildPersistMap(doc, offsetToCurrentEdit) {
  const map = new Map();
  let docPersistIdRef = null;
  let offset = offsetToCurrentEdit;
  const visited = new Set();
  while (offset > 0 && !visited.has(offset) && visited.size < 512) {
    visited.add(offset);
    const edit = header(doc, offset);
    if (!edit || edit.type !== RT.UserEditAtom || edit.data + 0x1c > doc.length) {
      throw new PptError("UserEditAtom topilmadi");
    }
    if (edit.len >= 0x20) {
      // encryptSessionPersistIdRef faqat shifrlangan hujjatda bo'ladi
      throw new PptError("ENCRYPTED");
    }
    const offsetLastEdit = doc.readUInt32LE(edit.data + 8);
    const offsetPersistDirectory = doc.readUInt32LE(edit.data + 12);
    if (docPersistIdRef === null) docPersistIdRef = doc.readUInt32LE(edit.data + 16);

    const dir = header(doc, offsetPersistDirectory);
    if (!dir || dir.type !== RT.PersistDirectoryAtom) throw new PptError("PersistDirectory topilmadi");
    const end = Math.min(dir.data + dir.len, doc.length);
    let p = dir.data;
    while (p + 4 <= end) {
      const packed = doc.readUInt32LE(p);
      const persistId = packed & 0xfffff;
      const count = packed >>> 20;
      p += 4;
      for (let i = 0; i < count && p + 4 <= end; i++, p += 4) {
        if (!map.has(persistId + i)) map.set(persistId + i, doc.readUInt32LE(p));
      }
    }
    offset = offsetLastEdit;
  }
  return { map, docPersistIdRef };
}

function structuredSlides(doc, currentUser) {
  if (!currentUser || currentUser.length < 20) throw new PptError("Current User oqimi yo'q");
  const headerToken = currentUser.readUInt32LE(12);
  if (headerToken === ENCRYPTED_HEADER_TOKEN) throw new PptError("ENCRYPTED");
  const offsetToCurrentEdit = currentUser.readUInt32LE(16);

  const { map, docPersistIdRef } = buildPersistMap(doc, offsetToCurrentEdit);
  const docRec = header(doc, map.get(docPersistIdRef) ?? -1);
  if (!docRec || docRec.type !== RT.Document) throw new PptError("Document konteyneri topilmadi");

  const slides = [];
  for (const child of children(doc, docRec)) {
    if (child.type !== RT.SlideListWithText || child.inst !== 0) continue;
    let current = null;
    let textType = 1;
    for (const rec of children(doc, child)) {
      if (rec.type === RT.SlidePersistAtom) {
        current = { persistIdRef: doc.readUInt32LE(rec.data), title: "", texts: [] };
        slides.push(current);
        textType = 1;
      } else if (rec.type === RT.TextHeaderAtom && rec.len >= 4) {
        textType = doc.readUInt32LE(rec.data);
      } else if (current && isText(rec)) {
        const text = decodeText(doc, rec);
        if (!text || textType === NOTES_TYPE) continue;
        if (TITLE_TYPES.has(textType) && !current.title) current.title = text.replace(/\n/g, " ");
        else current.texts.push(text);
      }
    }
  }

  // Joy egasi bo'lmagan matn maydonlari (OfficeArt ClientTextbox) slayd konteynerlarida
  for (const slide of slides) {
    const rec = header(doc, map.get(slide.persistIdRef) ?? -1);
    if (!rec || rec.type !== RT.Slide) continue;
    const extra = [];
    collectTexts(doc, rec, extra, { count: 0 });
    const known = new Set([slide.title, ...slide.texts]);
    for (const text of extra) {
      if (!known.has(text)) {
        known.add(text);
        slide.texts.push(text);
      }
    }
  }
  return slides;
}

/** Zaxira: butun oqimdagi matn yozuvlari, slayd konteynerlari bo'yicha guruhlab. */
function fallbackSlides(doc) {
  const slides = [];
  const state = { count: 0 };
  let p = 0;
  while (p + 8 <= doc.length && state.count < MAX_RECORDS) {
    const rec = header(doc, p);
    if (!rec || rec.data + rec.len > doc.length) break;
    const texts = [];
    if (rec.type === RT.Slide) {
      collectTexts(doc, rec, texts, state);
      if (texts.length) slides.push({ title: "", texts });
    } else if (rec.ver === 0x0f && rec.type === RT.Document) {
      // Hujjat ichidagi slaydlar ro'yxati (joy egalari matni)
      for (const child of children(doc, rec)) {
        if (child.type !== RT.SlideListWithText || child.inst !== 0) continue;
        let current = null;
        for (const r of children(doc, child)) {
          if (r.type === RT.SlidePersistAtom) {
            current = { title: "", texts: [] };
            slides.push(current);
          } else if (current && isText(r)) {
            const text = decodeText(doc, r);
            if (text) current.texts.push(text);
          }
        }
      }
    }
    p = rec.data + rec.len;
  }
  return slides;
}

export function extractPpt(buffer) {
  let cfb;
  try {
    cfb = readCfb(buffer);
  } catch {
    throw new PptError("PowerPoint faylini ochib bo'lmadi — fayl buzilgan bo'lishi mumkin");
  }
  if (cfb.has("EncryptedPackage") || cfb.has("EncryptionInfo")) {
    throw new PptError("Fayl parol bilan himoyalangan. Parolni olib tashlab qayta yuklang.");
  }
  const doc = cfb.getStream("PowerPoint Document");
  if (!doc) throw new PptError("Bu fayl PowerPoint taqdimoti emas");

  let slides;
  const warnings = [];
  try {
    slides = structuredSlides(doc, cfb.getStream("Current User"));
  } catch (err) {
    if (err.message === "ENCRYPTED") {
      throw new PptError("Fayl parol bilan himoyalangan. Parolni olib tashlab qayta yuklang.");
    }
    slides = null;
  }
  if (!slides || slides.every((s) => !s.title && s.texts.length === 0)) {
    slides = fallbackSlides(doc);
    if (slides.length) {
      warnings.push("Fayl tuzilishi to'liq o'qilmadi — slaydlar tartibi taxminiy bo'lishi mumkin.");
    }
  }

  const units = [];
  slides.slice(0, MAX_SLIDES).forEach((slide, i) => {
    const title = (slide.title || "").slice(0, 300);
    const text = slide.texts.join("\n").slice(0, 6000);
    if (title || text) units.push({ n: i + 1, title, text });
  });
  const textChars = units.reduce((sum, u) => sum + u.title.length + u.text.length, 0);
  if (textChars < 40) {
    throw new PptError(
      "Slaydlarda o'qiladigan matn topilmadi. Taqdimotni PDF yoki PPTX ko'rinishida saqlab yuklang.",
    );
  }
  if (slides.length > MAX_SLIDES) {
    warnings.push(`Taqdimot juda uzun — faqat dastlabki ${MAX_SLIDES} ta slayd o'qildi.`);
  }
  warnings.push("Eski .ppt formatidagi rasmlar tahlilga kiritilmaydi — faqat matn o'qildi.");

  return {
    unitType: "slide",
    unitCount: Math.min(slides.length, MAX_SLIDES),
    units,
    images: [],
    warnings,
    textChars,
  };
}
