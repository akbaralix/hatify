/**
 * Hatify'ning animatsiyali qahramonlari va ularni "kiyintirish".
 *
 * Avatar serverga rasm emas, qisqa "retsept" sifatida yuboriladi:
 *   /hatify-avatar/<qahramon>[/<bosh>.<yuz>.<bo'yin>]   (masalan: /hatify-avatar/2/cap.glasses.-)
 * Server buni oddiy yo'l sifatida qabul qiladi (sanitizeMediaUrl), host va o'yinchi esa
 * shu retseptdan brauzerning o'zida bitta SVG chizadi — kiyimlar qahramon bilan birga sakraydi.
 *
 * Animatsiya SMIL'da: <img> ichidagi SVG'da CSS animatsiyalari ishlamaydi, SMIL esa ishlaydi.
 */

const AVATAR_PREFIX = "/hatify-avatar/";

/**
 * Qahramonlar ismi — mashhur o'zbek ismlari, takrorlanmaydi (tartib: 1..17).
 * Qizcha qahramonlar (4, 8, 12, 16) — qiz ismlari. 17 — logodagi maskot, brend nomi.
 */
export const HERO_NAMES = [
  "Temur",
  "Bobur",
  "Jasur",
  "Madina",
  "Jahongir",
  "Sardor",
  "Aziz",
  "Sevara",
  "Ulug'bek",
  "Otabek",
  "Doston",
  "Dilnoza",
  "Javohir",
  "Sherzod",
  "Shohruh",
  "Zarina",
  "Hatifyjon",
];
export const HERO_COUNT = HERO_NAMES.length;
const MASCOT_HERO = 17;
/** Studiyadagi tartib: logodagi maskot birinchi, qolganlari raqam bo'yicha. */
export const HERO_ORDER = [
  MASCOT_HERO,
  ...Array.from({ length: HERO_COUNT - 1 }, (_, idx) => idx + 1),
];
const NONE = "-";

// ==================== Qahramon qismlari ====================
const PALETTES = [
  ["#6161ff", "#4b4bc9"],
  ["#00c875", "#00a35f"],
  ["#fdab3d", "#e08f1f"],
  ["#ff7575", "#e05656"],
  ["#3ac9ff", "#1ea6dc"],
  ["#9d50dd", "#7f37bd"],
  ["#ffcc00", "#e0b000"],
  ["#ff5ac4", "#e03ea6"],
];

const BODIES = [
  (c) => `<circle cx="256" cy="282" r="150" fill="${c}"/>`,
  (c) =>
    `<path d="M256 112c96 0 158 74 158 178 0 86-70 130-158 130S98 376 98 290c0-104 62-178 158-178z" fill="${c}"/>`,
  (c) => `<rect x="106" y="132" width="300" height="290" rx="90" fill="${c}"/>`,
  (c) =>
    `<path d="M256 120c70 0 104 52 112 104 44 22 58 70 58 104 0 64-70 96-170 96S86 396 86 328c0-34 14-82 58-104 8-52 42-104 112-104z" fill="${c}"/>`,
  // Logodagi maskot: uch tepachali "olov" shakli (logo koordinatasida chizilib, kichraytirilgan)
  (c, d) =>
    `<g transform="${MASCOT_FRAME}"><path d="M300 460C360 460 410 530 465 580 510 560 560 380 610 300 640 250 670 220 705 220 780 220 880 320 1000 470 1040 500 1060 470 1065 420 1070 330 1080 285 1130 285 1300 290 1540 560 1540 880 1540 1220 1250 1440 845 1440 420 1440 120 1200 120 830 120 640 200 460 300 460Z" fill="${c}" stroke="${d}" stroke-width="30" stroke-linejoin="round"/></g>`,
];

const REGULAR_BODY_COUNT = 4;

/** Logo rasmi koordinatalaridan (≈1660px) avatar maydoniga o'tkazish. */
const MASCOT_FRAME = "translate(86 118) scale(0.24) translate(-120 -220)";

/** Maskot ko'zlari: o'ngga qaragan "loviya" — ellips va chap tomonidagi tana rangli o'yiq. */
const mascotEyes = () =>
  `<g transform="${MASCOT_FRAME}">
    <ellipse cx="835" cy="1000" rx="170" ry="248" fill="#6161ff" transform="rotate(-14 835 1000)"/>
    <circle cx="680" cy="1010" r="72" fill="#ffffff"/>
    <ellipse cx="1270" cy="935" rx="150" ry="232" fill="#6161ff" transform="rotate(-8 1270 935)"/>
    <circle cx="1122" cy="938" r="64" fill="#ffffff"/>
  </g>`;

/**
 * Maskot shaffof ko'zoynak taqqanda: katta "loviya" ko'zlar linzaga sig'maydi — xuddi shu
 * shakldagi kichik ko'zlar linza markazlarida (yuz koordinatasida, faceShift bilan) chiziladi.
 */
const mascotLensEyes = () =>
  `<ellipse cx="210" cy="264" rx="22" ry="31" fill="#6161ff" transform="rotate(-12 210 264)"/>
   <circle cx="198" cy="266" r="9" fill="#ffffff"/>
   <ellipse cx="310" cy="262" rx="21" ry="30" fill="#6161ff" transform="rotate(-8 310 262)"/>
   <circle cx="298" cy="263" r="8" fill="#ffffff"/>`;

/** Bosh kiyimlar yumaloq tana uchun chizilgan; boshqa tanalarga tepa nuqtasi va kengligi bo'yicha moslanadi. */
const HEAD_FIT = [
  { top: 132, scale: 1 },
  { top: 112, scale: 1.06 },
  { top: 132, scale: 1.14 },
  { top: 120, scale: 0.84 },
  { top: 136, scale: 1.04 },
];

const EXTRAS = [
  (c, d) =>
    `<path d="M170 168l-22-74 70 46z" fill="${d}"/><path d="M342 168l22-74-70 46z" fill="${d}"/>`,
  (c, d) =>
    `<circle cx="150" cy="160" r="46" fill="${c}"/><circle cx="150" cy="160" r="24" fill="${d}"/><circle cx="362" cy="160" r="46" fill="${c}"/><circle cx="362" cy="160" r="24" fill="${d}"/>`,
  (c, d) =>
    `<path d="M256 136V74" stroke="${d}" stroke-width="12" stroke-linecap="round"/><circle cx="256" cy="66" r="20" fill="#ffcc00" stroke="${d}" stroke-width="8"/>`,
  (c) =>
    `<rect x="170" y="40" width="54" height="140" rx="27" fill="${c}"/><rect x="186" y="62" width="22" height="100" rx="11" fill="#ffffff" opacity=".55"/><rect x="288" y="40" width="54" height="140" rx="27" fill="${c}"/><rect x="304" y="62" width="22" height="100" rx="11" fill="#ffffff" opacity=".55"/>`,
  () =>
    `<path d="M186 150l-6-74 46 40 30-58 30 58 46-40-6 74z" fill="#ffcc00" stroke="#e0a800" stroke-width="8" stroke-linejoin="round"/>`,
  () =>
    `<path d="M140 196c0-76 52-118 116-118s116 42 116 118z" fill="#323338"/><rect x="128" y="182" width="256" height="34" rx="17" fill="#535768"/><circle cx="256" cy="74" r="20" fill="#ff7575"/>`,
  (c, d) =>
    `<path d="M220 142c-6-40 18-66 44-62-14 14-12 30 2 40 6-30 34-42 56-30-22 8-24 30-14 52z" fill="${d}"/>`,
  () => "",
];

const normalEyes = () =>
  `<circle cx="206" cy="262" r="34" fill="#fff"/><circle cx="306" cy="262" r="34" fill="#fff"/><circle cx="214" cy="268" r="17" fill="#1d1d2b"/><circle cx="298" cy="268" r="17" fill="#1d1d2b"/><circle cx="220" cy="261" r="6" fill="#fff"/><circle cx="304" cy="261" r="6" fill="#fff"/>`;
const sunglassEyes = () =>
  `<path d="M158 238h196v18c0 30-22 44-50 44-26 0-40-16-48-30-8 14-22 30-48 30-28 0-50-14-50-44z" fill="#1d1d2b"/><path d="M176 250l26-8" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".6"/>`;
const cyclopsEye = () =>
  `<circle cx="256" cy="250" r="56" fill="#fff"/><circle cx="264" cy="258" r="28" fill="#1d1d2b"/><circle cx="274" cy="246" r="10" fill="#fff"/>`;

const EYES = [
  normalEyes,
  () =>
    `<path d="M178 270q28-34 56 0" stroke="#1d1d2b" stroke-width="13" fill="none" stroke-linecap="round"/><path d="M278 270q28-34 56 0" stroke="#1d1d2b" stroke-width="13" fill="none" stroke-linecap="round"/>`,
  () =>
    `<circle cx="206" cy="262" r="33" fill="#fff"/><circle cx="306" cy="262" r="33" fill="#fff"/><circle cx="220" cy="264" r="17" fill="#1d1d2b"/><circle cx="320" cy="264" r="17" fill="#1d1d2b"/><circle cx="226" cy="257" r="6" fill="#fff"/><circle cx="326" cy="257" r="6" fill="#fff"/>`,
  () =>
    `<circle cx="204" cy="262" r="38" fill="#fff" stroke="#1d1d2b" stroke-width="10"/><circle cx="308" cy="262" r="38" fill="#fff" stroke="#1d1d2b" stroke-width="10"/><path d="M242 262h28" stroke="#1d1d2b" stroke-width="10"/><circle cx="210" cy="266" r="14" fill="#1d1d2b"/><circle cx="302" cy="266" r="14" fill="#1d1d2b"/>`,
  cyclopsEye,
  sunglassEyes,
];

const MOUTHS = [
  () =>
    `<path d="M206 330q50 46 100 0" stroke="#1d1d2b" stroke-width="13" fill="none" stroke-linecap="round"/>`,
  () =>
    `<path d="M200 322q56 70 112 0z" fill="#1d1d2b"/><path d="M226 352q30 22 60 0q-30-14-60 0z" fill="#ff7575"/>`,
  () =>
    `<path d="M208 326q48 40 96 0z" fill="#1d1d2b"/><rect x="232" y="326" width="20" height="16" rx="3" fill="#fff"/><rect x="260" y="326" width="20" height="16" rx="3" fill="#fff"/>`,
  () =>
    `<path d="M216 336q40 22 80 0" stroke="#1d1d2b" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M262 344q4 34 26 26 10-6 2-30z" fill="#ff7575" stroke="#1d1d2b" stroke-width="6"/>`,
  () =>
    `<ellipse cx="256" cy="342" rx="26" ry="30" fill="#1d1d2b"/><ellipse cx="256" cy="356" rx="16" ry="12" fill="#ff7575"/>`,
];

function bow(x, y, rot, color, knot, size = 1) {
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${size})">
    <path d="M0 0C-38-40-82-24-74 8-68 36-32 32 0 0z" fill="${color}"/>
    <path d="M0 0C38-40 82-24 74 8 68 36 32 32 0 0z" fill="${color}"/>
    <path d="M-6 6-30 58-10 50 0 66 4 10z" fill="${knot}"/>
    <path d="M6 6 30 58 10 50 0 66-4 10z" fill="${knot}"/>
    <ellipse cx="-44" cy="-10" rx="16" ry="9" fill="#fff" opacity=".35" transform="rotate(-20 -44 -10)"/>
    <ellipse cx="44" cy="-10" rx="16" ry="9" fill="#fff" opacity=".35" transform="rotate(20 44 -10)"/>
    <circle r="17" fill="${knot}"/>
  </g>`;
}

function flower(x, y, petal, r = 13) {
  const petals = [0, 72, 144, 216, 288]
    .map((a) => {
      const rad = (a * Math.PI) / 180;
      return `<circle cx="${(x + Math.cos(rad) * r).toFixed(1)}" cy="${(y + Math.sin(rad) * r).toFixed(1)}" r="${r}" fill="${petal}"/>`;
    })
    .join("");
  return `${petals}<circle cx="${x}" cy="${y}" r="${r * 0.7}" fill="#ffd23f"/>`;
}

const bangs = (hair) =>
  `<path d="M112 250C104 160 172 116 256 116S408 160 400 250C388 226 370 208 346 202 334 222 312 226 300 206 282 226 256 228 244 206 226 224 200 222 188 204 160 208 128 226 112 250z" fill="${hair}"/>
   <path d="M170 150C200 132 236 126 268 128" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity=".22" fill="none"/>`;

const lashEyes = () => `
  <circle cx="206" cy="262" r="35" fill="#fff"/><circle cx="306" cy="262" r="35" fill="#fff"/>
  <circle cx="212" cy="267" r="21" fill="#2a1a3a"/><circle cx="300" cy="267" r="21" fill="#2a1a3a"/>
  <circle cx="220" cy="258" r="8" fill="#fff"/><circle cx="308" cy="258" r="8" fill="#fff"/>
  <circle cx="205" cy="276" r="4" fill="#fff" opacity=".8"/><circle cx="293" cy="276" r="4" fill="#fff" opacity=".8"/>
  <g stroke="#2a1a3a" stroke-width="8" stroke-linecap="round">
    <path d="M176 246l-16-10"/><path d="M184 235l-11-14"/><path d="M196 229l-6-16"/>
    <path d="M336 246l16-10"/><path d="M328 235l11-14"/><path d="M316 229l6-16"/>
  </g>`;

const MOUTH_LIPS = () =>
  `<path d="M226 330q30 30 60 0q-30 10-60 0z" fill="#d6336c"/><path d="M240 336q16 8 32 0" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".5" fill="none"/>`;
const MOUTH_SWEET = () =>
  `<path d="M222 328q34 34 68 0" stroke="#2a1a3a" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M244 344q12 18 26 6" fill="#ff7aa8"/>`;

const heartCheeks = (color) =>
  [148, 330]
    .map(
      (x) =>
        `<path d="M${x + 17} 330c-14-10-24-18-24-28a12 12 0 0 1 24-4 12 12 0 0 1 24 4c0 10-10 18-24 28z" fill="${color}" opacity=".55"/>`,
    )
    .join("");

const roundCheeks = `<circle cx="168" cy="318" r="20" fill="#ff7575" opacity=".35"/><circle cx="344" cy="318" r="20" fill="#ff7575" opacity=".35"/>`;

const FLOWER_CROWN = `<path d="M150 170q106-70 212 0" stroke="#5fbf6a" stroke-width="10" fill="none" stroke-linecap="round"/>
  ${flower(162, 166, "#ff6fae")}${flower(208, 134, "#ffffff")}${flower(256, 122, "#b98cff")}${flower(304, 134, "#ffffff")}${flower(350, 166, "#ff6fae")}`;

function cap(main, band, brim, letter) {
  return `<path d="M144 208C144 128 196 94 256 94S368 128 368 208Z" fill="${main}"/>
  <path d="M200 112C222 100 244 96 266 96" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity=".3" fill="none"/>
  <path d="M256 96V206" stroke="${band}" stroke-width="6"/>
  <rect x="140" y="192" width="232" height="22" rx="11" fill="${band}"/>
  <path d="M332 196C396 184 446 194 460 214 436 230 384 226 332 216Z" fill="${brim}"/>
  <circle cx="256" cy="94" r="11" fill="${brim}"/>
  <circle cx="206" cy="152" r="24" fill="#fff"/>
  <text x="206" y="162" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="28" fill="${letter}">H</text>`;
}

/** Qizcha qahramonlar: soch kiyim ostida qoladi, bezaklar (bantik, gul) esa kiyim tanlansa yechiladi. */
const GIRLS = {
  3: {
    colors: ["#ff8ac8", "#e766aa"],
    body: 0,
    hairBack: "",
    hairFront: "",
    ornament: bow(338, 146, 16, "#ff3d8b", "#d81b6b", 0.95),
    mouth: MOUTH_LIPS,
    cheeks: heartCheeks("#ff4f9a"),
  },
  7: {
    colors: ["#b98cff", "#9a6ee6"],
    body: 0,
    hairBack: `<circle cx="120" cy="196" r="58" fill="#4a2c6b"/><circle cx="392" cy="196" r="58" fill="#4a2c6b"/>`,
    hairFront: bangs("#4a2c6b"),
    ornament: `${bow(112, 172, -30, "#ff6fae", "#e0468e", 0.55)}${bow(400, 172, 30, "#ff6fae", "#e0468e", 0.55)}`,
    mouth: MOUTH_SWEET,
    cheeks: heartCheeks("#ff6fae"),
  },
  11: {
    colors: ["#ffb38a", "#f0915f"],
    body: 1,
    hairBack: "",
    hairFront: "",
    ornament: FLOWER_CROWN,
    mouth: MOUTH_SWEET,
    cheeks: heartCheeks("#ff6f91"),
  },
  15: {
    colors: ["#7fd6ff", "#4fb8ea"],
    body: 0,
    hairBack: `<path d="M94 282C86 168 160 110 256 110S426 168 418 282L422 366Q406 390 378 382L372 300H140L134 382Q106 390 90 366Z" fill="#8b4a2b"/>`,
    hairFront: bangs("#8b4a2b"),
    ornament: bow(352, 158, 20, "#ffd23f", "#f0a500", 0.6),
    mouth: MOUTH_LIPS,
    cheeks: heartCheeks("#ff6f91"),
  },
};

/** 0..15 indeksdagi qahramonning asosiy ko'rinishi. */
function heroParts(i) {
  const pick = (arr, k) =>
    arr[(i * k + Math.floor(i / arr.length)) % arr.length];
  if (i === MASCOT_HERO - 1) {
    // Logodagidek: oq tana, brend binafsha "loviya" ko'zlar, og'izsiz
    return {
      color: "#ffffff",
      shade: "#c9c2ff",
      body: 4,
      back: "",
      ornament: "",
      hair: "",
      eyes: mascotEyes,
      mouth: () => "",
      cheeks: "",
      eyeY: 298,
      // Ko'zoynaklar ko'zlar ustiga tushishi uchun (ko'zlar o'ngroq va pastroqda)
      faceShift: "translate(52 36)",
      lensEyes: mascotLensEyes,
    };
  }
  const girl = GIRLS[i];
  if (girl) {
    const [color, shade] = girl.colors;
    return {
      color,
      shade,
      body: girl.body,
      back: girl.hairBack,
      hair: girl.hairFront,
      ornament: girl.ornament,
      eyes: lashEyes,
      mouth: girl.mouth,
      cheeks: girl.cheeks,
    };
  }
  const [color, shade] = PALETTES[i % PALETTES.length];
  // Faqat 4 ta oddiy shakl orasidan (5-shakl — maskotniki; aks holda qahramonlar shakli o'zgarib ketadi)
  const body =
    (i * 3 + Math.floor(i / REGULAR_BODY_COUNT)) % REGULAR_BODY_COUNT;
  // 2-qahramon: qalpoqcha o'rniga qora kepka
  const builtIn =
    i === 1
      ? { back: "", ornament: cap("#2b2b33", "#1c1c22", "#141418", "#2b2b33") }
      : { back: pick(EXTRAS, 5)(color, shade), ornament: "" };
  return {
    color,
    shade,
    body,
    ...builtIn,
    hair: "",
    eyes: pick(EYES, 7),
    mouth: pick(MOUTHS, 3),
    cheeks: roundCheeks,
  };
}

// ==================== Kiyimlar katalogi ====================
const lens = (x, inner) => `<g transform="translate(${x} 262)">${inner}</g>`;
const heartShape = (fill) =>
  `<path d="M0 30C-30 8-44-6-44-22a22 22 0 0 1 44-8 22 22 0 0 1 44 8C44-6 30 8 0 30z" fill="${fill}"/>`;
const starShape = (fill, stroke = "#e0a800", width = 5) =>
  `<path d="M0-44 13-14 46-12 20 9 29 42 0 23-29 42-20 9-46-12-13-14z" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`;

/** Bosh kiyimlar (yumaloq tana koordinatasida, tepasi y=132). */
const HEAD_ITEMS = {
  cap: {
    label: "Qora kepka",
    shadow: { y: 218, rx: 112 },
    svg: cap("#2b2b33", "#1c1c22", "#141418", "#2b2b33"),
  },
  "cap-red": {
    label: "Qizil kepka",
    shadow: { y: 218, rx: 112 },
    svg: cap("#ff5a5f", "#e0454b", "#c9363c", "#ff5a5f"),
  },
  beanie: {
    label: "Qishki shapka",
    shadow: { y: 214, rx: 122 },
    // Ko'zlarga tushmasligi uchun sal yuqoriroq kiyiladi
    svg: `<g transform="translate(0 -14)"><path d="M138 206C138 126 192 90 256 90S374 126 374 206Z" fill="#4f7cff"/>
      <path d="M170 120v80M206 100v104M242 92v112M278 92v112M314 100v104M350 124v78" stroke="#3d63d6" stroke-width="8" opacity=".55"/>
      <rect x="128" y="186" width="256" height="38" rx="19" fill="#ffffff"/>
      <path d="M150 196v18M176 196v18M202 196v18M228 196v18M254 196v18M280 196v18M306 196v18M332 196v18M358 196v18" stroke="#dbe3ff" stroke-width="7" stroke-linecap="round"/>
      <circle cx="256" cy="84" r="28" fill="#ffffff"/><circle cx="248" cy="76" r="9" fill="#dbe3ff"/></g>`,
  },
  tophat: {
    label: "Shlyapa",
    shadow: { y: 214, rx: 118 },
    svg: `<path d="M178 190V82a14 14 0 0 1 14-14h128a14 14 0 0 1 14 14v108z" fill="#2b2b33"/>
      <rect x="178" y="150" width="156" height="26" fill="#9d50dd"/>
      <rect x="178" y="150" width="156" height="7" fill="#c08cf0"/>
      <ellipse cx="256" cy="194" rx="132" ry="22" fill="#1c1c22"/>
      <path d="M196 84v58" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity=".18"/>`,
  },
  crown: {
    label: "Toj",
    shadow: { y: 208, rx: 86 },
    svg: `<path d="M172 196l-10-100 56 48 38-72 38 72 56-48-10 100z" fill="#ffcc00" stroke="#e0a800" stroke-width="8" stroke-linejoin="round"/>
      <rect x="168" y="182" width="176" height="22" rx="8" fill="#ffb000"/>
      <circle cx="256" cy="150" r="13" fill="#ff5a5f"/><circle cx="208" cy="164" r="9" fill="#3ac9ff"/><circle cx="304" cy="164" r="9" fill="#00c875"/>
      <circle cx="252" cy="146" r="4" fill="#fff" opacity=".8"/><path d="M186 176l6-46" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".45"/>`,
  },
  party: {
    label: "Bayram qalpog'i",
    shadow: { y: 200, rx: 66 },
    svg: `<path d="M256 34 190 196h132z" fill="#ff5ac4" stroke="#e03ea6" stroke-width="6" stroke-linejoin="round"/>
      <path d="M232 92l40 14M214 136l60 20M200 172l72 22" stroke="#ffd23f" stroke-width="12" stroke-linecap="round"/>
      <circle cx="256" cy="34" r="20" fill="#3ac9ff"/>`,
  },
  flowers: { label: "Gulchambar", svg: FLOWER_CROWN },
  bow: { label: "Bantik", svg: bow(338, 146, 16, "#ff3d8b", "#d81b6b", 0.95) },
  catears: {
    label: "Mushuk quloqlari",
    svg: `<path d="M132 212C132 140 188 104 256 104S380 140 380 212" stroke="#2b2b33" stroke-width="16" fill="none" stroke-linecap="round"/>
      <path d="M150 150l2-84 62 52z" fill="#2b2b33"/><path d="M164 132l2-42 30 26z" fill="#ff8ac8"/>
      <path d="M362 150l-2-84-62 52z" fill="#2b2b33"/><path d="M348 132l-2-42-30 26z" fill="#ff8ac8"/>`,
  },
  headphones: {
    label: "Quloqchin",
    svg: `<path d="M116 250C116 146 180 100 256 100S396 146 396 250" stroke="#2b2b33" stroke-width="22" fill="none" stroke-linecap="round"/>
      <rect x="86" y="214" width="52" height="92" rx="22" fill="#6161ff"/><rect x="100" y="230" width="20" height="60" rx="10" fill="#8a8aff"/>
      <rect x="374" y="214" width="52" height="92" rx="22" fill="#6161ff"/><rect x="392" y="230" width="20" height="60" rx="10" fill="#8a8aff"/>`,
  },
};

/**
 * Ko'zoynaklar (ko'zlar markazi y=262; chap 206, o'ng 306). Yon dastaksiz — faqat linza,
 * ko'prikcha, yumshoq soya va yaltiroq.
 * opaque: ko'zlarni to'liq yopadi — ostidagi ko'z (kiprik, maskot ko'zi) umuman chizilmaydi.
 */
const faceShadow = (inner) =>
  `<g transform="translate(0 8)" opacity=".16">${inner}</g>`;
const lensShine = (x, y) =>
  `<path d="M${x - 26} ${y - 8}q6-18 24-22" stroke="#ffffff" stroke-width="7" fill="none" stroke-linecap="round" opacity=".75"/>`;

const roundFrames = (stroke) =>
  `<g fill="none" stroke="${stroke}" stroke-width="10"><circle cx="204" cy="262" r="42"/><circle cx="308" cy="262" r="42"/></g>
   <path d="M246 258q10-12 20 0" stroke="${stroke}" stroke-width="10" fill="none" stroke-linecap="round"/>`;

const sunglassLens = (x0) =>
  `<path d="M${x0} 240h92v20c0 28-20 44-46 44s-46-16-46-44z"/>`;

const FACE_ITEMS = {
  glasses: {
    label: "Dumaloq ko'zoynak",
    svg: `
      ${faceShadow(roundFrames("#1d1d2b"))}
      <g fill="#cfeaff" fill-opacity=".28"><circle cx="204" cy="262" r="42"/><circle cx="308" cy="262" r="42"/></g>
      ${roundFrames("#1d1d2b")}
      ${lensShine(204, 262)}${lensShine(308, 262)}`,
  },
  sunglasses: {
    label: "Quyosh ko'zoynagi",
    opaque: true,
    svg: `<defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3d5c"/><stop offset="1" stop-color="#0d0e18"/></linearGradient></defs>
      
      ${faceShadow(`<g fill="#000">${sunglassLens(158)}${sunglassLens(262)}</g>`)}
      <g fill="url(#sg)" stroke="#1d1d2b" stroke-width="6" stroke-linejoin="round">${sunglassLens(158)}${sunglassLens(262)}</g>
      <path d="M150 240h212" stroke="#1d1d2b" stroke-width="12" stroke-linecap="round"/>
      <path d="M176 258l26-12M280 258l26-12" stroke="#ffffff" stroke-width="7" stroke-linecap="round" opacity=".55"/>
      <path d="M186 276l10-5M290 276l10-5" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity=".35"/>`,
  },
  hearts: {
    label: "Yurakcha ko'zoynak",
    opaque: true,
    svg: `
      ${faceShadow(`${lens(206, heartShape("#000"))}${lens(306, heartShape("#000"))}`)}
      <g stroke="#c2185b" stroke-width="7" stroke-linejoin="round">${lens(206, heartShape("#ff4f9a"))}${lens(306, heartShape("#ff4f9a"))}</g>
      <path d="M248 250q8-8 16 0" stroke="#c2185b" stroke-width="8" fill="none" stroke-linecap="round"/>
      <path d="M180 248l12-9M280 248l12-9" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".7"/>`,
  },
  stars: {
    label: "Yulduz ko'zoynak",
    opaque: true,
    svg: `
      ${faceShadow(`${lens(206, starShape("#000"))}${lens(306, starShape("#000"))}`)}
      ${lens(206, starShape("#ffd23f", "#8a5a00", 7))}${lens(306, starShape("#ffd23f", "#8a5a00", 7))}
      <path d="M248 256q8-8 16 0" stroke="#8a5a00" stroke-width="8" fill="none" stroke-linecap="round"/>
      <path d="M194 238l6-10M294 238l6-10" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".8"/>`,
  },
};

/** Bo'yin bezaklari (og'iz ostida, y≈392). Har biri ostida tanaga tushgan yumshoq soya bor. */
const neckShadow = (rx, y = 400) =>
  `<ellipse cx="256" cy="${y}" rx="${rx}" ry="12" fill="#1d1d2b" opacity=".14"/>`;

const NECK_ITEMS = {
  bowtie: {
    label: "Kapalak bo'yinbog'",
    svg: `${neckShadow(70, 412)}
      <g transform="translate(256 396)">
        <path d="M-12 0-66-32Q-80 0-66 32Z" fill="#ff5a5f" stroke="#c9363c" stroke-width="5" stroke-linejoin="round"/>
        <path d="M12 0 66-32Q80 0 66 32Z" fill="#ff5a5f" stroke="#c9363c" stroke-width="5" stroke-linejoin="round"/>
        <path d="M-24-6-54-18M-24 6-54 18M24-6 54-18M24 6 54 18" stroke="#c9363c" stroke-width="5" stroke-linecap="round" opacity=".7"/>
        <path d="M-58-18q4-8 12-8" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".55" fill="none"/>
        <rect x="-16" y="-17" width="32" height="34" rx="9" fill="#e0454b" stroke="#c9363c" stroke-width="5"/>
      </g>`,
  },
  scarf: {
    label: "Sharf",
    svg: `${neckShadow(124, 392)}
      <path d="M134 372Q256 420 378 372L384 408Q256 458 128 408Z" fill="#ff5a5f"/>
      <path d="M131 394Q256 442 381 394L384 408Q256 458 128 408Z" fill="#e0454b"/>
      <path d="M170 390l8 24M214 402l6 24M258 406v24M302 402l-6 24M346 390l-8 24" stroke="#ffd23f" stroke-width="7" stroke-linecap="round"/>
      <path d="M296 412l24 64h-38l-12-58z" fill="#ff5a5f"/>
      <path d="M296 412l24 64h-14l-16-58z" fill="#e0454b"/>
      <path d="M284 478v12M296 478v14M308 478v12M318 476v10" stroke="#ffd23f" stroke-width="6" stroke-linecap="round"/>
      <path d="M150 380Q200 398 236 402" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".3" fill="none"/>`,
  },
  necklace: {
    label: "Marjon",
    svg: (() => {
      const beads = Array.from({ length: 9 }, (_, k) => {
        const t = (k - 4) / 4;
        const x = 256 + t * 96;
        const y = 388 + (1 - t * t) * 20;
        if (k === 4) return "";
        const fill = ["#ff5ac4", "#ffffff", "#3ac9ff"][k % 3];
        return `<circle cx="${x}" cy="${y}" r="10" fill="${fill}" stroke="#1d1d2b" stroke-opacity=".35" stroke-width="3"/><circle cx="${x - 3}" cy="${y - 3}" r="3" fill="#fff" opacity=".8"/>`;
      }).join("");
      return `${neckShadow(100, 404)}
        <path d="M160 388Q256 432 352 388" stroke="#e0a800" stroke-width="5" fill="none"/>
        ${beads}
        <g transform="translate(256 424)">
          <path d="M0 22C-20 6-28-4-28-14a14 14 0 0 1 28-6 14 14 0 0 1 28 6C28-4 20 6 0 22z" fill="#ff4f9a" stroke="#c2185b" stroke-width="4"/>
          <circle cx="-10" cy="-12" r="4" fill="#fff" opacity=".8"/>
          <circle cy="-22" r="6" fill="#ffd23f" stroke="#e0a800" stroke-width="3"/>
        </g>`;
    })(),
  },
};

export const ACCESSORY_SLOTS = [
  { key: "head", title: "Bosh kiyim", items: HEAD_ITEMS },
  { key: "face", title: "Ko'zoynak", items: FACE_ITEMS },
  { key: "neck", title: "Bo'yinga", items: NECK_ITEMS },
];

// ==================== Retsept (descriptor) ====================
const isValid = (items, key) =>
  Boolean(key && key !== NONE && Object.hasOwn(items, key));

/** "/hatify-avatar/2/cap.glasses.-" -> { hero: 2, head: "cap", face: "glasses", neck: null }; boshqa matn -> null. */
export function parseAvatar(src) {
  if (typeof src !== "string") return null;
  // Avvalgi versiyadagi statik fayl (/assets/hatify-avatar-03-xxxx.svg) — o'sha qahramon
  const legacy = /\/hatify-avatar-(\d{2})[^/]*\.svg$/.exec(src);
  if (legacy) {
    const hero = Number(legacy[1]);
    return hero >= 1 && hero <= HERO_COUNT
      ? { hero, head: null, face: null, neck: null }
      : null;
  }
  if (!src.startsWith(AVATAR_PREFIX)) return null;
  const [heroPart, outfit = ""] = src.slice(AVATAR_PREFIX.length).split("/");
  const hero = Number(heroPart);
  if (!Number.isInteger(hero) || hero < 1 || hero > HERO_COUNT) return null;
  const [head, face, neck] = outfit.split(".");
  return {
    hero,
    head: isValid(HEAD_ITEMS, head) ? head : null,
    face: isValid(FACE_ITEMS, face) ? face : null,
    neck: isValid(NECK_ITEMS, neck) ? neck : null,
  };
}

export function buildAvatarId({ hero, head = null, face = null, neck = null }) {
  const base = `${AVATAR_PREFIX}${hero}`;
  if (!head && !face && !neck) return base;
  return `${base}/${head || NONE}.${face || NONE}.${neck || NONE}`;
}

export const DEFAULT_AVATAR = buildAvatarId({ hero: 1 });

/** Tasodifiy qahramon (aksessuarlarsiz) — yangi o'yinchilar hammasi bir xil ko'rinmasligi uchun. */
export function randomHeroAvatar() {
  return buildAvatarId({ hero: 1 + Math.floor(Math.random() * HERO_COUNT) });
}

// ==================== Chizish ====================
const EASE =
  'calcMode="spline" keyTimes="0;0.5;1" keySplines="0.45 0 0.55 1;0.45 0 0.55 1"';

function anim(type, values, dur, begin, extra = "") {
  return `<animateTransform attributeName="transform" type="${type}" values="${values}" dur="${dur}s" begin="${begin}s" repeatCount="indefinite" ${extra}/>`;
}

function renderAvatarSvg({ hero, head, face, neck }) {
  const i = hero - 1;
  const parts = heroParts(i);
  const fit = HEAD_FIT[parts.body];
  // Ko'z yumish markazi — ko'zlar qayerda bo'lsa o'sha yerda (maskotda pastroqda)
  const eyeY = parts.eyeY || 262;
  // Bosh kiyim ostidagi yumshoq soya — kiyim boshga "o'tirgandek" ko'rinadi
  const fitHead = (item) => {
    const shadow = item.shadow
      ? `<ellipse cx="256" cy="${item.shadow.y}" rx="${item.shadow.rx}" ry="11" fill="#1d1d2b" opacity=".18"/>`
      : "";
    return `<g transform="translate(256 ${fit.top}) scale(${fit.scale}) translate(-256 -132)">${shadow}${item.svg}</g>`;
  };

  // Kiyim tanlansa: o'z aksessuari (shox, quloq, bantik...) yechiladi, soch qoladi
  const back = head ? "" : parts.back;
  const ornament = head ? "" : parts.ornament;
  const faceItem = face ? FACE_ITEMS[face] : null;
  // To'q ko'zoynak ko'zni to'liq yopadi: ostidagi ko'z (kiprik, maskotning katta ko'zi)
  // chetidan chiqib turmasligi uchun umuman chizilmaydi.
  // Shaffof ko'zoynak: bitta ko'zli / tayyor ko'zoynakli qahramonga oddiy ko'z, maskotga esa
  // linzaga sig'adigan kichik ko'zlar (yuz koordinatasida) chiziladi.
  let eyes = parts.eyes;
  let eyesShift = "";
  if (faceItem?.opaque) {
    eyes = () => "";
  } else if (faceItem && parts.lensEyes) {
    eyes = parts.lensEyes;
    eyesShift = parts.faceShift || "";
  } else if (faceItem && (parts.eyes === cyclopsEye || parts.eyes === sunglassEyes)) {
    eyes = normalEyes;
  }
  const blinks = !faceItem?.opaque && eyes !== sunglassEyes;

  const bob = (1.6 + (i % 5) * 0.15).toFixed(2);
  const begin = (-((i * 0.37) % 2)).toFixed(2);
  const blinkDur = (3.2 + (i % 4) * 0.6).toFixed(1);
  const sway = anim(
    "rotate",
    "-4 256 170;4 256 170;-4 256 170",
    (bob * 2).toFixed(2),
    begin,
    EASE,
  );
  const blink = blinks
    ? anim(
        "scale",
        "1 1;1 1;1 0.08;1 1;1 1",
        blinkDur,
        begin,
        'keyTimes="0;0.9;0.94;0.98;1"',
      )
    : "";
  const top = [ornament, head ? fitHead(HEAD_ITEMS[head]) : ""].join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <g transform="translate(256 492)"><g>${anim("scale", "1;0.82;1", bob, begin, EASE)}<ellipse cx="0" cy="0" rx="150" ry="16" fill="#1d1d2b" opacity=".26"/></g></g>
  <g>${anim("translate", "0 0;0 -18;0 0", bob, begin, EASE)}
    <g transform="translate(256 470)"><g>${anim("scale", "1.04 0.96;0.98 1.02;1.04 0.96", bob, begin, EASE)}
      <g transform="translate(-256 -470)"><g transform="translate(256 300) scale(1.15) translate(-256 -272)">
        <g>${sway}${back}</g>
        ${BODIES[parts.body](parts.color, parts.shade)}
        <ellipse cx="256" cy="402" rx="120" ry="28" fill="${parts.shade}" opacity=".35"/>
        <ellipse cx="196" cy="190" rx="44" ry="24" fill="#fff" opacity=".24" transform="rotate(-24 196 190)"/>
        ${parts.cheeks}
        <g transform="translate(256 ${eyeY})"><g>${blink}<g transform="translate(-256 -${eyeY})"><g transform="${eyesShift}">${eyes()}</g></g></g></g>
        ${parts.mouth()}
        ${parts.hair}
        ${faceItem ? `<g transform="${parts.faceShift || ""}">${faceItem.svg}</g>` : ""}
        ${neck ? NECK_ITEMS[neck].svg : ""}
        ${top ? `<g>${sway}${top}</g>` : ""}
      </g></g>
    </g></g>
  </g>
</svg>`;
}

const srcCache = new Map();

/**
 * <img src> uchun manzil: Hatify retsepti bo'lsa — tayyor SVG (data URL, keshlanadi),
 * aks holda (eski rasm, profil surati) — o'zgarishsiz.
 */
export function avatarImageSrc(src) {
  const parsed = parseAvatar(src);
  if (!parsed) return src;
  const key = buildAvatarId(parsed);
  if (!srcCache.has(key)) {
    srcCache.set(
      key,
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderAvatarSvg(parsed))}`,
    );
  }
  return srcCache.get(key);
}
