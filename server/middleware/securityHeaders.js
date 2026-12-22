/**
 * Asosiy xavfsizlik sarlavhalari (helmet'ning yengil muqobili, qo'shimcha kutubxonasiz).
 */
export function securityHeaders(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  // Eslatma: X-Frame-Options qo'yilmagan — Telegram Web Mini App ilovani iframe ichida ochadi.
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  // Mikrofon faqat o'z sahifamiz uchun ochiq — AI Tutor ovozli darsi uchun kerak
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(self), geolocation=(), payment=()",
  );
  if (req.secure) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=15552000; includeSubDomains",
    );
  }
  next();
}

export default securityHeaders;
