export function escapeRegex(str = "") {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** MongoDB ObjectId formatidagi (24 ta hex belgi) qatorni tekshiradi. */
export function isValidObjectId(id) {
  return typeof id === "string" && /^[a-f\d]{24}$/i.test(id);
}

/** Sonni [min, max] oralig'iga keltirib, butun songa yaxlitlaydi. */
export function clampInt(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

const APOSTROPHES = "['`´‘’ʻʼ]";

/** Qidiruv ifodasi: "o'zbek", "oʻzbek" va "o‘zbek" bir xil topiladi. */
export function buildSearchRegex(query) {
  return new RegExp(escapeRegex(query).replace(new RegExp(APOSTROPHES, "g"), APOSTROPHES), "i");
}
