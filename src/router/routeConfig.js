/** Navbarsiz, butun ekranni egallaydigan sahifalar (App layout va sahifa yuklovchisi uchun umumiy). */
export const FULLSCREEN_ROUTE_PREFIXES = ["/login", "/quiz/host", "/live", "/quiz/builder"];

export function isFullscreenRoute(pathname) {
  return FULLSCREEN_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}
