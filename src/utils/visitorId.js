const VISITOR_ID_KEY = "hatify_visitor_id";
let memoryVisitorId = null;

function generateVisitorId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const rand = Math.random().toString(36).slice(2, 12);
  const ts = Date.now().toString(36);
  return `v_${ts}_${rand}`;
}

export function getVisitorId() {
  if (memoryVisitorId) return memoryVisitorId;
  if (typeof window === "undefined") {
    memoryVisitorId = generateVisitorId();
    return memoryVisitorId;
  }

  try {
    const existing = window.localStorage?.getItem(VISITOR_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,64}$/.test(existing)) {
      memoryVisitorId = existing;
      return existing;
    }

    const created = generateVisitorId();
    window.localStorage?.setItem(VISITOR_ID_KEY, created);
    memoryVisitorId = created;
    return created;
  } catch {
    memoryVisitorId = generateVisitorId();
    return memoryVisitorId;
  }
}
