/**
 * Bir vaqtda bajarilayotgan og'ir so'rovlar sonini cheklaydi (masalan, AI generatsiya:
 * har biri o'nlab MB xotira va uzoq tashqi so'rov). Chegara to'lsa so'rov kutmaydi —
 * darhol 503 qaytadi, mijoz birozdan so'ng qayta urinadi. Bitta server jarayoni uchun.
 */
export function createConcurrencyGate({
  max,
  message = "Server hozir band. Bir necha soniyadan so'ng qayta urinib ko'ring.",
}) {
  let active = 0;
  return function concurrencyGate(req, res, next) {
    if (active >= max) {
      res.set("Retry-After", "10");
      return res.status(503).json({ success: false, busy: true, error: message, message });
    }
    active += 1;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      active -= 1;
    };
    // finish — javob yuborildi; close — mijoz uzildi (javobdan oldin ham bo'lishi mumkin)
    res.once("finish", release);
    res.once("close", release);
    return next();
  };
}
