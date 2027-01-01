import crypto from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";

// Katta va internetsiz baribir ishlamaydigan qismlar oldindan yuklanmaydi (jonli dars, PPTX yasash)
const SKIP = /^(web|pptxgen|jszip)[.-]/;
// Sahifa rasmlari (webp), logotiplar va standart avatar; avatarlar va musiqa kerak bo'lganda yuklanadi
const PRECACHE_IMAGES = /\.webp$|^(hatify_(black|white)_logo|logo-(oq|qora)|user)-.*\.(png|jpg)$/;

/** dist/ tayyor bo'lgach src/app/serviceWorker.js ga fayllar ro'yxatini qo'yib, dist/sw.js yozadi. */
export async function writeServiceWorker(dist) {
  const files = (await readdir(`${dist}/assets`)).sort();
  const precached = files.filter((name) => (/\.(js|css)$/.test(name) && !SKIP.test(name)) || PRECACHE_IMAGES.test(name));
  const toUrls = (names) => JSON.stringify(names.map((name) => `/assets/${name}`));
  const page = await readFile(`${dist}/index.html`);
  const source = await readFile(new URL("../src/app/serviceWorker.js", import.meta.url), "utf8");
  const values = {
    __ASSETS__: toUrls(files),
    __PRECACHE__: toUrls(precached),
    __PAGE_HASH__: crypto.createHash("sha256").update(page).digest("hex").slice(0, 10),
  };
  const code = source
    .replace(/^\/\* global .*\n/, "")
    .replace(/__(ASSETS|PRECACHE|PAGE_HASH)__/g, (name) => values[name]);
  await writeFile(`${dist}/sw.js`, code);
}
