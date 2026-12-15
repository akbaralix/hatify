// Slayd studiyasi: mavzular va slayd ma'lumotlarini tayyorlovchi sof funksiyalar
export const DRAFT_KEY = "hatify_slayd_draft";

export const THEMES = [
  {
    id: "hatify-purple",
    name: "Hatify",
    isDark: false,
    titleFont: '"Plus Jakarta Sans", sans-serif',
    bg: "#ffffff",
    cardBg: "#f7f8fc",
    cardBorder: "#e2e5f1",
    titleColor: "#0f172a",
    accent: "#4f46e5",
    accent2: "#a855f7",
    accentSoft: "rgba(79, 70, 229, 0.08)",
    accentBorder: "rgba(79, 70, 229, 0.28)",
    textColor: "#334155",
    mutedColor: "#64748b",
    hairline: "rgba(15, 23, 42, 0.09)",
  },
  {
    id: "dark-pro",
    name: "Tungi Pro",
    isDark: true,
    titleFont: '"Plus Jakarta Sans", sans-serif',
    bg: "#0b1120",
    cardBg: "#131c31",
    cardBorder: "#24324d",
    titleColor: "#f8fafc",
    accent: "#38bdf8",
    accent2: "#818cf8",
    accentSoft: "rgba(56, 189, 248, 0.12)",
    accentBorder: "rgba(56, 189, 248, 0.35)",
    textColor: "#cbd5e1",
    mutedColor: "#94a3b8",
    hairline: "rgba(148, 163, 184, 0.16)",
  },
  {
    id: "warm-cream",
    name: "Editorial Krem",
    isDark: false,
    titleFont: '"Playfair Display", Georgia, serif',
    bg: "#faf7f2",
    cardBg: "#f2ece1",
    cardBorder: "#e2d7c5",
    titleColor: "#1c1917",
    accent: "#b45309",
    accent2: "#be123c",
    accentSoft: "rgba(180, 83, 9, 0.09)",
    accentBorder: "rgba(180, 83, 9, 0.3)",
    textColor: "#44403c",
    mutedColor: "#78716c",
    hairline: "rgba(28, 25, 23, 0.1)",
  },
  {
    id: "emerald",
    name: "Zumrad",
    isDark: false,
    titleFont: '"Plus Jakarta Sans", sans-serif',
    bg: "#f6fbf8",
    cardBg: "#ffffff",
    cardBorder: "#cbe7d6",
    titleColor: "#064e3b",
    accent: "#047857",
    accent2: "#0d9488",
    accentSoft: "rgba(4, 120, 87, 0.08)",
    accentBorder: "rgba(4, 120, 87, 0.28)",
    textColor: "#1f2937",
    mutedColor: "#4b6b5c",
    hairline: "rgba(6, 78, 59, 0.1)",
  },
  {
    id: "graphite",
    name: "Grafit",
    isDark: false,
    titleFont: '"Plus Jakarta Sans", sans-serif',
    bg: "#f4f4f5",
    cardBg: "#ffffff",
    cardBorder: "#dcdce0",
    titleColor: "#18181b",
    accent: "#dc2626",
    accent2: "#f97316",
    accentSoft: "rgba(220, 38, 38, 0.08)",
    accentBorder: "rgba(220, 38, 38, 0.28)",
    textColor: "#3f3f46",
    mutedColor: "#71717a",
    hairline: "rgba(24, 24, 27, 0.09)",
  },
  {
    id: "ocean",
    name: "Okean",
    isDark: false,
    titleFont: '"Plus Jakarta Sans", sans-serif',
    bg: "#f3f8fd",
    cardBg: "#ffffff",
    cardBorder: "#cfe0f0",
    titleColor: "#0b2540",
    accent: "#0369a1",
    accent2: "#06b6d4",
    accentSoft: "rgba(3, 105, 161, 0.08)",
    accentBorder: "rgba(3, 105, 161, 0.28)",
    textColor: "#1e3a52",
    mutedColor: "#56718a",
    hairline: "rgba(11, 37, 64, 0.1)",
  },
  {
    id: "sunset",
    name: "Shafaq",
    isDark: false,
    titleFont: '"Plus Jakarta Sans", sans-serif',
    bg: "#fff8f4",
    cardBg: "#ffffff",
    cardBorder: "#f5d9ca",
    titleColor: "#3a140a",
    accent: "#ea580c",
    accent2: "#e11d48",
    accentSoft: "rgba(234, 88, 12, 0.08)",
    accentBorder: "rgba(234, 88, 12, 0.3)",
    textColor: "#4a2a1f",
    mutedColor: "#8a6355",
    hairline: "rgba(58, 20, 10, 0.1)",
  },
  {
    id: "midnight-violet",
    name: "Tungi binafsha",
    isDark: true,
    titleFont: '"Plus Jakarta Sans", sans-serif',
    bg: "#110c22",
    cardBg: "#1b1434",
    cardBorder: "#30264f",
    titleColor: "#f5f3ff",
    accent: "#a78bfa",
    accent2: "#f472b6",
    accentSoft: "rgba(167, 139, 250, 0.13)",
    accentBorder: "rgba(167, 139, 250, 0.38)",
    textColor: "#d8d2f0",
    mutedColor: "#a197c4",
    hairline: "rgba(196, 181, 253, 0.15)",
  },
  {
    id: "academic",
    name: "Akademik",
    isDark: false,
    titleFont: '"Playfair Display", Georgia, serif',
    bg: "#fbfaf6",
    cardBg: "#ffffff",
    cardBorder: "#e5ddc8",
    titleColor: "#14213d",
    accent: "#1e3a8a",
    accent2: "#b8860b",
    accentSoft: "rgba(30, 58, 138, 0.07)",
    accentBorder: "rgba(30, 58, 138, 0.26)",
    textColor: "#2b3445",
    mutedColor: "#6b6f7b",
    hairline: "rgba(20, 33, 61, 0.1)",
  },
  {
    id: "rose",
    name: "Atirgul",
    isDark: false,
    titleFont: '"Playfair Display", Georgia, serif',
    bg: "#fff7f9",
    cardBg: "#ffffff",
    cardBorder: "#f3d3dd",
    titleColor: "#4a0f27",
    accent: "#be185d",
    accent2: "#f59e0b",
    accentSoft: "rgba(190, 24, 93, 0.07)",
    accentBorder: "rgba(190, 24, 93, 0.28)",
    textColor: "#4b2a36",
    mutedColor: "#8c6372",
    hairline: "rgba(74, 15, 39, 0.1)",
  },
];

export const LAYOUT_LABELS = {
  cover: "Muqova",
  agenda: "Reja",
  cards: "Kartalar",
  stats: "Statistika",
  split: "Matn",
  process: "Bosqichlar",
  comparison: "Taqqoslash",
  conclusion: "Xulosa",
};

export const SUGGESTED_SLIDE_TOPICS = [
  "Sun'iy intellekt kelajagi",
  "Startap va investitsiya rejasi",
  "Kriptovalyuta va blokcheyn",
  "Zamonaviy ta'lim metodlari",
  "Raqamli marketing strategiyasi",
  "Koinot va zamonaviy fizika",
];

/** Slayd ro'yxat maydonlari doim massiv bo'lishini kafolatlaydi. */
function normalizeSlideCollections(s) {
  const asArray = (value) => (Array.isArray(value) ? value : []);
  return {
    bullets: asArray(s.bullets),
    cards: asArray(s.cards),
    stats: asArray(s.stats),
    steps: asArray(s.steps),
    columns: asArray(s.columns),
  };
}

export function hydrateSlidesFromDb(rawSlides = []) {
  return rawSlides.map((raw, idx) => {
    // Slaydlarda rasm yo'q: eski taqdimotlardagi rasm maydonlari tashlab yuboriladi
    const s = { ...raw };
    delete s.imageUrl;
    delete s.imageKey;
    delete s.imageKeyword;
    return {
      ...s,
      id: s.id || Date.now() + idx,
      layout: s.layout || (idx === 0 ? "cover" : "split"),
      ...normalizeSlideCollections(s),
    };
  });
}

export function serializeSlidesForDb(slidesList = []) {
  return slidesList.map((s, idx) => {
    return {
      id: s.id,
      layout: s.layout || (idx === 0 ? "cover" : "split"),
      badge: s.badge || "",
      title: s.title || "",
      subtitle: s.subtitle || "",
      ...normalizeSlideCollections(s),
      quote: s.quote || "",
    };
  });
}

const SHORT_MONTHS = [
  "yan",
  "fev",
  "mar",
  "apr",
  "may",
  "iyn",
  "iyl",
  "avg",
  "sen",
  "okt",
  "noy",
  "dek",
];

export function formatDeckDate(dateValue) {
  if (!dateValue) return "";
  const dt = new Date(dateValue);
  if (Number.isNaN(dt.getTime())) return "";
  const now = new Date();
  const isToday =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  const timeStr = dt.toLocaleTimeString("uz-UZ", {
    hour: "2-digit",
    minute: "2-digit",
  });
  if (isToday) return `Bugun, ${timeStr}`;
  return `${dt.getDate()}-${SHORT_MONTHS[dt.getMonth()]}`;
}

export function getThemeVars(theme) {
  return {
    "--s-bg": theme.bg,
    "--s-card-bg": theme.cardBg,
    "--s-card-border": theme.cardBorder,
    "--s-title": theme.titleColor,
    "--s-text": theme.textColor,
    "--s-muted": theme.mutedColor,
    "--s-accent": theme.accent,
    "--s-accent-2": theme.accent2 || theme.accent,
    "--s-accent-soft": theme.accentSoft,
    "--s-accent-border": theme.accentBorder,
    "--s-hairline": theme.hairline,
    "--s-title-font": theme.titleFont,
  };
}

/** Mavzu tanlagichdagi kichik namuna: fon + aksent ranglari diagonal bo'yicha. */
export function getThemeSwatch(theme) {
  return `linear-gradient(135deg, ${theme.bg} 0 45%, ${theme.accent} 45% 75%, ${
    theme.accent2 || theme.accent
  } 75% 100%)`;
}

/**
 * Saqlangan qoralama — faqat uni yaratgan foydalanuvchi uchun. Boshqa akkauntniki yoki
 * egasi yozilmagan (eski formatdagi) qoralama tiklanmaydi va o'chiriladi.
 */
export function readSavedSlideDraft(currentUserId) {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw);
    if (!currentUserId || String(draft?.ownerId || "") !== String(currentUserId)) {
      localStorage.removeItem(DRAFT_KEY);
      return null;
    }
    if (draft?.slides?.length > 0) {
      draft.slides = hydrateSlidesFromDb(draft.slides);
      return draft;
    }
  } catch {
    // Draft o'qib bo'lmasa null qaytaramiz
  }
  return null;
}

/**
 * AI qaytargan slaydni tahrirlovchi formatiga keltiradi: layout uchun zarur
 * bo'lgan, lekin AI to'ldirmagan bo'limlar bullet'lardan yoki namunaviy matndan yaratiladi.
 */
export function normalizeGeneratedSlide(s, idx) {
  const layout = s.layout || (idx === 0 ? "cover" : "split");
  const bullets = Array.isArray(s.bullets) ? s.bullets : [];
  let cards = Array.isArray(s.cards) ? s.cards : [];
  let stats = Array.isArray(s.stats) ? s.stats : [];
  let steps = Array.isArray(s.steps) ? s.steps : [];
  let columns = Array.isArray(s.columns) ? s.columns : [];

  if (layout === "cards" && cards.length === 0 && bullets.length > 0) {
    cards = bullets.slice(0, 3).map((b, bi) => ({
      title: `${bi + 1}-Yo'nalish`,
      desc: b,
    }));
  }
  if (layout === "stats" && stats.length === 0) {
    stats = [
      {
        value: "85%",
        label: "Samaradorlik",
        desc: bullets[0] || "Asosiy ko'rsatkich",
      },
      {
        value: "2.4x",
        label: "O'sish sur'ati",
        desc: bullets[1] || "Dinamik rivojlanish",
      },
      {
        value: "100+",
        label: "Natijalar",
        desc: bullets[2] || "Amaliy qamrov",
      },
    ];
  }
  if (
    layout === "process" &&
    steps.length === 0 &&
    bullets.length > 0
  ) {
    steps = bullets.slice(0, 3).map((b, si) => ({
      step: String(si + 1).padStart(2, "0"),
      title: `${si + 1}-Bosqich`,
      desc: b,
    }));
  }
  if (layout === "comparison" && columns.length === 0) {
    columns = [
      {
        title: "An'anaviy yondashuv",
        points: bullets.slice(0, 2).length
          ? bullets.slice(0, 2)
          : ["Cheklangan tezlik"],
      },
      {
        title: "Zamonaviy yondashuv",
        points: bullets.slice(2, 4).length
          ? bullets.slice(2, 4)
          : ["Yuqori samaradorlik"],
      },
    ];
  }

  return {
    id: s.id || Date.now() + idx,
    layout,
    badge: s.badge || `Bo'lim ${idx + 1}`,
    title: s.title || `Slayd ${idx + 1}`,
    subtitle: s.subtitle || "",
    bullets,
    cards,
    stats,
    steps,
    columns,
    quote: s.quote || "",
  };
}

/** Layout almashtirilganda yangi layout uchun bo'sh bo'limlarni namunaviy matn bilan to'ldiradi. */
export function withLayoutDefaults(s, newLayout) {
  const next = { ...s, layout: newLayout };
  if (newLayout === "cards" && (!next.cards || next.cards.length === 0)) {
    next.cards = [
      {
        title: "1-Yo'nalish",
        desc: "Ushbu yo'nalish bo'yicha muhim ma'lumot va tahlil.",
      },
      {
        title: "2-Yo'nalish",
        desc: "Ikkinchi ustuvor omil va uning ahamiyati.",
      },
      {
        title: "3-Yo'nalish",
        desc: "Uchinchi istiqbolli strategik jihat.",
      },
    ];
  } else if (
    newLayout === "stats" &&
    (!next.stats || next.stats.length === 0)
  ) {
    next.stats = [
      {
        value: "85%",
        label: "Samaradorlik",
        desc: "Jarayonlarni optimallashtirish ko'rsatkichi",
      },
      {
        value: "2.4x",
        label: "O'sish sur'ati",
        desc: "Yillik rivojlanish ko'rsatkichi",
      },
      {
        value: "100+",
        label: "Yangi loyihalar",
        desc: "Joriy etilgan yechimlar soni",
      },
    ];
  } else if (
    newLayout === "process" &&
    (!next.steps || next.steps.length === 0)
  ) {
    next.steps = [
      {
        step: "01",
        title: "Tayyorgarlik",
        desc: "Dastlabki reja va tadqiqot",
      },
      {
        step: "02",
        title: "Amaliyot",
        desc: "Asosiy jarayonni joriy qilish",
      },
      {
        step: "03",
        title: "Natija",
        desc: "Monitoring va samaradorlikni baholash",
      },
    ];
  } else if (
    newLayout === "comparison" &&
    (!next.columns || next.columns.length === 0)
  ) {
    next.columns = [
      {
        title: "An'anaviy usul",
        points: ["Cheklangan tezlik", "Qo'lda bajarish talab etiladi"],
      },
      {
        title: "Innovatsion usul",
        points: [
          "To'liq avtomatlashtirilgan",
          "Yuqori aniqlik va tezlik",
        ],
      },
    ];
  } else if (
    newLayout === "agenda" &&
    (!next.bullets || next.bullets.length === 0)
  ) {
    next.bullets = ["Kirish", "Asosiy qism", "Amaliy misollar", "Xulosa"];
  } else if (newLayout === "conclusion" && !next.quote) {
    next.quote =
      "To'g'ri rejalashtirish va yangi texnologiyalar kelajak muvaffaqiyatini belgilaydi.";
  }
  return next;
}

/**
 * Reja slaydi bandlari: rejadan keyingi slaydlar sarlavhalari (bo'sh va takrorlar
 * tashlanadi). Sarlavhalar tahrirlangach rejani bir bosishda yangilash uchun.
 */
export function buildAgendaFromSlides(slidesList, agendaIndex) {
  const seen = new Set();
  const items = [];
  slidesList.slice(agendaIndex + 1).forEach((s) => {
    const title = String(s?.title || "").trim();
    const key = title.toLowerCase();
    if (!title || seen.has(key)) return;
    seen.add(key);
    items.push(title);
  });
  return items;
}

/** "Slayd qo'shish" tugmasi uchun namunaviy slayd (layout navbatma-navbat almashadi). */
export function createNewSlide(index) {
  const availableLayouts = [
    "cards",
    "stats",
    "split",
    "process",
    "comparison",
  ];
  const layout = availableLayouts[index % availableLayouts.length];

  const newSlide = {
    id: Date.now(),
    layout,
    badge: "Yangi bo'lim",
    title: "Yangi slayd sarlavhasi",
    subtitle: "Qo'shimcha tahliliy izoh va maqsad",
    bullets: [
      "Birinchi muhim ko'rsatkich yoki fakt",
      "Ikkinchi chuqur tahliliy fikr",
    ],
    cards: [
      { title: "Omil 1", desc: "Asosiy parametrlar va uning natijalari." },
      { title: "Omil 2", desc: "Samaradorlikni oshirish usullari." },
      { title: "Omil 3", desc: "Kelajakdagi rivojlanish yo'nalishi." },
    ],
    stats: [
      {
        value: "90%",
        label: "Muvaffaqiyat",
        desc: "Rejalashtirilgan vazifalar bajarilishi",
      },
      {
        value: "3x",
        label: "Tezlashuv",
        desc: "Vaqt tejalishi va samaradorlik",
      },
      {
        value: "50+",
        label: "Hamkorlar",
        desc: "Global miqyosdagi ishonchli aloqalar",
      },
    ],
    steps: [
      { step: "01", title: "Reja", desc: "Vazifalarni belgilash" },
      { step: "02", title: "Ijro", desc: "Amaliyotga tatbiq qilish" },
      { step: "03", title: "Tahlil", desc: "Xulosalar chiqarish" },
    ],
    columns: [
      {
        title: "Klassik",
        points: ["Ko'proq resurs talab etiladi", "Sekin jarayon"],
      },
      { title: "Zamonaviy", points: ["Tejamkor va tezkor", "Yuqori natija"] },
    ],
    quote: "Har bir yangi qadam yangi imkoniyatlar eshigini ochadi.",
  };
  return newSlide;
}
