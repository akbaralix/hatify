/**
 * Ochiq sahifalar uchun alohida HTML: sarlavha, tavsif va canonical JavaScript'siz ham to'g'ri
 * bo'ladi (qidiruv botlari, Telegram va Facebook havola ko'rinishi).
 * Manzillar firebase.json dagi rewrites orqali shu fayllarga bog'langan.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PAGES, SITE } from "../src/seo/pages.js";

export const SEO_ROUTES = [
  "/imkoniyatlar",
  "/oqituvchilar",
  "/oquvchilar",
  "/nega-hatify",
  "/ommaviy",
  "/live",
  "/login",
];

const escapeHtml = (text) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function replaceOnce(html, pattern, value) {
  const count = html.match(new RegExp(pattern.source, "g"))?.length ?? 0;
  if (count !== 1) throw new Error(`index.html da ${pattern} ${count} marta topildi, 1 marta kerak`);
  return html.replace(pattern, (_, before, after) => before + escapeHtml(value) + after);
}

const metaPattern = (attr, name) =>
  new RegExp(`(<meta\\s+${attr}="${name}"\\s+content=")[^"]*(")`);

export function renderSeoPage(html, route) {
  const { title, description } = PAGES[route];
  const url = SITE + route;
  return [
    [/(<title>)[^<]*(<\/title>)/, title],
    [/(<link\s+rel="canonical"\s+href=")[^"]*(")/, url],
    [metaPattern("name", "description"), description],
    [metaPattern("property", "og:url"), url],
    [metaPattern("property", "og:title"), title],
    [metaPattern("property", "og:description"), description],
    [metaPattern("name", "twitter:title"), title],
    [metaPattern("name", "twitter:description"), description],
  ].reduce((result, [pattern, value]) => replaceOnce(result, pattern, value), html);
}

export async function writeSeoPages(outDir) {
  const html = await readFile(path.join(outDir, "index.html"), "utf8");
  await Promise.all(
    SEO_ROUTES.map((route) =>
      writeFile(path.join(outDir, `${route.slice(1)}.html`), renderSeoPage(html, route)),
    ),
  );
}
