import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SEO_ROUTES, renderSeoPage } from "./seoPages.mjs";
import { PAGES, SITE } from "../src/seo/pages.js";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("har bir ochiq sahifa o'z sarlavhasi va canonical manzilini oladi", () => {
  const html = read("index.html");
  for (const route of SEO_ROUTES) {
    const page = renderSeoPage(html, route);
    assert.ok(page.includes(`<title>${PAGES[route].title}</title>`), route);
    assert.ok(page.includes(`<link rel="canonical" href="${SITE}${route}" />`), route);
  }
});

test("firebase.json har bir sahifani o'z HTML fayliga, umumiy qoidadan oldin yo'naltiradi", () => {
  const { rewrites } = JSON.parse(read("firebase.json")).hosting;
  assert.deepEqual(
    rewrites.slice(0, -1),
    SEO_ROUTES.map((route) => ({ source: route, destination: `${route}.html` })),
  );
  assert.equal(rewrites.at(-1).source, "**");
});

test("sitemap faqat bosh sahifa va shu sahifalardan iborat", () => {
  const urls = [...read("public/sitemap.xml").matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(urls.sort(), [`${SITE}/`, ...SEO_ROUTES.map((r) => SITE + r)].sort());
});

test("Google uchun sayt nomi Hatify deb ko'rsatilgan", () => {
  const [, json] = read("index.html").match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const site = JSON.parse(json);
  assert.equal(site["@type"], "WebSite");
  assert.equal(site.name, "Hatify");
  assert.equal(site.url, `${SITE}/`);
});

test("bosh sahifa sarlavhasi index.html va pages.js da bir xil", () => {
  assert.ok(read("index.html").includes(`<title>${PAGES["/"].title}</title>`));
});
