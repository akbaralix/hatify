/** Navbarsiz, butun ekranni egallaydigan sahifalar (App layout va sahifa yuklovchisi uchun umumiy). */
export const FULLSCREEN_ROUTE_PREFIXES = ["/login", "/quiz/host", "/live", "/quiz/builder"];

export function isFullscreenRoute(pathname) {
  return FULLSCREEN_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/**
 * Yangi yil qori yog'maydigan sahifalar: jonli o'yin, viktorina va slayd
 * muharrirlari — u yerda e'tibor savol va ish jarayonida bo'lishi kerak.
 */
export const SNOW_FREE_ROUTE_PREFIXES = ["/live", "/quiz/host", "/quiz/builder", "/slayd"];

export function isSnowFreeRoute(pathname) {
  return SNOW_FREE_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/** Tizimga kirmagan foydalanuvchi "/" da landing sahifasini ko'radi (navbarsiz). */
export function isLandingRoute(pathname, token) {
  return pathname === "/" && !token;
}
