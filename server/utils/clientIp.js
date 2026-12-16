import net from "node:net";

/**
 * Mijozning haqiqiy IP manzili.
 *
 * Production'da so'rov Cloudflare → Render proksisi orqali keladi. `trust proxy: 1` bilan
 * `req.ip` oxirgi proksi oldidagi manzilni — ko'pincha Cloudflare'ning IP'sini beradi.
 * Shunda bitta Cloudflare tugunidan o'tgan minglab foydalanuvchi rate-limiter'da BITTA IP
 * bo'lib qoladi va bir-birini bloklaydi. Cloudflare `CF-Connecting-IP` ni har doim o'zi
 * yozadi (mijoz yuborgan qiymat almashtiriladi), shuning uchun u ishonchli manba.
 *
 * Cloudflare'siz joylashtirilganda bu sarlavhani mijoz soxtalashtira oladi — o'shanda
 * TRUST_CF_CONNECTING_IP=false qilib qo'ying.
 */
const TRUST_CF_HEADER = String(process.env.TRUST_CF_CONNECTING_IP ?? "true").trim() !== "false";

function headerValue(headers, name) {
  const raw = headers?.[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" ? value.trim() : "";
}

/** Sarlavhalardan (HTTP so'rov yoki socket handshake) mijoz IP'si; topilmasa fallback. */
export function getClientIpFromHeaders(headers, fallback = "") {
  if (TRUST_CF_HEADER) {
    const cfIp = headerValue(headers, "cf-connecting-ip");
    if (cfIp && net.isIP(cfIp)) return cfIp;
  }
  return fallback || "unknown";
}

export function getClientIp(req) {
  return getClientIpFromHeaders(req?.headers, req?.ip || req?.socket?.remoteAddress);
}

/**
 * Socket.IO ulanishi uchun: X-Forwarded-For ning OXIRGI qiymati (uni bizning proksi —
 * Render — yozadi; Express'dagi `trust proxy: 1` bilan bir xil) yoki TCP manzil.
 * Birinchi qiymatni mijozning o'zi soxtalashtira olardi.
 */
export function getSocketClientIp(socket) {
  const headers = socket?.handshake?.headers || {};
  const forwarded = headerValue(headers, "x-forwarded-for")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .pop();
  return getClientIpFromHeaders(
    headers,
    forwarded || headerValue(headers, "x-real-ip") || socket?.handshake?.address,
  );
}
