/**
 * Office Open XML (PPTX) fayllari uchun yengil va xavfsiz XML o'quvchi.
 *
 * - DTD va tashqi entity'lar umuman qayta ishlanmaydi (XXE / "billion laughs" xavfi yo'q):
 *   faqat 5 ta standart entity va raqamli belgilar (&#..;) ochiladi.
 * - Teglar nomi prefiks bilan saqlanadi ("a:t", "p:sp") — OOXML uchun yetarli.
 * - Noto'g'ri yopilgan teglarga bardoshli: mos ochuvchi teg topilguncha stek qisqartiriladi.
 */

const TOKEN_RE =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
const ATTR_RE = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITY_RE = /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi;
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeEntities(text) {
  if (!text || text.indexOf("&") === -1) return text;
  return text.replace(ENTITY_RE, (match, body) => {
    const lower = body.toLowerCase();
    if (NAMED[lower]) return NAMED[lower];
    const code = lower.startsWith("#x") ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
    if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return "";
    try {
      return String.fromCodePoint(code);
    } catch {
      return "";
    }
  });
}

function parseAttrs(raw) {
  const attrs = {};
  if (!raw) return attrs;
  ATTR_RE.lastIndex = 0;
  let m;
  while ((m = ATTR_RE.exec(raw)) !== null) {
    attrs[m[1]] = decodeEntities(m[2] ?? m[3] ?? "");
  }
  return attrs;
}

/** XML matnini { name, attrs, children } daraxtiga aylantiradi (children: element | string). */
export function parseXml(xml) {
  const root = { name: "#document", attrs: {}, children: [] };
  const stack = [root];
  TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TOKEN_RE.exec(xml)) !== null) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) {
      top.children.push(m[1]);
    } else if (m[2] !== undefined) {
      // Yopuvchi teg: mos ochuvchigacha stekni qisqartiramiz (topilmasa — e'tiborsiz)
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].name === m[2]) {
          stack.length = i;
          break;
        }
      }
    } else if (m[3] !== undefined) {
      const el = { name: m[3], attrs: parseAttrs(m[4]), children: [] };
      top.children.push(el);
      if (m[5] !== "/") stack.push(el);
    } else if (m[6] !== undefined) {
      if (stack.length > 1 && m[6].trim() !== "") top.children.push(decodeEntities(m[6]));
    }
  }
  return root;
}

export function childElements(el) {
  return (el?.children || []).filter((c) => typeof c === "object");
}

export function firstChild(el, name) {
  return childElements(el).find((c) => c.name === name) || null;
}

/** Barcha avlodlar orasidan nomi mos elementlar (hujjat tartibida). */
export function findAll(el, name, out = []) {
  for (const child of childElements(el)) {
    if (child.name === name) out.push(child);
    findAll(child, name, out);
  }
  return out;
}

export function findFirst(el, name) {
  for (const child of childElements(el)) {
    if (child.name === name) return child;
    const nested = findFirst(child, name);
    if (nested) return nested;
  }
  return null;
}

/** Elementning ichidagi barcha matn (avlodlar bilan birga). */
export function textContent(el) {
  if (!el) return "";
  let out = "";
  for (const child of el.children || []) {
    out += typeof child === "string" ? child : textContent(child);
  }
  return out;
}
