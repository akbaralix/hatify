// Slayd studiyasi: mavzular, tayyor rasmlar va slayd ma'lumotlarini tayyorlovchi sof funksiyalar
import slideTechImg from "../../assets/images/slides/slide_tech_innovation_1795968808009.jpg";
import slideStrategyImg from "../../assets/images/slides/slide_strategy_growth_1795968807755.jpg";
import slideScienceImg from "../../assets/images/slides/slide_science_research_1795968810312.jpg";
import slideEducationImg from "../../assets/images/slides/slide_education_clarity_1795968807899.jpg";
import coverIndigoImg from "../../assets/images/slides/cover_indigo_peaks_1795791496631.jpg";
import coverStudioImg from "../../assets/images/slides/cover_studio_prisms_1795791497263.jpg";
import coverCosmicImg from "../../assets/images/slides/cover_cosmic_waves_1795791495161.jpg";
import coverLibraryImg from "../../assets/images/slides/cover_library_dusk_1795791495760.jpg";

export const DRAFT_KEY = "hatify_slayd_draft";

export const SLIDE_IMAGE_MAP = {
  tech: slideTechImg,
  strategy: slideStrategyImg,
  science: slideScienceImg,
  education: slideEducationImg,
  studio: coverStudioImg,
  indigo: coverIndigoImg,
  cosmic: coverCosmicImg,
  library: coverLibraryImg,
};

export const SLIDE_IMAGE_KEYS = Object.keys(SLIDE_IMAGE_MAP);

const SLIDE_IMAGES = SLIDE_IMAGE_KEYS.map((k) => SLIDE_IMAGE_MAP[k]);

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
    accentSoft: "rgba(220, 38, 38, 0.08)",
    accentBorder: "rgba(220, 38, 38, 0.28)",
    textColor: "#3f3f46",
    mutedColor: "#71717a",
    hairline: "rgba(24, 24, 27, 0.09)",
  },
];

export const LAYOUT_LABELS = {
  cover: "Muqova",
  cards: "Kartalar",
  stats: "Statistika",
  split: "Matn va Surat",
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

// Slayd mavzusidagi kalit so'zlarga mos tayyor rasm: birinchi (muqova) slayd uchun `cover`, qolganlari uchun `body`
const CONTEXTUAL_IMAGE_RULES = [
  {
    keywords: ["ai", "tech", "digital", "block", "cyber", "intellekt", "dastur"],
    cover: "studio",
    body: "tech",
  },
  {
    keywords: ["science", "physics", "space", "math", "lab", "koinot", "fizika"],
    cover: "cosmic",
    body: "science",
  },
  {
    keywords: ["business", "market", "growth", "finance", "invest", "startap", "strateg"],
    cover: "indigo",
    body: "strategy",
  },
  {
    keywords: ["educat", "book", "study", "ta'lim", "kitob", "maktab"],
    cover: "library",
    body: "education",
  },
];

export function pickContextualSlideImageKey(slide, index) {
  const hint =
    `${slide?.imageKeyword || ""} ${slide?.title || ""}`.toLowerCase();
  const rule = CONTEXTUAL_IMAGE_RULES.find(({ keywords }) =>
    keywords.some((keyword) => hint.includes(keyword)),
  );
  if (rule) {
    return index === 0 ? rule.cover : rule.body;
  }
  return SLIDE_IMAGE_KEYS[index % SLIDE_IMAGE_KEYS.length];
}

export function isRemoteProxyImageUrl(url) {
  return (
    typeof url === "string" &&
    url.startsWith("/api/slides/images/proxy?url=") &&
    url.length <= 1000
  );
}

export function inferImageKeyFromUrl(url) {
  if (!url || typeof url !== "string") return "";
  const found = SLIDE_IMAGE_KEYS.find((k) => SLIDE_IMAGE_MAP[k] === url);
  return found || "";
}

function resolveSlideImage(slide, index) {
  const contextualKey = pickContextualSlideImageKey(slide, index);
  const validKey =
    slide?.imageKey && SLIDE_IMAGE_MAP[slide.imageKey]
      ? slide.imageKey
      : contextualKey;

  if (isRemoteProxyImageUrl(slide?.imageUrl)) {
    return {
      imageKey: validKey,
      imageUrl: slide.imageUrl,
    };
  }

  if (slide?.imageKey && SLIDE_IMAGE_MAP[slide.imageKey]) {
    return {
      imageKey: slide.imageKey,
      imageUrl: SLIDE_IMAGE_MAP[slide.imageKey],
    };
  }
  const inferred = inferImageKeyFromUrl(slide?.imageUrl);
  if (inferred) {
    return { imageKey: inferred, imageUrl: SLIDE_IMAGE_MAP[inferred] };
  }
  if (
    typeof slide?.imageUrl === "string" &&
    slide.imageUrl.length > 0 &&
    !slide.imageUrl.includes("unsplash.com") &&
    !slide.imageUrl.includes("picsum.photos")
  ) {
    return { imageKey: validKey, imageUrl: slide.imageUrl };
  }
  return { imageKey: validKey, imageUrl: SLIDE_IMAGE_MAP[validKey] };
}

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
  return rawSlides.map((s, idx) => {
    const { imageKey, imageUrl } = resolveSlideImage(s, idx);
    return {
      ...s,
      id: s.id || Date.now() + idx,
      layout: s.layout || (idx === 0 ? "cover" : "split"),
      ...normalizeSlideCollections(s),
      imageKey,
      imageUrl,
    };
  });
}

export function serializeSlidesForDb(slidesList = []) {
  return slidesList.map((s, idx) => {
    const imageKey =
      (s.imageKey && SLIDE_IMAGE_MAP[s.imageKey] ? s.imageKey : "") ||
      inferImageKeyFromUrl(s.imageUrl) ||
      pickContextualSlideImageKey(s, idx);
    const persistedImageUrl = isRemoteProxyImageUrl(s.imageUrl)
      ? s.imageUrl
      : "";
    return {
      id: s.id,
      layout: s.layout || (idx === 0 ? "cover" : "split"),
      badge: s.badge || "",
      title: s.title || "",
      subtitle: s.subtitle || "",
      ...normalizeSlideCollections(s),
      quote: s.quote || "",
      imageKeyword: s.imageKeyword || "",
      imageKey,
      imageUrl: persistedImageUrl,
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
    "--s-accent-soft": theme.accentSoft,
    "--s-accent-border": theme.accentBorder,
    "--s-hairline": theme.hairline,
    "--s-title-font": theme.titleFont,
  };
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
export function normalizeGeneratedSlide(s, idx, topic) {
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

  const imageKey = pickContextualSlideImageKey(s, idx);
  const remoteImageUrl = isRemoteProxyImageUrl(s.imageUrl)
    ? s.imageUrl
    : "";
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
    imageKeyword: s.imageKeyword || topic,
    imageKey,
    imageUrl: remoteImageUrl || SLIDE_IMAGE_MAP[imageKey],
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
  } else if (newLayout === "conclusion" && !next.quote) {
    next.quote =
      "To'g'ri rejalashtirish va yangi texnologiyalar kelajak muvaffaqiyatini belgilaydi.";
  }
  return next;
}

/** "Slayd qo'shish" tugmasi uchun namunaviy slayd (layout navbatma-navbat almashadi). */
export function createNewSlide(index, topic) {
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
    imageKeyword: topic || "modern technology",
    imageKey: SLIDE_IMAGE_KEYS[index % SLIDE_IMAGE_KEYS.length],
    imageUrl: SLIDE_IMAGES[index % SLIDE_IMAGES.length],
  };
  return newSlide;
}
