/**
 * Jonli o'yinchi avatari — faqat Hatify qahramoni "retsepti" qabul qilinadi:
 *   /hatify-avatar/<qahramon>[/<bosh>.<yuz>.<bo'yin>]   (masalan: /hatify-avatar/2/cap.glasses.-)
 * Format src/pages/quiz/hatifyAvatar.js bilan bir xil (moslik playerAvatar.test.js da tekshiriladi).
 *
 * Avval bu yerda istalgan http(s) manzil qabul qilinardi: socket orqali to'g'ridan-to'g'ri
 * ulangan kishi host ekraniga xohlagan begona rasmni chiqara olardi yoki avatarsiz kirardi.
 */
import crypto from "node:crypto";

const AVATAR_PREFIX = "/hatify-avatar/";
/** Qahramonlar soni — frontenddagi HERO_NAMES.length bilan teng bo'lishi shart. */
export const HERO_COUNT = 17;

// Aksessuar nomi: kichik harf/raqam, "-" — tanlanmagan. Noma'lum nomni frontend o'zi e'tiborsiz qoldiradi.
const ITEM_RE = "[a-z0-9-]{1,24}";
const AVATAR_RE = new RegExp(
  `^${AVATAR_PREFIX}(\\d{1,3})(?:/${ITEM_RE}\\.${ITEM_RE}\\.${ITEM_RE})?$`,
);
// Avvalgi versiyadagi statik fayl (/assets/hatify-avatar-03-xxxx.svg) — o'sha qahramonga aylantiriladi
const LEGACY_RE = /\/hatify-avatar-(\d{2})[^/]*\.svg$/;

const isHero = (n) => Number.isInteger(n) && n >= 1 && n <= HERO_COUNT;

/** To'g'ri qahramon avatari bo'lsa uni (eski formatdagisini yangisiga o'girib), aks holda null qaytaradi. */
export function normalizePlayerAvatar(raw) {
  if (typeof raw !== "string") return null;
  const src = raw.trim();
  if (!src || src.length > 120) return null;

  const match = AVATAR_RE.exec(src);
  if (match) return isHero(Number(match[1])) ? src : null;

  const legacy = LEGACY_RE.exec(src);
  if (legacy && src.startsWith("/") && !src.startsWith("//")) {
    const hero = Number(legacy[1]);
    return isHero(hero) ? `${AVATAR_PREFIX}${hero}` : null;
  }
  return null;
}

/** Avatar yubormagan (yoki noto'g'ri yuborgan) o'yinchi uchun tasodifiy qahramon. */
export function randomHeroAvatar() {
  return `${AVATAR_PREFIX}${crypto.randomInt(1, HERO_COUNT + 1)}`;
}
