import net from "node:net";

export const ALLOWED_IMAGE_HOSTS = new Set([
  "api.openverse.org",
  "live.staticflickr.com",
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
  "commons.wikimedia.org",
]);

const ALLOWED_IMAGE_MIME_RE = /^image\/(jpeg|jpg|png|webp|gif|avif)(?:;|$)/i;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const SEARCH_CACHE_TTL_MS = 30 * 60 * 1000;
const SEARCH_CACHE_MAX = 300;
const IMAGE_CACHE_MAX_ENTRIES = 60;
const IMAGE_CACHE_MAX_TOTAL_BYTES = 24 * 1024 * 1024;

const searchCache = new Map();
const imageByteCache = new Map();
let currentImageCacheBytes = 0;

export function isAllowedImageUrl(rawUrl) {
  if (typeof rawUrl !== "string" || rawUrl.length === 0 || rawUrl.length > 900) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "443") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || net.isIP(host) !== 0) return false;
    return ALLOWED_IMAGE_HOSTS.has(host);
  } catch {
    return false;
  }
}

export function toSlideImageProxyUrl(remoteUrl) {
  if (!isAllowedImageUrl(remoteUrl)) return "";
  return `/api/slides/images/proxy?url=${encodeURIComponent(remoteUrl)}`;
}

export function isSafeStoredSlideImageUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1000) return "";
  const prefix = "/api/slides/images/proxy?url=";
  if (!trimmed.startsWith(prefix)) return "";
  try {
    const encoded = trimmed.slice(prefix.length);
    const decoded = decodeURIComponent(encoded);
    if (!isAllowedImageUrl(decoded)) return "";
    return toSlideImageProxyUrl(decoded);
  } catch {
    return "";
  }
}

function setSearchCache(key, value) {
  if (searchCache.size >= SEARCH_CACHE_MAX) {
    const firstKey = searchCache.keys().next().value;
    if (firstKey !== undefined) searchCache.delete(firstKey);
  }
  searchCache.set(key, { value, expiresAt: Date.now() + SEARCH_CACHE_TTL_MS });
}

function setImageCache(url, entry) {
  const size = entry.buffer.length;
  if (size > MAX_IMAGE_BYTES) return;
  if (imageByteCache.has(url)) {
    const prev = imageByteCache.get(url);
    currentImageCacheBytes -= prev.buffer.length;
    imageByteCache.delete(url);
  }
  while (
    (imageByteCache.size >= IMAGE_CACHE_MAX_ENTRIES ||
      currentImageCacheBytes + size > IMAGE_CACHE_MAX_TOTAL_BYTES) &&
    imageByteCache.size > 0
  ) {
    const oldestKey = imageByteCache.keys().next().value;
    const oldest = imageByteCache.get(oldestKey);
    currentImageCacheBytes -= oldest.buffer.length;
    imageByteCache.delete(oldestKey);
  }
  imageByteCache.set(url, entry);
  currentImageCacheBytes += size;
}

function looksNonPhotoUrl(url = "") {
  const lower = String(url).toLowerCase();
  return (
    lower.endsWith(".svg") ||
    lower.includes(".svg?") ||
    lower.endsWith(".ogg") ||
    lower.endsWith(".ogv") ||
    lower.endsWith(".webm") ||
    lower.endsWith(".pdf") ||
    lower.includes("commons-logo") ||
    lower.includes("wiki-letter") ||
    lower.includes("flag_of_")
  );
}

async function fetchOpenverseImages(cleanQuery, limit = 6) {
  const endpoint =
    `https://api.openverse.org/v1/images/?q=${encodeURIComponent(cleanQuery)}` +
    `&page_size=${Math.min(Math.max(limit * 2, 10), 20)}&mature=false`;

  const res = await fetch(endpoint, {
    headers: {
      "User-Agent": "HatifyApp/1.0 (+https://hatify-uz.web.app)",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(5500),
  });

  if (!res.ok) return [];
  const data = await res.json();
  const results = Array.isArray(data?.results) ? data.results : [];

  const collected = [];
  for (const item of results) {
    if (item?.width && item.width < 320) continue;
    const candidate = isAllowedImageUrl(item?.thumbnail)
      ? item.thumbnail
      : isAllowedImageUrl(item?.url)
        ? item.url
        : "";
    if (!candidate || looksNonPhotoUrl(item?.url || candidate)) continue;
    collected.push({
      remoteUrl: candidate,
      proxyUrl: toSlideImageProxyUrl(candidate),
      alt: typeof item?.title === "string" && item.title.trim() ? item.title.trim().slice(0, 140) : cleanQuery,
      source: "openverse",
    });
    if (collected.length >= limit) break;
  }
  return collected;
}

async function fetchWikipediaImages(cleanQuery, limit = 6) {
  const endpoint =
    `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
    `&gsrsearch=${encodeURIComponent(cleanQuery)}` +
    `&gsrlimit=${Math.min(Math.max(limit + 4, 8), 15)}` +
    `&prop=pageimages&pithumbsize=1000&format=json`;

  const res = await fetch(endpoint, {
    headers: {
      "User-Agent": "HatifyApp/1.0 (+https://hatify-uz.web.app)",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(5500),
  });

  if (!res.ok) return [];
  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {});

  const collected = [];
  for (const page of pages) {
    const thumb = page?.thumbnail?.source;
    if (!isAllowedImageUrl(thumb) || looksNonPhotoUrl(thumb)) continue;
    collected.push({
      remoteUrl: thumb,
      proxyUrl: toSlideImageProxyUrl(thumb),
      alt: typeof page?.title === "string" ? page.title.slice(0, 140) : cleanQuery,
      source: "wikimedia",
    });
    if (collected.length >= limit) break;
  }
  return collected;
}

export async function searchTopicImages(rawQuery, limit = 6) {
  const cleanQuery = String(rawQuery || "")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);

  if (!cleanQuery) return [];

  const cacheKey = `${cleanQuery.toLowerCase()}::${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const seen = new Set();
  const merged = [];

  const addItems = (items) => {
    for (const item of items) {
      if (!item?.remoteUrl || !item?.proxyUrl || seen.has(item.remoteUrl)) continue;
      seen.add(item.remoteUrl);
      merged.push(item);
      if (merged.length >= limit) break;
    }
  };

  try {
    const openverse = await fetchOpenverseImages(cleanQuery, limit);
    addItems(openverse);
  } catch {
    // Openverse vaqtincha javob bermasa Wikipedia fallback ishlaydi
  }

  if (merged.length < limit) {
    try {
      const wiki = await fetchWikipediaImages(cleanQuery, limit);
      addItems(wiki);
    } catch {
      // Wikipedia javob bermasa bo'sh yoki mavjud natijani qaytaramiz
    }
  }

  if (merged.length > 0) {
    setSearchCache(cacheKey, merged);
  }
  return merged;
}

export async function fetchProxiedImage(rawUrl) {
  if (!isAllowedImageUrl(rawUrl)) {
    const err = new Error("Ruxsat etilmagan rasm manzili");
    err.status = 400;
    throw err;
  }

  const cached = imageByteCache.get(rawUrl);
  if (cached) {
    // LRU yangilash
    imageByteCache.delete(rawUrl);
    imageByteCache.set(rawUrl, cached);
    return cached;
  }

  let currentUrl = rawUrl;
  let res = null;

  for (let hop = 0; hop < 3; hop += 1) {
    res = await fetch(currentUrl, {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": "HatifyApp/1.0 (+https://hatify-uz.web.app)",
        Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) break;
      let nextUrl = "";
      try {
        nextUrl = new URL(location, currentUrl).toString();
      } catch {
        nextUrl = "";
      }
      if (!isAllowedImageUrl(nextUrl)) {
        const err = new Error("Yo'naltirilgan rasm manzili ruxsat etilmagan");
        err.status = 400;
        throw err;
      }
      currentUrl = nextUrl;
      continue;
    }
    break;
  }

  if (!res || !res.ok) {
    const err = new Error("Rasmni yuklab bo'lmadi");
    err.status = 502;
    throw err;
  }

  const contentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIME_RE.test(contentType)) {
    const err = new Error("Noto'g'ri rasm formati");
    err.status = 415;
    throw err;
  }

  const contentLengthHeader = Number(res.headers.get("content-length") || 0);
  if (contentLengthHeader > MAX_IMAGE_BYTES) {
    const err = new Error("Rasm hajmi juda katta");
    err.status = 413;
    throw err;
  }

  const reader = res.body?.getReader?.();
  let buffer;
  if (reader) {
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_IMAGE_BYTES) {
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
        const err = new Error("Rasm hajmi ruxsat etilgan chegaradan oshdi");
        err.status = 413;
        throw err;
      }
      chunks.push(Buffer.from(value));
    }
    buffer = Buffer.concat(chunks, total);
  } else {
    const arr = await res.arrayBuffer();
    if (arr.byteLength > MAX_IMAGE_BYTES) {
      const err = new Error("Rasm hajmi ruxsat etilgan chegaradan oshdi");
      err.status = 413;
      throw err;
    }
    buffer = Buffer.from(arr);
  }

  if (!buffer || buffer.length === 0) {
    const err = new Error("Bo'sh rasm fayli");
    err.status = 502;
    throw err;
  }

  const entry = { buffer, contentType };
  setImageCache(rawUrl, entry);
  return entry;
}
