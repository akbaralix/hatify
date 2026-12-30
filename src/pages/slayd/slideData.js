// Slayd studiyasi: slayd ma'lumotlarini tayyorlovchi sof funksiyalar
export const DRAFT_KEY = "hatify_slayd_draft";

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
      icon: s.icon || "",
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
    icon: s.icon || "",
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
