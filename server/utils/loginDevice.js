/**
 * Login so'ralgan qurilmaning qisqa tavsifi ("Windows · Chrome").
 * Botdagi tasdiqlash xabarida ko'rsatiladi: foydalanuvchi so'rov o'zinikimi yoki
 * yo'qligini (masalan, unga kimdir havola yuborgan bo'lsa) shundan bilib oladi.
 */
const OS_RULES = [
  [/android/i, "Android"],
  [/iphone|ipad|ipod/i, "iPhone/iPad"],
  [/windows/i, "Windows"],
  [/mac os x|macintosh/i, "macOS"],
  [/cros/i, "ChromeOS"],
  [/linux/i, "Linux"],
];

// Tartib muhim: Edge va Opera UA'sida ham "Chrome" so'zi bor
const BROWSER_RULES = [
  [/telegram/i, "Telegram"],
  [/edg\//i, "Edge"],
  [/opr\/|opera/i, "Opera"],
  [/yabrowser/i, "Yandex"],
  [/firefox|fxios/i, "Firefox"],
  [/chrome|crios/i, "Chrome"],
  [/safari/i, "Safari"],
];

function matchRule(rules, ua) {
  const found = rules.find(([re]) => re.test(ua));
  return found ? found[1] : "";
}

export function describeLoginDevice(userAgent) {
  const ua = typeof userAgent === "string" ? userAgent.slice(0, 512) : "";
  const parts = [matchRule(OS_RULES, ua), matchRule(BROWSER_RULES, ua)].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Noma'lum qurilma";
}
