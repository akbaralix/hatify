/**
 * Navbarsiz, butun ekranni egallaydigan sahifalar (App layout va sahifa yuklovchisi uchun umumiy).
 * "/oyinlar/ai-tutor/" — oxiridagi "/" bilan: AI Tutor bosh sahifasi navbar bilan qoladi,
 * dars sahifalari (tahlil, jonli dars, hisobot) esa to'liq ekranda.
 */
const FULLSCREEN_ROUTE_PREFIXES = ["/login", "/quiz/host", "/live", "/bomba/", "/quiz/builder", "/oyinlar/ai-tutor/"];

export function isFullscreenRoute(pathname) {
  return FULLSCREEN_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/**
 * Yangi yil qori yog'maydigan sahifalar: jonli o'yin, viktorina va slayd
 * muharrirlari — u yerda e'tibor savol va ish jarayonida bo'lishi kerak.
 */
const SNOW_FREE_ROUTE_PREFIXES = ["/live", "/bomba/", "/quiz/host", "/quiz/builder", "/slayd", "/oyinlar/ai-tutor/"];

export function isSnowFreeRoute(pathname) {
  return SNOW_FREE_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/** Sayt haqidagi ochiq landing sahifalari — o'z header/footer'i bor, navbarsiz. */
export const INFO_PAGE_PATHS = ["/imkoniyatlar", "/oqituvchilar", "/oquvchilar", "/nega-hatify"];

/**
 * Landing ko'rinishidagi sahifalar (navbarsiz): tizimga kirmaganlar uchun "/"
 * va hamma uchun sayt haqidagi ichki sahifalar.
 */
export function isLandingRoute(pathname, token) {
  return (pathname === "/" && !token) || INFO_PAGE_PATHS.includes(pathname);
}

/** O'z socketi bilan ishlaydigan jonli o'yin sahifalari (alohida presence socket kerak emas). */
const LIVE_GAME_ROUTE_PREFIXES = ["/live", "/quiz/host", "/bomba/"];

export function isLiveGameRoute(pathname) {
  return LIVE_GAME_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}
