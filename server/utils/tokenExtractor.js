import { AUTH_COOKIE_NAME } from "../config/constants.js";

export function extractCookieTokenFromHeader(rawCookie) {
  if (!rawCookie || typeof rawCookie !== "string") return null;
  for (const part of rawCookie.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === AUTH_COOKIE_NAME) {
      const value = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

/**
 * So'rovdagi token va uning manbasi: "header" (Authorization: Bearer) yoki "cookie".
 * Token bo'lmasa — { token: null, source: null }.
 */
export function extractRequestTokenWithSource(req) {
  const authHeader = req?.headers?.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, source: "header" };
  }
  const cookieToken = extractCookieTokenFromHeader(req?.headers?.cookie);
  return cookieToken
    ? { token: cookieToken, source: "cookie" }
    : { token: null, source: null };
}

export function extractRequestToken(req) {
  return extractRequestTokenWithSource(req).token;
}

export function extractSocketToken(socket) {
  const authToken = socket?.handshake?.auth?.token;
  if (typeof authToken === "string" && authToken.trim()) {
    return authToken.trim();
  }
  return extractCookieTokenFromHeader(socket?.handshake?.headers?.cookie);
}
