/**
 * Taqdimot andozalari. `family` — slaydlarning joylashuvi (slideTemplates.css dagi .tpl-*),
 * `colors` — shu joylashuvning rang to'plami.
 * ID'lar serverdagi SlideDeck.js bilan bir xil bo'lishi shart (server/db/Slide/slideThemes.test.js).
 */
export const TEMPLATES = [
  {
    id: "blocks-violet",
    name: "Rangli bloklar",
    note: "Yorqin va jonli: dars va loyihalar uchun",
    family: "blocks",
    colors: {
      paper: "#ffffff",
      ink: "#1b1b1f",
      muted: "#5f5f6b",
      panel: "#f0f0f2",
      primary: "#4a1fd0",
      second: "#e0600f",
      pop: "#adf95f",
    },
  },
  {
    id: "business-blue",
    name: "Biznes",
    note: "Sokin va rasmiy: ma'ruza va hisobotlar uchun",
    family: "business",
    colors: {
      paper: "#ebe9e3",
      ink: "#2a22cc",
      muted: "#4b46b8",
      panel: "#aeaca7",
      primary: "#2a22cc",
      second: "#2a22cc",
      pop: "#ffffff",
    },
  },
  {
    id: "strategy-blue",
    name: "Strategiya",
    note: "Yirik sarlavha va shakllar: himoya va g'oyalar uchun",
    family: "strategy",
    colors: {
      paper: "#ebe9e3",
      ink: "#2a22cc",
      muted: "#4b46b8",
      panel: "#b9b7b2",
      primary: "#2a22cc",
      second: "#2a22cc",
      pop: "#ffffff",
    },
  },
  {
    id: "blocks-teal",
    name: "Rangli bloklar, yashil",
    note: "Yorqin va jonli: dars va loyihalar uchun",
    family: "blocks",
    colors: {
      paper: "#ffffff",
      ink: "#14211f",
      muted: "#55635f",
      panel: "#edf2f0",
      primary: "#0b6b5d",
      second: "#cf3467",
      pop: "#ffd84d",
    },
  },
  {
    id: "business-green",
    name: "Biznes, zumrad",
    note: "Sokin va rasmiy: ma'ruza va hisobotlar uchun",
    family: "business",
    colors: {
      paper: "#f0ede3",
      ink: "#14523f",
      muted: "#3f6a5b",
      panel: "#b3bcae",
      primary: "#14523f",
      second: "#14523f",
      pop: "#ffffff",
    },
  },
  {
    id: "strategy-red",
    name: "Strategiya, qizil",
    note: "Yirik sarlavha va shakllar: himoya va g'oyalar uchun",
    family: "strategy",
    colors: {
      paper: "#f3eee8",
      ink: "#9c1f1a",
      muted: "#86443f",
      panel: "#d3cac0",
      primary: "#9c1f1a",
      second: "#9c1f1a",
      pop: "#ffffff",
    },
  },
];

export const DEFAULT_TEMPLATE_ID = TEMPLATES[0].id;

/** Andozalardan oldingi "uslub"larda saqlangan taqdimotlar eng yaqin andozada ochiladi. */
const LEGACY_THEMES = {
  "warm-cream": "business-blue",
  ocean: "business-blue",
  academic: "business-blue",
  emerald: "business-green",
  "dark-pro": "strategy-blue",
  graphite: "strategy-red",
  sunset: "strategy-red",
  rose: "strategy-red",
};

export function getTemplate(id) {
  const templateId = LEGACY_THEMES[id] || id;
  return TEMPLATES.find((t) => t.id === templateId) || TEMPLATES[0];
}

export function getTemplateVars(template) {
  return Object.fromEntries(
    Object.entries(template.colors).map(([name, value]) => [`--t-${name}`, value]),
  );
}

/** Andozani tanlashda ko'rsatiladigan namuna slaydlar (haqiqiy slaydlar bilan bir xil tuzilishda). */
export const SAMPLE_SLIDES = [
  {
    id: "s1",
    layout: "cover",
    badge: "Taqdimot",
    title: "Suvning tabiatda aylanishi",
    subtitle: "Bir tomchi suv okeandan tog'gacha qanday yo'l bosadi",
    bullets: ["Suv doimo harakatda", "Uni quyosh harakatga keltiradi"],
  },
  {
    id: "s2",
    layout: "agenda",
    badge: "Reja",
    title: "Taqdimot rejasi",
    subtitle: "Bugun ko'rib chiqiladigan masalalar",
    bullets: ["Suv aylanishi nima?", "Asosiy bosqichlar", "Raqamlarda", "Inson ta'siri", "Xulosa"],
  },
  {
    id: "s3",
    layout: "split",
    badge: "Kirish",
    icon: "recycle",
    title: "Suv aylanishi nima?",
    subtitle: "Tabiatdagi uzluksiz jarayon",
    bullets: [
      "Suv yer yuzasi va atmosfera o'rtasida to'xtovsiz aylanadi.",
      "Jarayonni quyosh issiqligi va tortishish kuchi boshqaradi.",
      "U daryo, ko'l va yer osti suvlarini to'ldirib turadi.",
    ],
  },
  {
    id: "s4",
    layout: "cards",
    badge: "Tushunchalar",
    icon: "book-open",
    title: "Asosiy tushunchalar",
    subtitle: "Uch hodisa, bitta aylanish",
    cards: [
      { title: "Bug'lanish", desc: "Quyosh suvni isitadi va u bug'ga aylanib ko'tariladi." },
      { title: "Kondensatsiya", desc: "Bug' soviydi va mayda tomchilardan bulut hosil bo'ladi." },
      { title: "Yog'in", desc: "Tomchilar yiriklashib, yomg'ir yoki qor bo'lib yog'adi." },
    ],
  },
  {
    id: "s5",
    layout: "stats",
    badge: "Raqamlar",
    icon: "chart-pie",
    title: "Suv raqamlarda",
    subtitle: "Yerdagi suv qayerda to'plangan",
    stats: [
      { icon: "droplets", value: "97%", label: "Sho'r suv", desc: "Okean va dengizlarda joylashgan" },
      { icon: "mountain", value: "3%", label: "Chuchuk suv", desc: "Asosan muzlik va yer ostida" },
      { icon: "users", value: "1%", label: "Ochiq suv", desc: "Inson oson foydalana oladigan qismi" },
    ],
  },
  {
    id: "s6",
    layout: "process",
    badge: "Bosqichlar",
    title: "Bosqichma-bosqich",
    subtitle: "Tomchining yo'li",
    steps: [
      { step: "01", title: "Ko'tariladi", desc: "Okean suvi bug'lanadi" },
      { step: "02", title: "To'planadi", desc: "Bulutlar hosil bo'ladi" },
      { step: "03", icon: "droplets", title: "Qaytadi", desc: "Yog'in daryolarga quyiladi" },
    ],
  },
  {
    id: "s7",
    layout: "comparison",
    badge: "Taqqoslash",
    title: "Inson ta'siri",
    subtitle: "Isrof va tejamkorlik",
    columns: [
      { title: "Isrofgarchilik", points: ["Suv manbalari kamayadi", "Tuproq sho'rlanadi"] },
      { title: "Tejamkorlik", points: ["Suv zaxirasi saqlanadi", "Hosildorlik ortadi"] },
    ],
  },
  {
    id: "s8",
    layout: "conclusion",
    badge: "Xulosa",
    title: "Xulosa",
    subtitle: "Asosiy fikrlar",
    quote: "Suv yo'qolmaydi, u faqat shaklini va joyini o'zgartiradi.",
    bullets: ["Aylanish uzluksiz davom etadi", "Suvni tejash har birimizga bog'liq"],
  },
];
