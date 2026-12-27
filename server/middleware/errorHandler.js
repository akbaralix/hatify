const DB_OFFLINE_RE = /buffering timed out|Client must be connected|ECONNREFUSED/i;

function isDbOfflineError(err) {
  return (
    err?.name === "MongooseServerSelectionError" ||
    err?.name === "MongoNetworkError" ||
    err?.name === "MongoNotConnectedError" ||
    DB_OFFLINE_RE.test(String(err?.message || ""))
  );
}

const DB_OFFLINE_MESSAGE = "Serverda vaqtincha uzilish. Birozdan so'ng qayta urinib ko'ring.";

/** Baza bilan aloqa yo'q: ma'lumot o'qib yoki saqlab bo'lmaydi. Mijoz `offline` bo'yicha taniydi. */
export function sendDbOffline(res) {
  res.set("Retry-After", "5");
  return res.status(503).json({
    success: false,
    offline: true,
    error: DB_OFFLINE_MESSAGE,
    message: DB_OFFLINE_MESSAGE,
  });
}

/** Mavjud bo'lmagan API yo'llari uchun JSON 404. */
export function apiNotFound(req, res) {
  res.status(404).json({
    success: false,
    error: "So'ralgan API manzili topilmadi",
  });
}

/**
 * Markazlashgan xato ishlovchi: har doim JSON qaytaradi va ichki tafsilotlarni
 * (stack trace, DB xabarlari) mijozga oshkor qilmaydi.
 */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  // express.json() noto'g'ri JSON yoki juda katta tanani rad etganda
  if (err?.type === "entity.parse.failed") {
    return res
      .status(400)
      .json({ success: false, error: "So'rov tanasi noto'g'ri JSON formatda" });
  }
  if (err?.type === "entity.too.large") {
    return res
      .status(413)
      .json({ success: false, error: "So'rov hajmi juda katta" });
  }

  if (isDbOfflineError(err)) {
    console.warn("Ma'lumotlar bazasi bilan aloqa yo'q:", err.message);
    return sendDbOffline(res);
  }

  const status =
    Number.isInteger(err?.status) && err.status >= 400 && err.status < 600
      ? err.status
      : 500;

  if (status >= 500) {
    console.error(`[${req.method} ${req.originalUrl}]`, err);
  }

  return res.status(status).json({
    success: false,
    error: status >= 500 ? "Serverda kutilmagan xatolik yuz berdi" : err.message,
  });
}
