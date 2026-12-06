/**
 * Asosiy xavfsizlik sarlavhalari (helmet'ning yengil muqobili, qo'shimcha kutubxonasiz).
 */
export function securityHeaders(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  // Eslatma: X-Frame-Options qo'yilmagan — Telegram Web Mini App ilovani iframe ichida ochadi.
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=()",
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
