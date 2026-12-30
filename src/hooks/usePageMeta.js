import { useEffect, useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { DEFAULT_PAGE, PAGES, SITE } from "../seo/pages.js";

function setMeta(selector, attr, value) {
  const el = document.head.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}

function pageKey(pathname) {
  if (pathname.startsWith("/live")) return "/live";
  if (pathname.startsWith("/oyinlar/ai-tutor")) return "/oyinlar/ai-tutor";
  return pathname;
}

/**
 * Brauzer tabida sahifaning umumiy nomi o'rniga mavzu nomi (masalan, viktorina nomi).
 * Bo'sh bo'lsa umumiy nom qaytadi. usePageMeta layout effektda ishlagani uchun bu doim keyin yoziladi.
 */
export function usePageTitle(title) {
  const { pathname } = useLocation();
  useEffect(() => {
    const name = String(title || "").trim();
    const page = PAGES[pageKey(pathname)] || DEFAULT_PAGE;
    document.title = name ? `${name} | Hatify` : page.title;
  }, [title, pathname]);
}

export function usePageMeta(pathname) {
  useLayoutEffect(() => {
    const key = pageKey(pathname);
    const page = PAGES[key] || DEFAULT_PAGE;
    const url = SITE + (PAGES[key] ? key : pathname);

    document.title = page.title;
    setMeta('meta[name="description"]', "content", page.description);
    setMeta('link[rel="canonical"]', "href", url);
    setMeta('meta[property="og:title"]', "content", page.title);
    setMeta('meta[property="og:description"]', "content", page.description);
    setMeta('meta[property="og:url"]', "content", url);
  }, [pathname]);
}
