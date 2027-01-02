/* global __ASSETS__, __PRECACHE__, __PAGE_HASH__ */
/**
 * Internetsiz ochilish. Build paytida dist/sw.js bo'lib chiqadi (scripts/buildServiceWorker.mjs).
 * - sahifa: avval internetdan (yangi versiya darhol ko'rinadi), internet bo'lmasa saqlangani;
 * - sayt fayllari: nomida hash bor, shuning uchun saqlangani yetarli;
 * - ma'lumotlar (DATA_PATHS): avval serverdan, internet bo'lmasa oxirgi ko'rilgani.
 */
const ASSETS = __ASSETS__; // shu versiyaning hamma fayllari
const PRECACHE = __PRECACHE__; // oldindan yuklab qo'yiladiganlari
const PAGE_CACHE = "hatify-page-__PAGE_HASH__";
const ASSET_CACHE = "hatify-assets";
const DATA_CACHE = "hatify-data"; // chiqishda src/app/offline.js tozalaydi
const PAGE = "/index.html";

// Firebase bu manzilni havola ko'rinishi uchun serverga yo'naltiradi; sayt saqlangan bo'lsa bu kerak emas
const LIVE_LINK = /^\/live\/\d{6}\/?$/;

const PAGE_TIMEOUT_MS = 5000;
const MAX_DATA_ENTRIES = 80;
const PARALLEL_DOWNLOADS = 6;

const DATA_PATHS = [
  /^\/api\/auth\/(me|user\/[^/]+)$/,
  /^\/api\/(notifications|pro|slides|ratings?|reports?)(\/[^/]+)?$/,
  /^\/api\/quiz\/(my|public|library|library\/filters|reports?)(\/[^/]+)?$/,
  /^\/api\/ai-tutor(\/sessions)?$/,
];

async function precache() {
  const page = await fetch(PAGE, { cache: "no-store" });
  if (!page.ok) throw new Error("Sahifa yuklanmadi");
  await (await caches.open(PAGE_CACHE)).put(PAGE, page);

  const cache = await caches.open(ASSET_CACHE);
  const queue = [...PRECACHE];
  const worker = async () => {
    for (let url = queue.pop(); url; url = queue.pop()) {
      if (!(await cache.match(url))) await cache.add(url);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_DOWNLOADS }, worker));
}

/** Eski versiyaning sahifasi va endi yo'q fayllari o'chiriladi. */
async function removeOld() {
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => name.startsWith("hatify-page-") && name !== PAGE_CACHE).map((name) => caches.delete(name)),
  );
  const cache = await caches.open(ASSET_CACHE);
  const current = new Set(ASSETS);
  for (const request of await cache.keys()) {
    const { origin, pathname } = new URL(request.url);
    if (origin === self.location.origin && pathname.startsWith("/assets/") && !current.has(pathname)) {
      await cache.delete(request);
    }
  }
}

async function fromPage(request) {
  const saved = await caches.match(PAGE, { cacheName: PAGE_CACHE });
  const fresh = fetch(request);
  if (!saved) return fresh;
  const timeout = new Promise((resolve) => setTimeout(resolve, PAGE_TIMEOUT_MS, saved));
  return Promise.race([fresh.catch(() => saved), timeout]);
}

async function fromAssets(request) {
  const cache = await caches.open(ASSET_CACHE);
  const saved = await cache.match(request, { ignoreVary: true });
  // "opaque" javobni crossorigin so'rovga berib bo'lmaydi
  if (saved && !(saved.type === "opaque" && request.mode === "cors")) return saved;
  const response = await fetch(request);
  if (response.status === 200 || response.type === "opaque") {
    await cache.put(request, response.clone()).catch(() => {}); // joy qolmagan bo'lishi mumkin
  }
  return response;
}

/** Saqlash kaliti foydalanuvchiga bog'liq: bir telefonda ikki hisob ma'lumoti aralashmaydi. */
function dataKey(request) {
  const url = new URL(request.url);
  let user = "";
  try {
    const payload = request.headers.get("Authorization").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    user = JSON.parse(atob(payload)).userId || "";
  } catch {
    // hisobga kirmagan
  }
  url.searchParams.set("__user", user);
  return url.href;
}

async function saveData(key, response) {
  const body = await response.json();
  delete body.token; // kirish kaliti saqlanmaydi
  const cache = await caches.open(DATA_CACHE);
  await cache.delete(key); // oxiriga o'tsin: eng eskilari birinchi o'chadi
  await cache.put(key, new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } }));
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_DATA_ENTRIES)).map((old) => cache.delete(old)));
}

async function fromData(event) {
  const key = dataKey(event.request);
  try {
    const response = await fetch(event.request);
    if (response.ok) event.waitUntil(saveData(key, response.clone()).catch(() => {}));
    return response;
  } catch (error) {
    const saved = await caches.match(key, { cacheName: DATA_CACHE });
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener("install", (event) => event.waitUntil(precache()));
self.addEventListener("activate", (event) => event.waitUntil(removeOld().then(() => self.clients.claim())));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const { origin, pathname } = new URL(request.url);
  const isOwn = origin === self.location.origin;

  if (request.mode === "navigate") {
    if (isOwn && !/\.[a-z0-9]+$/i.test(pathname)) {
      event.respondWith(fromPage(LIVE_LINK.test(pathname) ? PAGE : request));
    }
  } else if (pathname.startsWith("/api/")) {
    if (DATA_PATHS.some((path) => path.test(pathname))) event.respondWith(fromData(event));
  } else if (request.headers.has("range") || request.destination === "audio") {
    // Musiqa bo'laklab yuklanadi va saqlanmaydi
  } else if (
    (isOwn && (pathname.startsWith("/assets/") || pathname.startsWith("/flags/"))) ||
    origin === "https://fonts.gstatic.com" ||
    origin === "https://fonts.googleapis.com"
  ) {
    event.respondWith(fromAssets(request));
  }
});
