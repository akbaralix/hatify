/**
 * PDF faylini Gemini'ga yuborishdan oldin tez tekshirish: haqiqatan PDF ekanligi, to'liq
 * yuklanganligi (%%EOF), shifrlanganligi va sahifalar soni (taxminiy). To'liq PDF tahlili
 * (matn, jadval, rasm) Gemini'da bajariladi — serverda og'ir kutubxona kerak emas.
 */

export class PdfError extends Error {}

export const MAX_PDF_PAGES = 300;

const PAGE_RE = /\/Type\s*\/Page(?![A-Za-z])/g;
const COUNT_RE = /\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages\b/g;

export function looksLikePdf(buffer) {
  return buffer.subarray(0, 1024).toString("latin1").includes("%PDF-");
}

/**
 * @returns {{ pageCount: number|null, encrypted: boolean, warnings: string[] }}
 */
export function inspectPdf(buffer) {
  if (!looksLikePdf(buffer)) {
    throw new PdfError("Fayl PDF formatida emas yoki buzilgan");
  }
  const tail = buffer.subarray(Math.max(0, buffer.length - 64 * 1024)).toString("latin1");
  if (!tail.includes("%%EOF")) {
    throw new PdfError("PDF fayli to'liq emas yoki buzilgan. Faylni qayta saqlab yuklang.");
  }

  const text = buffer.toString("latin1");
  const warnings = [];

  // Shifrlash: trailer yoki xref-oqim lug'atida /Encrypt havolasi
  const encrypted = /\/Encrypt\s+\d+\s+\d+\s+R/.test(text);
  if (encrypted) {
    warnings.push(
      "PDF himoyalangan (shifrlangan). Agar mazmun o'qilmasa — himoyasiz nusxasini yuklang.",
    );
  }

  // Sahifalar soni: /Pages tugunidagi eng katta /Count (ildiz) yoki /Type /Page soni.
  // Siqilgan obyekt oqimlarida ikkalasi ham ko'rinmasligi mumkin — unda null.
  let maxCount = 0;
  COUNT_RE.lastIndex = 0;
  let m;
  while ((m = COUNT_RE.exec(text)) !== null) {
    const value = Number(m[1] || m[2]);
    if (Number.isFinite(value) && value > maxCount && value < 100000) maxCount = value;
  }
  const pageObjects = (text.match(PAGE_RE) || []).length;
  const pageCount = maxCount || pageObjects || null;

  if (pageCount !== null && pageCount > MAX_PDF_PAGES) {
    throw new PdfError(
      `PDF juda katta (${pageCount} sahifa). Bitta dars uchun ${MAX_PDF_PAGES} sahifagacha bo'lgan qismini yuklang.`,
    );
  }

  return { pageCount, encrypted, warnings };
}
