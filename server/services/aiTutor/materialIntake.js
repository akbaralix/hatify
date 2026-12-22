import crypto from "node:crypto";
import path from "node:path";
import { isCfb } from "./cfbReader.js";
import { inspectPdf, looksLikePdf } from "./pdfInspect.js";
import { extractPptx } from "./pptxExtract.js";
import { extractPpt } from "./pptExtract.js";

/**
 * Yuklangan faylni qabul qilish: turini kengaytma va ichki imzo (magic bytes) bo'yicha
 * aniqlash, hajm cheklovlari, bo'sh/buzilgan/qo'llab-quvvatlanmaydigan fayllarni rad etish
 * va slaydlar matnini ajratish. PDF mazmuni keyin Gemini tahlilida o'qiladi.
 */

export class IntakeError extends Error {
  constructor(message, status = 400, code = "INVALID_FILE") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const MB = 1024 * 1024;
export const MATERIAL_LIMITS = Object.freeze({
  pdf: 25 * MB,
  pptx: 50 * MB,
  ppt: 30 * MB,
});
export const MAX_UPLOAD_BYTES = Math.max(...Object.values(MATERIAL_LIMITS));
export const MAX_MATERIALS_PER_SESSION = 5;
// Bir sessiyadagi barcha materiallar matni (Gemini kontekstini tejash va sifat uchun)
export const MAX_SESSION_TEXT_CHARS = 400_000;

const MIME_BY_KIND = {
  pdf: "application/pdf",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ppt: "application/vnd.ms-powerpoint",
};
const KIND_LABEL = { pdf: "PDF", pptx: "PowerPoint (PPTX)", ppt: "PowerPoint (PPT)" };

/** Foydalanuvchi bergan fayl nomini xavfsiz ko'rinishga keltiradi. */
export function cleanFileName(raw) {
  const base = path.basename(String(raw || "").replace(/\\/g, "/"));
  const cleaned = base
    // oxlint-disable-next-line no-control-regex -- boshqaruv belgilari ataylab tozalanadi
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  return cleaned || "material";
}

function extensionKind(name) {
  const ext = path.extname(name).toLowerCase();
  if (ext === ".pdf") return "pdf";
  if (ext === ".pptx") return "pptx";
  if (ext === ".ppt") return "ppt";
  return null;
}

/** Ichki imzo bo'yicha tur: PDF, ZIP (OOXML) yoki OLE (eski Office). */
function sniffKind(buffer) {
  if (looksLikePdf(buffer)) return "pdf";
  if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04) {
    return "zip";
  }
  if (isCfb(buffer)) return "cfb";
  return null;
}

function formatMb(bytes) {
  return `${Math.round((bytes / MB) * 10) / 10} MB`;
}

/**
 * @param {Buffer} buffer
 * @param {string} rawName
 * @returns {Promise<{ kind, name, mimeType, size, sha256, unitType, unitCount, units, images, warnings, textChars }>}
 */
export async function inspectMaterial(buffer, rawName) {
  const name = cleanFileName(rawName);
  const declaredKind = extensionKind(name);
  if (!declaredKind) {
    throw new IntakeError(
      "Faqat PDF, PPT yoki PPTX fayllarini yuklash mumkin.",
      415,
      "UNSUPPORTED_TYPE",
    );
  }
  if (!buffer || buffer.length === 0) {
    throw new IntakeError("Fayl bo'sh. Boshqa faylni tanlang.", 400, "EMPTY_FILE");
  }
  const limit = MATERIAL_LIMITS[declaredKind];
  if (buffer.length > limit) {
    throw new IntakeError(
      `${KIND_LABEL[declaredKind]} fayli ${formatMb(limit)} dan oshmasligi kerak (yuklangani: ${formatMb(buffer.length)}).`,
      413,
      "FILE_TOO_LARGE",
    );
  }

  const sniffed = sniffKind(buffer);
  let kind = declaredKind;
  // Kengaytma noto'g'ri bo'lsa (masalan, .ppt nomli .pptx) — haqiqiy formatga qarab ishlaymiz
  if (sniffed === "pdf") kind = "pdf";
  else if (sniffed === "zip" && declaredKind !== "pdf") kind = "pptx";
  else if (sniffed === "cfb" && declaredKind !== "pdf") kind = "ppt";
  else {
    throw new IntakeError(
      declaredKind === "pdf"
        ? "Fayl PDF formatida emas yoki buzilgan."
        : "Fayl PowerPoint formatida emas yoki buzilgan.",
      422,
      "CORRUPTED_FILE",
    );
  }
  if (buffer.length > MATERIAL_LIMITS[kind]) {
    throw new IntakeError(
      `${KIND_LABEL[kind]} fayli ${formatMb(MATERIAL_LIMITS[kind])} dan oshmasligi kerak.`,
      413,
      "FILE_TOO_LARGE",
    );
  }

  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const base = { kind, name, mimeType: MIME_BY_KIND[kind], size: buffer.length, sha256 };

  try {
    if (kind === "pdf") {
      const info = inspectPdf(buffer);
      return {
        ...base,
        unitType: "page",
        unitCount: info.pageCount || 0,
        units: [],
        images: [],
        warnings: info.warnings,
        textChars: 0,
      };
    }
    const extracted = kind === "pptx" ? await extractPptx(buffer) : extractPpt(buffer);
    return { ...base, ...extracted };
  } catch (err) {
    if (err instanceof IntakeError) throw err;
    if (err?.name === "RangeError" || !err?.message) {
      throw new IntakeError("Faylni o'qib bo'lmadi — u buzilgan bo'lishi mumkin.", 422, "CORRUPTED_FILE");
    }
    // Extractor xatolari foydalanuvchi uchun yozilgan (o'zbekcha)
    throw new IntakeError(err.message, 422, "CORRUPTED_FILE");
  }
}
