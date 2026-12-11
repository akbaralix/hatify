import { Fragment } from "react";
import { Link } from "react-router-dom";
import { getTelegramWebApp, supportsVersion } from "../../telegram/telegramWebApp.js";
import "./LinkifiedText.css";

/**
 * Oddiy matndagi havolalarni bosiladigan qiladi (admin bildirishnomalari uchun).
 * Taniladi: https://…, http://…, www.…, t.me/…, telegram.me/… va Telegram @username.
 * Faqat http(s) havolalar yaratiladi — "javascript:" kabi xavfli sxemalar matnligicha qoladi.
 */
// Lookbehind ishlatilmaydi: eski iOS WebView (Telegram) uni tushunmaydi va sahifa buziladi.
// 1-guruh: havola; 2-guruh: @ oldidagi belgi (yoki satr boshi); 3-guruh: @username
const TOKEN_RE =
  /((?:https?:\/\/|www\.)[^\s<>"']+|\b(?:t\.me|telegram\.me)\/[^\s<>"']+)|(^|[^\w@./])(@[A-Za-z][A-Za-z0-9_]{3,31})(?!\w)/gi;
// Gap oxiridagi tinish belgilari havolaga kirmasin: "saytga kiring: https://x.uz."
const TRAILING_PUNCT_RE = /[.,!?;:'"»”’…]+$/;
const MAX_LABEL_LENGTH = 42;

function splitTrailing(raw) {
  let url = raw;
  let tail = "";
  const punct = TRAILING_PUNCT_RE.exec(url);
  if (punct) {
    tail = punct[0];
    url = url.slice(0, -tail.length);
  }
  // Qavs ichidagi havola: "(https://x.uz)" — yopuvchi qavs, agar ochilmagan bo'lsa, tashqarida
  while (url.endsWith(")") && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length) {
    url = url.slice(0, -1);
    tail = ")" + tail;
  }
  return { url, tail };
}

function toHref(token) {
  if (token.startsWith("@")) return `https://t.me/${token.slice(1)}`;
  if (/^https?:\/\//i.test(token)) return token;
  return `https://${token}`;
}

function shortLabel(token) {
  if (token.startsWith("@")) return token;
  const label = token.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
  return label.length > MAX_LABEL_LENGTH ? `${label.slice(0, MAX_LABEL_LENGTH - 1)}…` : label;
}

function parseHref(href) {
  try {
    const url = new URL(href);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

const TELEGRAM_HOSTS = new Set(["t.me", "telegram.me", "www.t.me"]);

/** Telegram Mini App ichida havola Telegram'ning o'z usuli bilan ochilsin. */
function openInTelegram(event, url) {
  const webApp = getTelegramWebApp();
  if (!webApp) return;
  try {
    if (TELEGRAM_HOSTS.has(url.hostname) && supportsVersion(webApp, "6.1")) {
      event.preventDefault();
      webApp.openTelegramLink(url.href);
    } else if (supportsVersion(webApp, "6.1")) {
      event.preventDefault();
      webApp.openLink(url.href);
    }
  } catch {
    // eski klient — oddiy havola sifatida ochiladi
  }
}

export default function LinkifiedText({ text, onNavigate }) {
  const source = String(text ?? "");
  if (!source) return null;

  const parts = [];
  let lastIndex = 0;
  for (const match of source.matchAll(TOKEN_RE)) {
    const raw = match[1] ?? match[3];
    const start = match[1] ? match.index : match.index + match[2].length;
    const { url: token, tail } = splitTrailing(raw);
    const url = token ? parseHref(toHref(token)) : null;
    if (!url) continue;

    if (start > lastIndex) parts.push(source.slice(lastIndex, start));
    const key = `${start}-${token}`;
    const label = shortLabel(token);

    if (typeof window !== "undefined" && url.origin === window.location.origin) {
      // O'z saytimizdagi sahifa — sahifani qayta yuklamasdan ochiladi
      parts.push(
        <Link
          key={key}
          className="linkified-link"
          to={`${url.pathname}${url.search}${url.hash}`}
          onClick={(e) => {
            e.stopPropagation();
            onNavigate?.();
          }}
        >
          {label}
        </Link>,
      );
    } else {
      parts.push(
        <a
          key={key}
          className="linkified-link"
          href={url.href}
          target="_blank"
          rel="noopener noreferrer"
          title={url.href}
          onClick={(e) => {
            e.stopPropagation();
            openInTelegram(e, url);
          }}
        >
          {label}
        </a>,
      );
    }
    if (tail) parts.push(tail);
    lastIndex = start + raw.length;
  }
  if (lastIndex < source.length) parts.push(source.slice(lastIndex));

  return parts.map((part, i) =>
    typeof part === "string" ? <Fragment key={`t${i}`}>{part}</Fragment> : part,
  );
}
