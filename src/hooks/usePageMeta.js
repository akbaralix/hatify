import { useEffect } from "react";
import { DEFAULT_PAGE, PAGES, SITE } from "../seo/pages.js";

function setMeta(selector, attr, value) {
  const el = document.head.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}

export function usePageMeta(pathname) {
  useEffect(() => {
    const key = pathname.startsWith("/live")
      ? "/live"
      : pathname.startsWith("/oyinlar/ai-tutor")
        ? "/oyinlar/ai-tutor"
        : pathname;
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
