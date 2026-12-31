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

/**
 * Bosh o'lchamlari, tana shakli bo'yicha: rimY — kiyim cheti turadigan balandlik, half — shu yerdagi
 * yarim kenglik (hoshiya bilan), top — tepada turadigan kiyim joyi, qolganlari — quloq, bantik, quloqchin.
 */
const HEAD_FIT = [
  { cx: 256, rimY: 194, half: 127, top: { x: 256, y: 156, half: 78 }, ears: { x: 88, y: 162, turn: 30, size: 0.95 }, bow: [338, 158, 24, 0.9], cups: { x: 158, y: 258, size: 0.95 } },
  { cx: 256, rimY: 190, half: 140, top: { x: 256, y: 138, half: 78 }, ears: { x: 90, y: 146, turn: 28, size: 1 }, bow: [342, 144, 24, 0.95], cups: { x: 166, y: 260, size: 1 } },
  { cx: 256, rimY: 192, half: 151, top: { x: 256, y: 142, half: 82 }, ears: { x: 100, y: 144, turn: 18, size: 1 }, bow: [356, 154, 24, 0.95], cups: { x: 160, y: 256, size: 1 } },
  { cx: 256, rimY: 190, half: 109, top: { x: 256, y: 146, half: 70 }, ears: { x: 72, y: 150, turn: 28, size: 0.85 }, bow: [322, 146, 24, 0.8], cups: { x: 124, y: 220, size: 0.72 } },
  { cx: 259, rimY: 192, half: 150, spiky: true, top: { x: 233, y: 166, half: 66 }, ears: { x: 98, y: 186, turn: 12, size: 1.05 }, bow: [334, 158, 16, 0.85], cups: { x: 166, y: 206, size: 0.85 } },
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
  // Toj va shapka — haqiqiy bosh kiyim sifatida kiydiriladi (heroLook: ownHat)
  () => "",
  () => "",
  (c, d) =>
    `<path d="M220 142c-6-40 18-66 44-62-14 14-12 30 2 40 6-30 34-42 56-30-22 8-24 30-14 52z" fill="${d}"/>`,
  () => "",
];

const normalEyes = () =>
  `<circle cx="206" cy="262" r="34" fill="#fff"/><circle cx="306" cy="262" r="34" fill="#fff"/><circle cx="214" cy="268" r="17" fill="#1d1d2b"/><circle cx="298" cy="268" r="17" fill="#1d1d2b"/><circle cx="220" cy="261" r="6" fill="#fff"/><circle cx="304" cy="261" r="6" fill="#fff"/>`;
const sunglassEyes = () =>
  `<path d="M158 238h196v18c0 30-22 44-50 44-26 0-40-16-48-30-8 14-22 30-48 30-28 0-50-14-50-44z" fill="#1d1d2b"/><path d="M176 250l26-8" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".6"/>`;
const cyclopsEye = () =>
  `<circle cx="256" cy="250" r="56" fill="#fff"/><circle cx="256" cy="254" r="28" fill="#1d1d2b"/><circle cx="266" cy="243" r="10" fill="#fff"/>`;

// Hammasi ochiq va to'g'riga qaraydi: ko'z yumish va atrofga qarash — faqat animatsiyada
const EYES = [
  normalEyes,
  normalEyes,
  normalEyes,
  () =>
    `<circle cx="204" cy="262" r="38" fill="#fff" stroke="#1d1d2b" stroke-width="10"/><circle cx="308" cy="262" r="38" fill="#fff" stroke="#1d1d2b" stroke-width="10"/><path d="M242 262h28" stroke="#1d1d2b" stroke-width="10"/><circle cx="210" cy="266" r="14" fill="#1d1d2b"/><circle cx="302" cy="266" r="14" fill="#1d1d2b"/>`,
  cyclopsEye,
  sunglassEyes,
];

// Hammasi yopiq tabassum: doim ochiq turgan og'iz va chiqqan til kichik o'lchamda g'alati ko'rinadi
const MOUTHS = [
  () =>
    `<path d="M206 330q50 46 100 0" stroke="#1d1d2b" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  () =>
    `<path d="M200 326q56 52 112 0" stroke="#1d1d2b" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M190 330q8-10 20-8M322 330q-8-10-20-8" stroke="#1d1d2b" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  () =>
    `<path d="M212 338q52 24 90-14" stroke="#1d1d2b" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M294 318q12 0 16 12" stroke="#1d1d2b" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  () =>
    `<path d="M222 334q34 26 68 0" stroke="#1d1d2b" stroke-width="12" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  () =>
    `<path d="M202 326q54 60 108 0" stroke="#1d1d2b" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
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
    hairSize: { half: 14, grow: 1.1 },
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
    hairSize: { half: 23, grow: 1.13, drop: true },
    ornament: bow(352, 158, 20, "#ffd23f", "#f0a500", 0.6),
    mouth: MOUTH_LIPS,
    cheeks: heartCheeks("#ff6f91"),
  },
};

/**
 * Har bir qahramonning krossovkasi — tana rangiga zid, o'ziga xos rang (indeks: qahramon - 1).
 * Oq krossovkaga tana rangidagi chiziq tushadi.
 */
const HERO_SHOES = [
  "#ffd23f", "#2b2b33", "#3d6bff", "#ffffff", "#ff5a5f", "#ffffff",
  "#6161ff", "#ff6fae", "#ff8a3d", "#ffd23f", "#2b2b33", "#b98cff",
  "#ffffff", "#ffd23f", "#3d6bff", "#ffd23f", "#6161ff",
];

/** "#rrggbb" ranglarini aralashtirish: t=0 — a, t=1 — b. */
function mix(a, b, t) {
  const pa = [1, 3, 5].map((k) => parseInt(a.slice(k, k + 2), 16));
  const pb = [1, 3, 5].map((k) => parseInt(b.slice(k, k + 2), 16));
  return `#${pa
    .map((v, k) => Math.round(v + (pb[k] - v) * t).toString(16).padStart(2, "0"))
    .join("")}`;
}

const INK = "#1d1d2b";

/** 0..15 indeksdagi qahramonning asosiy ko'rinishi. */
function heroParts(i) {
  const look = heroLook(i);
  return {
    shoe: HERO_SHOES[i],
    // Hoshiya: tananing to'q tusi — kichik o'lchamda ham siluet aniq o'qiladi
    outline: look.limbOutline ? look.shade : mix(look.shade, INK, 0.45),
    ...look,
  };
}

function heroLook(i) {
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
      // Oq tana kabi qo'l-oyoqlar ham binafsha hoshiyali
      limbOutline: true,
      // Maskot ko'zlari tananing pastida — kiyim kiyganda yuz (ko'z va ko'zoynak) biroz
      // ko'tariladi, aks holda kiyimga joy qolmaydi
      outfitFaceLift: -22,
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
      hairSize: girl.hairSize,
      cheeks: girl.cheeks,
    };
  }
  const [color, shade] = PALETTES[i % PALETTES.length];
  // Faqat 4 ta oddiy shakl orasidan (5-shakl — maskotniki; aks holda qahramonlar shakli o'zgarib ketadi)
  const body =
    (i * 3 + Math.floor(i / REGULAR_BODY_COUNT)) % REGULAR_BODY_COUNT;
  return {
    color,
    shade,
    body,
    back: pick(EXTRAS, 5)(color, shade),
    ornament: "",
    ownHat: { 1: "cap", 4: "crown", 12: "beanie" }[i],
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

/*
 * Bosh kiyimlar har tana shakliga o'lchab kiydiriladi (HEAD_FIT). Uch xil o'rnashish:
 *   rim  — boshni o'raydi (kepka, shapka, shlyapa). Chizmada x: ±120 — boshning ikki cheti, y: 0 — cheti;
 *          pastki qirrasi peshonada RIM_DIP ga egiladi. Undan yuqoridagi tana chizilmaydi (hatClip).
 *   top  — tepada turadi (toj, bayram qalpog'i): x: ±70.
 *   wrap — tana chizig'i bo'ylab o'raladi (quloqchin, mushuk quloqlari): har tanaga o'zi chiziladi.
 */
const RIM_DIP = 14;
/** Pastki qirra: chetlari yuqorida, o'rtasi pastroq — bosh yumaloqligi seziladi. */
const rimBand = (half, height, fill) =>
  `<path d="M${-half} ${-height}Q0 ${RIM_DIP * 2 - height} ${half} ${-height}L${half} -2Q${half} 2 ${half - 5} 2Q0 ${RIM_DIP * 2 + 2} ${5 - half} 2Q${-half} 2 ${-half} -2Z" fill="${fill}"/>`;

function capSvg(main, dark, visor, letter) {
  return `<path d="M-122 2C-126-66-76-104 0-104S126-66 122 2Q0 30-122 2Z" fill="${main}" stroke="${visor}" stroke-width="5" stroke-linejoin="round"/>
    <path d="M-46-96C-74-66-84-34-84 10M46-96C74-66 84-34 84 10" stroke="${dark}" stroke-width="5" fill="none"/>
    <path d="M-92-48C-82-70-64-84-42-90" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity=".3" fill="none"/>
    <ellipse cx="0" cy="-105" rx="13" ry="7" fill="${visor}"/>
    <circle cx="0" cy="-46" r="25" fill="#fff"/>
    <text x="0" y="-35" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="31" fill="${letter}">H</text>
    <path d="M-104 4C-70-14 70-14 104 4 100 24 58 35 0 35S-100 24-104 4Z" fill="${visor}"/>
    <path d="M-78 5C-44-5 44-5 78 5" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".22" fill="none"/>`;
}

function beanieSvg(main, rib, cuff, cuffRib) {
  const ribs = [-84, -44, 0, 44, 84]
    .map((x) => `M${x} ${-20 + Math.round(12 * (1 - (x / 120) ** 2))}Q${Math.round(x * 0.95)}-72 ${Math.round(x * 0.42)}-104`)
    .join("");
  const cuffLines = [-104, -78, -52, -26, 0, 26, 52, 78, 104]
    .map((x) => {
      const y = Math.round(RIM_DIP * (1 - (x / 124) ** 2));
      return `M${x} ${y - 29}V${y - 9}`;
    })
    .join("");
  return `<circle cx="0" cy="-116" r="25" fill="${cuff}"/><circle cx="-8" cy="-123" r="8" fill="${cuffRib}"/>
    <path d="M-119-16C-122-76-74-108 0-108S122-76 119-16Q0 14-119-16Z" fill="${main}"/>
    <path d="${ribs}" stroke="${rib}" stroke-width="7" stroke-linecap="round" fill="none" opacity=".6"/>
    ${rimBand(125, 38, cuff)}
    <path d="${cuffLines}" stroke="${cuffRib}" stroke-width="7" stroke-linecap="round"/>`;
}

const TOPHAT_SVG = `<path d="M-82 0-90-112Q0-96 90-112L82 0Q0 24-82 0Z" fill="#2b2b33"/>
    <ellipse cx="0" cy="-112" rx="90" ry="13" fill="#44444f"/>
    <path d="M-84-36Q0-14 84-36L82-4Q0 18-82-4Z" fill="#9d50dd"/>
    <path d="M-84-36Q0-14 84-36L84-29Q0-7-84-29Z" fill="#c08cf0"/>
    <path d="M-70-88-65-46" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".2"/>
    <path d="M-146-12C-150-24-128-22-84-8Q0 14 84-8C128-22 150-24 146-12 136 14 70 28 0 28S-136 14-146-12Z" fill="#1c1c22"/>
    <path d="M-112 0Q0 30 112 0" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".14" fill="none"/>`;

const CROWN_SVG = `<path d="M-68-8Q0-26 68-8L64-40H-64Z" fill="#c98a00"/>
    <path d="M-72 0-86-74-42-42 0-98 42-42 86-74 72 0Q0 22-72 0Z" fill="#ffcc00" stroke="#d99a00" stroke-width="6" stroke-linejoin="round"/>
    <path d="M-76-20Q0 2 76-20L72 2Q0 24-72 2Z" fill="#ffb000"/>
    <circle cx="-86" cy="-76" r="9" fill="#ffe27a"/><circle cx="0" cy="-100" r="10" fill="#ffe27a"/><circle cx="86" cy="-76" r="9" fill="#ffe27a"/>
    <circle cx="0" cy="-34" r="13" fill="#ff5a5f"/><circle cx="-4" cy="-38" r="4" fill="#fff" opacity=".8"/>
    <circle cx="-45" cy="-1" r="7" fill="#3ac9ff"/><circle cx="0" cy="5" r="7" fill="#ffffff"/><circle cx="45" cy="-1" r="7" fill="#00c875"/>`;

const PARTY_SVG = `<g transform="rotate(5) scale(.92 .78)"><path d="M0-128-62 0Q0 24 62 0Z" fill="#ff5ac4" stroke="#e03ea6" stroke-width="5" stroke-linejoin="round"/>
    <path d="M-17-86Q2-78 22-82M-35-52Q4-36 38-48M-52-18Q4 6 54-14" stroke="#ffd23f" stroke-width="11" stroke-linecap="round" fill="none"/>
    <circle cx="0" cy="-130" r="17" fill="#3ac9ff"/><circle cx="-5" cy="-135" r="5" fill="#fff" opacity=".7"/></g>`;

/** Gulchambar peshonani aylanib o'tadi: gullar egri chiziq ustida, o'rtadagisi kattaroq. */
const WREATH_SVG = (() => {
  const at = (x) => RIM_DIP * (1 - (x / 120) ** 2) - 8;
  const leaf = (x, turn) =>
    `<ellipse cx="${x}" cy="${at(x).toFixed(1)}" rx="15" ry="7" fill="#5fbf6a" transform="rotate(${turn} ${x} ${at(x).toFixed(1)})"/>`;
  const petals = [[-112, "#b98cff", 9], [-60, "#ffffff", 11], [0, "#ff6fae", 13], [60, "#ffffff", 11], [112, "#b98cff", 9]];
  return `<path d="M-120-8Q0 ${RIM_DIP * 2 - 8} 120-8" stroke="#4aa857" stroke-width="9" fill="none" stroke-linecap="round"/>
    ${[-88, -32, 32, 88].map((x) => leaf(x, x < 0 ? -28 : 28)).join("")}
    ${petals.map(([x, color, r]) => flower(x, at(x), color, r)).join("")}`;
})();

/** Tana (yoki soch) chizig'ining yuqori qismi bo'ylab lenta: hech qayerda havoda qolmaydi. */
const hugBand = ({ body, grow }, width, color, untilY, lift = 0) =>
  `<clipPath id="hb"><rect x="-60" y="-60" width="640" height="${untilY + 60}"/></clipPath>
    <g clip-path="url(#hb)"><g transform="translate(256 282) scale(${(grow + lift).toFixed(3)}) translate(-256 -282)" fill="none" stroke="${color}" stroke-width="${width}">${BODIES[body]("none", color).replace(/ stroke="[^"]*" stroke-width="[^"]*"/, "")}</g></g>`;

const catEar = (x, y, turn, size) =>
  `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${size})"><path d="M-36 8Q-30-46-4-76Q0-80 4-76Q30-46 36 8Q0-4-36 8Z" fill="#2b2b33"/><path d="M-18-6Q-14-34 0-52Q14-34 18-6Q0-12-18-6Z" fill="#ff8ac8"/></g>`;

function catEarsSvg(fit) {
  const { turn, size } = fit.ears;
  // Soch boshni kattalashtiradi — quloqlar soch ustiga chiqadi
  const x = fit.ears.x * fit.grow;
  const y = 282 - (282 - fit.ears.y) * fit.grow;
  const ears = catEar(fit.cx - x, y, -turn, size) + catEar(fit.cx + x, y, turn, size);
  // Maskotning tepasi tishli — lenta tishlar ostidan, peshonadan o'tadi
  const band = fit.spiky
    ? `<path d="M${fit.cx - fit.half} ${fit.rimY - 4}Q${fit.cx} ${fit.rimY + 2 * RIM_DIP + 6} ${fit.cx + fit.half} ${fit.rimY - 4}" stroke="#2b2b33" stroke-width="15" fill="none" stroke-linecap="round"/>`
    : hugBand(fit, 15, "#2b2b33", 196);
  return ears + band;
}

function headphonesSvg(fit) {
  const { x, y, size } = fit.cups;
  const cup = (cx, flip) =>
    `<g transform="translate(${cx} ${y}) scale(${flip * size} ${size})"><rect x="-10" y="-34" width="26" height="68" rx="13" fill="#2b2b33"/><rect x="-32" y="-46" width="34" height="92" rx="17" fill="#6161ff" stroke="#3d3dad" stroke-width="6"/><rect x="-24" y="-28" width="9" height="42" rx="4.5" fill="#a5a5ff"/></g>`;
  const band = fit.spiky
    ? `<path d="M${fit.cx - x} ${y - 20}C${fit.cx - x} 62 ${fit.cx + x} 62 ${fit.cx + x} ${y - 20}" stroke="#2b2b33" stroke-width="20" fill="none" stroke-linecap="round"/>`
    : hugBand(fit, 20, "#2b2b33", y - 16, 0.05);
  return band + cup(fit.cx - x, 1) + cup(fit.cx + x, -1);
}

const HEAD_ITEMS = {
  cap: { label: "Qora kepka", seat: "rim", svg: capSvg("#2b2b33", "#1c1c22", "#141418", "#2b2b33") },
  "cap-red": { label: "Qizil kepka", seat: "rim", svg: capSvg("#ff5a5f", "#e0454b", "#c9363c", "#ff5a5f") },
  beanie: { label: "Qishki shapka", seat: "rim", svg: beanieSvg("#4f7cff", "#3d63d6", "#ffffff", "#dbe3ff") },
  tophat: { label: "Shlyapa", seat: "rim", svg: TOPHAT_SVG },
  crown: { label: "Toj", seat: "top", svg: CROWN_SVG },
  party: { label: "Bayram qalpog'i", seat: "top", svg: PARTY_SVG },
  flowers: { label: "Gulchambar", seat: "rim", open: true, svg: WREATH_SVG },
  bow: { label: "Bantik", seat: "wrap", draw: ({ bow: [x, y, turn, size] }) => bow(x, y, turn, "#ff3d8b", "#d81b6b", size) },
  catears: { label: "Mushuk quloqlari", seat: "wrap", draw: catEarsSvg },
  headphones: { label: "Quloqchin", seat: "wrap", draw: headphonesSvg },
};

/** Qahramonning o'z bosh kiyimi (studiyada tanlanmaydi, boshqasi kiyilsa almashadi). */
const OWN_HATS = {
  cap: HEAD_ITEMS.cap,
  crown: HEAD_ITEMS.crown,
  beanie: { seat: "rim", svg: beanieSvg("#3b3d4a", "#23242d", "#6a6e80", "#535768") },
};

/** Bosh kiyim chizmasi va (boshni o'rab turadigan bo'lsa) tananing ko'rinadigan qismi. */
function wearHat(item, fit) {
  const { cx, rimY, half, top } = fit;
  if (item.seat === "wrap") return { svg: item.draw(fit), clip: "" };
  if (item.seat === "top") {
    const scale = top.half / 70;
    return {
      svg: `<ellipse cx="${top.x}" cy="${top.y + 8 * scale}" rx="${top.half * 0.98}" ry="${11 * scale}" fill="${INK}" opacity=".2" clip-path="url(#bc)"/>
        <g transform="translate(${top.x} ${top.y}) scale(${scale.toFixed(3)})">${item.svg}</g>`,
      clip: "",
    };
  }
  const scale = half / 120;
  const curve = (y) => `${cx - half} ${y}Q${cx} ${y + 2 * RIM_DIP} ${cx + half} ${y}`;
  return {
    svg: `<path d="M${curve(rimY + 7)}" stroke="${INK}" stroke-width="12" fill="none" opacity=".2" clip-path="url(#bc)"/>
      <g transform="translate(${cx} ${rimY}) scale(${scale.toFixed(3)} ${((1 + scale) / 2).toFixed(3)})">${item.svg}</g>`,
    clip: item.open ? "" : `<clipPath id="hc"><path d="M-60 ${rimY - 10}H${curve(rimY - 10)}H580V580H-60Z"/></clipPath>`,
  };
}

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

/**
 * Kiyimlar: tananing pastki qismiga (og'iz ostidan) kiyiladi va tana shakli bo'yicha
 * qirqiladi (clipPath) — har qanday qahramon shaklida chetdan chiqmaydi.
 * Yoqa chizig'i: yonlarda `top`, o'rtada (og'iz ostida) `dip` balandlikda.
 */
const collarCurve = (top, dip) =>
  `M-10 ${top}C150 ${top + 10} 180 ${dip} 256 ${dip}C332 ${dip} 362 ${top + 10} 522 ${top}`;
const collarArea = (top, dip, fill) =>
  `<path d="${collarCurve(top, dip)}V540H-10Z" fill="${fill}"/>`;
/** Yoqa ostidagi yumshoq soya — kiyim tanaga "kiyilgan" ko'rinadi. */
const collarShade = (top, dip) =>
  `<path d="${collarCurve(top + 6, dip + 6)}" stroke="#1d1d2b" stroke-width="10" fill="none" opacity=".12"/>`;
const collarTrim = (top, dip, color, width = 9) =>
  `<path d="${collarCurve(top, dip)}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linecap="round"/>`;
/** Kiyim pastidagi tus (tana pastidagi soya o'rnini bosadi). */
const hemShade = `<rect x="-10" y="414" width="532" height="120" fill="#1d1d2b" opacity=".12"/>`;

/** Ikat (atlas/adras) naqshi: zigzag chetli vertikal bo'laklar. */
function ikatBands(colors, width = 40) {
  let out = "";
  for (let i = 0, x = -20; x < 532; i += 1, x += width) {
    let d = `M${x} 330`;
    for (let y = 330; y <= 520; y += 16) d += `L${x + (((y - 330) / 16) % 2 ? 9 : 0)} ${y}`;
    for (let y = 520; y >= 330; y -= 16) {
      d += `L${x + width * 0.55 + (((y - 330) / 16) % 2 ? 9 : 0)} ${y}`;
    }
    out += `<path d="${d}Z" fill="${colors[i % colors.length]}"/>`;
  }
  return out;
}

const OUTFIT_ITEMS = {
  tshirt: {
    label: "Futbolka",
    svg: `${collarArea(330, 392, "#ff5a5f")}${hemShade}${collarShade(330, 392)}
      ${collarTrim(330, 392, "#ffffff", 10)}
      <path d="M334 392l7 14 15 2-11 10 3 15-14-7-14 7 3-15-11-10 15-2z" fill="#ffffff"/>`,
  },
  sport: {
    label: "Sport kostyum",
    svg: `${collarArea(330, 388, "#3d6bff")}${hemShade}${collarShade(330, 388)}
      ${collarTrim(330, 388, "#ffffff", 8)}
      <path d="M256 392V540" stroke="#ffffff" stroke-width="5"/>
      <rect x="249" y="394" width="14" height="20" rx="4" fill="#ffd23f"/>
      <path d="M150 348V540M166 350V540M346 350V540M362 348V540" stroke="#ffffff" stroke-width="7"/>`,
  },
  suit: {
    label: "Kostyum",
    svg: `${collarArea(330, 380, "#2b2f4a")}${hemShade}
      <path d="M214 376 256 452 298 376Z" fill="#ffffff"/>
      <path d="M214 376 238 420 222 430 196 384ZM298 376 274 420 290 430 316 384Z" fill="#1d2036"/>
      <path d="M248 386h16l6 42-14 12-14-12z" fill="#e0454b"/>
      <rect x="248" y="380" width="16" height="10" rx="3" fill="#c9363c"/>
      <rect x="318" y="404" width="34" height="8" rx="3" fill="#ffffff" opacity=".85"/>`,
  },
  football: {
    label: "Futbol formasi",
    svg: `${collarArea(334, 384, "#ffffff")}
      <path d="M118 330V540M394 330V540" stroke="#1e7bff" stroke-width="22"/>
      ${hemShade}${collarShade(334, 384)}${collarTrim(334, 384, "#1e7bff", 9)}
      <text x="256" y="414" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="28" fill="#1e7bff">10</text>`,
  },
  chopon: {
    label: "Chopon",
    svg: `<g>${ikatBands(["#1f6f8b", "#2e9e6a", "#c93b3b", "#f2b632"], 26)}</g>
      ${hemShade}${collarShade(330, 392)}
      ${collarTrim(330, 392, "#f2b632", 12)}
      <path d="M256 392V540" stroke="#f2b632" stroke-width="10"/>
      <path d="M256 392V540" stroke="#8a2a2a" stroke-width="3"/>`,
    // Naqsh to'rtburchak bo'lib chiziladi — yoqadan yuqorisi alohida qirqiladi
    collarClip: [330, 392],
  },
  spider: {
    label: "O'rgimchak libosi",
    // To'liq kiyiladi: butun tana (boshi bilan) libos ostida, ko'z va og'iz niqob ustida
    full: true,
    svg: (() => {
      const cx = 256;
      const cy = 262;
      const n = 14;
      const pts = (rad) =>
        Array.from({ length: n }, (_, k) => {
          const a = (k / n) * Math.PI * 2;
          return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad];
        });
      const rays = pts(330)
        .map(([x, y]) => `M${cx} ${cy}L${x.toFixed(0)} ${y.toFixed(0)}`)
        .join("");
      // Halqalar: nurlar orasida markazga biroz egilgan yoylar — haqiqiy to'rdek
      const rings = [46, 92, 140, 190, 240]
        .map((rad) => {
          const p = pts(rad);
          return p
            .map(([x, y], k) => {
              const [nx, ny] = p[(k + 1) % n];
              const a = ((k + 0.5) / n) * Math.PI * 2;
              const qx = cx + Math.cos(a) * rad * 0.86;
              const qy = cy + Math.sin(a) * rad * 0.86;
              return `M${x.toFixed(0)} ${y.toFixed(0)}Q${qx.toFixed(0)} ${qy.toFixed(0)} ${nx.toFixed(0)} ${ny.toFixed(0)}`;
            })
            .join("");
        })
        .join("");
      return `<rect x="-10" y="-10" width="532" height="560" fill="#e0262f"/>
        <path d="M-10 360Q70 330 130 372 150 420 140 540H-10ZM522 360Q442 330 382 372 362 420 372 540H522Z" fill="#2457d6"/>
        <path d="${rays}${rings}" stroke="#1d1d2b" stroke-width="3" fill="none" opacity=".55"/>
        <g transform="translate(256 404)">
          <ellipse rx="10" ry="13" fill="#1d1d2b"/><circle cy="-14" r="7" fill="#1d1d2b"/>
          <path d="M-6-6-22-18-26-30M6-6 22-18 26-30M-8 0-26-2-34-10M8 0 26-2 34-10M-8 4-24 14-28 26M8 4 24 14 28 26M-6 8-16 22-16 34M6 8 16 22 16 34" stroke="#1d1d2b" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
        </g>`;
    })(),
  },
  puffer: {
    label: "Qishki kurtka",
    svg: `${collarArea(330, 386, "#ff8a3d")}
      <path d="M-10 402Q256 430 522 402M-10 426Q256 454 522 426" stroke="#e0682a" stroke-width="6" fill="none"/>
      ${hemShade}
      <path d="M256 392V540" stroke="#c9561f" stroke-width="5"/>
      ${collarTrim(330, 386, "#ffffff", 22)}
      <path d="${collarCurve(338, 380)}" stroke="#e9ecf5" stroke-width="5" fill="none" stroke-dasharray="2 14" stroke-linecap="round"/>`,
  },
  hero: {
    label: "Qahramon libosi",
    // To'liq kiyiladi: ko'k libos, ko'z atrofida niqob, belbog' va ko'krak nishoni
    full: true,
    // Ko'z niqobi yuz bilan birga siljiydi (maskotda ko'zlar boshqa joyda)
    mask: `<path d="M150 236Q150 222 168 220H344Q362 222 362 236V286Q362 304 340 302 300 296 256 304 212 296 172 302 150 304 150 286Z" fill="#e0262f"/>`,
    svg: `<rect x="-10" y="-10" width="532" height="560" fill="#2f6fff"/>
      <path d="M-10 120Q256 60 522 120V150Q256 96-10 150Z" fill="#ffffff" opacity=".08"/>
      <path d="M-10 418Q256 452 522 418V442Q256 476-10 442Z" fill="#ffd23f"/>
      <rect x="240" y="426" width="32" height="26" rx="6" fill="#e0a800"/>
      <path d="M256 362 282 376 273 398H239L230 376Z" fill="#ffd23f" stroke="#e0262f" stroke-width="5" stroke-linejoin="round"/>
      <text x="256" y="393" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="20" fill="#e0262f">H</text>`,
  },
  doctor: {
    label: "Shifokor xalati",
    svg: `${collarArea(330, 386, "#f4f7ff")}${hemShade}${collarShade(330, 386)}
      <path d="M220 384 256 430 292 384" stroke="#c9d2ea" stroke-width="7" fill="none" stroke-linejoin="round"/>
      <path d="M256 430V540" stroke="#c9d2ea" stroke-width="5"/>
      <rect x="318" y="398" width="40" height="30" rx="6" fill="#e6ebf8"/>
      <rect x="328" y="386" width="6" height="22" rx="3" fill="#3d6bff"/>
      <path d="M176 376Q178 414 204 418" stroke="#6b7186" stroke-width="7" fill="none" stroke-linecap="round"/>
      <circle cx="210" cy="418" r="10" fill="#9aa1b8" stroke="#6b7186" stroke-width="4"/>`,
  },
  school: {
    label: "Maktab formasi",
    svg: `${collarArea(330, 388, "#ffffff")}
      <path d="M-10 338C150 348 196 440 256 470 316 440 362 348 522 338V540H-10Z" fill="#23315f"/>
      ${hemShade}${collarShade(330, 388)}
      <path d="M222 384 246 406 256 392 266 406 290 384" stroke="#d6dbea" stroke-width="5" fill="none" stroke-linejoin="round"/>
      <path d="M256 400 236 390v20zM256 400l20-10v20z" fill="#e0454b"/><circle cx="256" cy="400" r="6" fill="#c9363c"/>
      <circle cx="330" cy="418" r="9" fill="#ffd23f" stroke="#e0a800" stroke-width="3"/>`,
  },
};

/**
 * Kiyim qo'l-oyoqqa ham kiyiladi: yeng (kalta/uzun), qo'lqop, shim (yoki shorti va paypoq),
 * oyoq kiyim. Ko'rsatilmagan qism qahramonning o'zinikicha qoladi.
 */
const OUTFIT_LIMBS = {
  tshirt: { sleeve: { color: "#ff5a5f", cuff: "#ffffff" }, pants: { color: "#3b5ba5" } },
  sport: {
    sleeve: { color: "#3d6bff", long: true, stripe: "#ffffff" },
    pants: { color: "#3d6bff", stripe: "#ffffff" },
    shoe: "#ffffff",
  },
  suit: {
    sleeve: { color: "#2b2f4a", long: true, cuff: "#ffffff" },
    pants: { color: "#2b2f4a" },
    shoe: "#1d1d2b",
  },
  football: {
    sleeve: { color: "#ffffff", cuff: "#1e7bff" },
    pants: { color: "#ffffff", shorts: true, socks: "#1e7bff" },
    shoe: "#1d1d2b",
  },
  chopon: {
    sleeve: { color: "#1f6f8b", long: true, cuff: "#f2b632" },
    pants: { color: "#2b2f4a" },
    shoe: "#7a4a2a",
  },
  spider: {
    sleeve: { color: "#e0262f", long: true },
    glove: "#e0262f",
    pants: { color: "#2457d6" },
    shoe: "#e0262f",
  },
  puffer: {
    sleeve: { color: "#ff8a3d", long: true, cuff: "#ffffff", puffy: true },
    pants: { color: "#2b2f4a" },
  },
  hero: {
    sleeve: { color: "#2f6fff", long: true },
    glove: "#e0262f",
    pants: { color: "#2f6fff" },
    shoe: "#e0262f",
  },
  doctor: {
    sleeve: { color: "#f4f7ff", long: true, cuff: "#c9d2ea" },
    pants: { color: "#7fb2ff" },
    shoe: "#ffffff",
  },
  school: {
    sleeve: { color: "#ffffff", long: true, cuff: "#d6dbea" },
    pants: { color: "#23315f" },
    shoe: "#1d1d2b",
  },
};

export const ACCESSORY_SLOTS = [
  { key: "head", title: "Bosh kiyim", items: HEAD_ITEMS },
  { key: "face", title: "Ko'zoynak", items: FACE_ITEMS },
  { key: "outfit", title: "Kiyim", items: OUTFIT_ITEMS },
];

// ==================== Retsept (descriptor) ====================
const isValid = (items, key) =>
  Boolean(key && key !== NONE && Object.hasOwn(items, key));

/**
 * "/hatify-avatar/2/cap.glasses.suit" -> { hero: 2, head: "cap", face: "glasses", outfit: "suit" };
 * boshqa matn -> null. Uchinchi o'rindagi eski bo'yin bezaklari (bowtie, scarf...) endi
 * yo'q — ular shunchaki e'tiborsiz qoldiriladi.
 */
export function parseAvatar(src) {
  if (typeof src !== "string") return null;
  // Avvalgi versiyadagi statik fayl (/assets/hatify-avatar-03-xxxx.svg) — o'sha qahramon
  const legacy = /\/hatify-avatar-(\d{2})[^/]*\.svg$/.exec(src);
  if (legacy) {
    const hero = Number(legacy[1]);
    return hero >= 1 && hero <= HERO_COUNT
      ? { hero, head: null, face: null, outfit: null }
      : null;
  }
  if (!src.startsWith(AVATAR_PREFIX)) return null;
  const [heroPart, outfit = ""] = src.slice(AVATAR_PREFIX.length).split("/");
  const hero = Number(heroPart);
  if (!Number.isInteger(hero) || hero < 1 || hero > HERO_COUNT) return null;
  const [head, face, wear] = outfit.split(".");
  return {
    hero,
    head: isValid(HEAD_ITEMS, head) ? head : null,
    face: isValid(FACE_ITEMS, face) ? face : null,
    outfit: isValid(OUTFIT_ITEMS, wear) ? wear : null,
  };
}

export function buildAvatarId({ hero, head = null, face = null, outfit = null }) {
  const base = `${AVATAR_PREFIX}${hero}`;
  if (!head && !face && !outfit) return base;
  return `${base}/${head || NONE}.${face || NONE}.${outfit || NONE}`;
}

export const DEFAULT_AVATAR = buildAvatarId({ hero: 1 });

/** Tasodifiy qahramon (aksessuarlarsiz) — yangi o'yinchilar hammasi bir xil ko'rinmasligi uchun. */
export function randomHeroAvatar() {
  return buildAvatarId({ hero: 1 + Math.floor(Math.random() * HERO_COUNT) });
}

// ==================== Qo'l va oyoqlar ====================
/**
 * Tana shakllari bo'yicha qo'l-oyoq ulanadigan joylar (yumaloq tana koordinatasida):
 * half — yelka balandligida tananing yarim kengligi, bottom — oyoqlar chiqadigan pastki chiziq.
 */
const BODY_FRAMES = [
  { half: 150, bottom: 426 },
  { half: 156, bottom: 414 },
  { half: 150, bottom: 420 },
  { half: 164, bottom: 418 },
  { half: 166, bottom: 404 },
];
const SHOULDER_Y = 306;
/** Yelka tana chetidan shuncha ichkarida — qo'l tana ortidan chiqib turadi. */
const SHOULDER_INSET = 20;
/** Taglik pastki chizig'i (yer). */
const GROUND_Y = 498;
const HIP_X = 44;
const LEG_WIDTH = 34;
const ARM_LEN = 90;
const ARM_WIDTH = 30;
const HAND_R = 21;
/** Qo'lning tinch holatdagi burchagi (gradus, pastdan tashqariga). */
const ARM_REST = 38;

/** Kvadrat Bezye qo'lning boshidan `t` ulushigacha bo'lgan qismi (yeng uchun). */
function armCurve(t) {
  const L = ARM_LEN;
  const [cx, cy] = [8, L * 0.55];
  const ex = 2 * (1 - t) * t * cx;
  const ey = 2 * (1 - t) * t * cy + t * t * L;
  return { d: `M0 0Q${(cx * t).toFixed(1)} ${(cy * t).toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`, ex, ey };
}

/**
 * Chap qo'l (pastga qaragan, yelka koordinata boshida). O'ng qo'l shuning ko'zgu aksi.
 * Qo'l tana ortida chiziladi: yelka qismi tana ostida yashirinadi.
 */
function armSvg(parts, limbs) {
  const full = armCurve(1);
  const outline = parts.outline;
  const hand = limbs.glove || parts.color;
  const stroke = (d, color, width, cap = "round") =>
    `<path d="${d}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linecap="${cap}"/>`;
  const band = (x, y, width, height, fill, extra = "") =>
    `<rect x="${(x - width / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${width}" height="${height}" rx="${height / 2}" fill="${fill}" ${extra}/>`;
  const { sleeve } = limbs;
  const sleevePart = sleeve ? armCurve(sleeve.long ? 0.78 : 0.5) : null;
  const sleeveWidth = sleeve ? ARM_WIDTH + (sleeve.puffy ? 14 : 6) : 0;
  // Avval hoshiyalar (qo'l, yeng, kaft, bosh barmoq), keyin ustidan ranglar —
  // shunda hoshiya faqat tashqi chetda qoladi
  let svg = stroke(full.d, outline, ARM_WIDTH + 8);
  if (sleeve) svg += stroke(sleevePart.d, outline, sleeveWidth + 8, "butt");
  svg += `<circle cx="0" cy="${ARM_LEN}" r="${HAND_R + 4}" fill="${outline}"/>`;
  svg += `<circle cx="${HAND_R - 6}" cy="${ARM_LEN - 10}" r="13" fill="${outline}"/>`;
  svg += stroke(full.d, parts.color, ARM_WIDTH);
  // Qo'lning ichki tomonida yengil soya — hajm beradi
  svg += `<path d="${full.d}" transform="translate(5 0)" stroke="${INK}" stroke-width="8" fill="none" stroke-linecap="round" opacity=".1"/>`;
  if (sleeve) {
    const part = sleevePart;
    const width = sleeveWidth;
    svg += stroke(part.d, sleeve.color, width, "butt");
    if (sleeve.puffy) {
      // Qishki kurtka yengi: o'rtasida tikilgan chok
      const mid = armCurve(0.5);
      svg += band(mid.ex, mid.ey - 2, width, 4, "#1d1d2b", 'opacity=".14"');
    }
    if (sleeve.stripe) {
      svg += `<path d="${part.d}" transform="translate(${-width / 2 + 6} 0)" stroke="${sleeve.stripe}" stroke-width="5" fill="none"/>`;
    }
    if (sleeve.cuff) svg += band(part.ex, part.ey - 9, width + 2, 10, sleeve.cuff);
  }
  svg += `<circle cx="0" cy="${ARM_LEN}" r="${HAND_R}" fill="${hand}"/>`;
  // Bosh barmoq va yaltiroq — qo'l "qo'lqop"dek o'qiladi
  svg += `<circle cx="${HAND_R - 6}" cy="${ARM_LEN - 10}" r="9" fill="${hand}"/>`;
  svg += `<circle cx="-7" cy="${ARM_LEN - 8}" r="6" fill="#ffffff" opacity=".35"/>`;
  return svg;
}

function shoeSvg(color, accent) {
  const white = color === "#ffffff";
  const sole = white ? "#dfe3f0" : "#ffffff";
  const lace = white ? "#c3c9dc" : "#ffffff";
  const edge = mix(white ? "#9aa1b8" : color, INK, 0.5);
  return `<path d="M-37-12C-37-38-20-46 0-46S37-38 37-12ZM-39-15H39V-6A8 8 0 0 1 31 2H-31A8 8 0 0 1-39-6Z" fill="${edge}" stroke="${edge}" stroke-width="8" stroke-linejoin="round"/>
    <path d="M-37-12C-37-38-20-46 0-46S37-38 37-12Z" fill="${color}"/>
    ${white ? `<path d="M-30-20Q0-30 30-20" stroke="${accent}" stroke-width="7" fill="none" stroke-linecap="round"/>` : ""}
    <path d="M-13-36q13-7 26 0M-11-28q11-6 22 0" stroke="${lace}" stroke-width="5" fill="none" stroke-linecap="round" opacity=".9"/>
    <ellipse cx="-18" cy="-32" rx="9" ry="5" fill="#ffffff" opacity=".35" transform="rotate(-24 -18 -32)"/>
    <path d="M-39-15H39V-6A8 8 0 0 1 31 2H-31A8 8 0 0 1-39-6Z" fill="${sole}"/>`;
}

/**
 * Chap oyoq (son markazi koordinata boshida). O'ng oyoq — ko'zgu aksi, shuning uchun oyoq
 * uchlari ikki tomonga biroz ochilib turadi. Yuqori qismi tana ostida yashirinadi.
 * Oyoq rangi — tananing to'qroq tusi (hoshiyali maskotda — tana rangi).
 */
function legSvg(parts, limbs, frame) {
  const top = frame.bottom - 40;
  const footY = GROUND_Y - 20;
  const { pants } = limbs;
  const outline = `stroke="${parts.outline}" stroke-width="7"`;
  const legFill = pants?.color || (parts.limbOutline ? parts.color : parts.shade);
  const w = LEG_WIDTH;
  let svg = `<rect x="${-w / 2}" y="${top}" width="${w}" height="${footY - top}" rx="${w / 2}" fill="${legFill}" ${outline}/>`;
  if (pants?.shorts) {
    // Paypoq oyoqning ko'rinadigan qismi (tana osti — krossovka usti) o'rtasidan boshlanadi
    const shoeTop = GROUND_Y - 46;
    const mid = Math.round(frame.bottom + (shoeTop - frame.bottom) * 0.45);
    svg += `<rect x="${-w / 2}" y="${mid}" width="${w}" height="${footY - mid}" fill="${pants.socks}"/>`;
    svg += `<rect x="${-w / 2}" y="${mid}" width="${w}" height="6" fill="#ffffff" opacity=".6"/>`;
  } else if (pants?.stripe) {
    svg += `<path d="M${-w / 2 + 6} ${top}V${footY}" stroke="${pants.stripe}" stroke-width="5"/>`;
  }
  // Shim/oyoq ustidagi yumshoq soya — tana ostidan chiqqani bilinadi
  svg += `<rect x="${-w / 2}" y="${top}" width="${w}" height="${frame.bottom - top + 12}" rx="${w / 2}" fill="#1d1d2b" opacity=".12"/>`;
  const shoe = limbs.shoe || parts.shoe;
  svg += `<g transform="translate(0 ${GROUND_Y}) rotate(-5)">${shoeSvg(shoe, parts.color)}</g>`;
  return svg;
}

// ==================== Chizish ====================
const EASE =
  'calcMode="spline" keyTimes="0;0.5;1" keySplines="0.45 0 0.55 1;0.45 0 0.55 1"';
const SMOOTH = "0.45 0 0.55 1";

function anim(type, values, dur, begin, extra = "") {
  return `<animateTransform attributeName="transform" type="${type}" values="${values}" dur="${dur}s" begin="${begin}s" repeatCount="indefinite" ${extra}/>`;
}

/** Tana shakli clipPath uchun: clipPath ichida <g> bo'lishi mumkin emas — transform yo'lning o'ziga o'tkaziladi. */
function bodyClipShape(bodySvg) {
  return bodySvg.replace(/^<g transform="([^"]+)"><path /, '<path transform="$1" ').replace(/<\/g>$/, "");
}

/** Qahramon kadrga joylashuvi: tana koordinatasi (y=272 markaz) -> 512x512 kadr. */
const FRAME_SCALE = 1;
const FRAME_Y = 264;

/**
 * Ikki ko'rinish (Kahoot'dagidek):
 *  - to'liq — qo'l-oyoqli, sakrab turadigan qahramon (lobbi, podium, studiya, kutish ekrani);
 *  - kalla (portrait) — faqat kalla va bosh kiyim, qo'l-oyoqsiz va joyida turadi; kadr kallaga
 *    yaqinlashtiriladi (ro'yxat qatorlari, o'yinchi nishoni kabi kichik joylar uchun).
 */
const FULL_VIEWBOX = "0 0 512 512";
const HEAD_VIEWBOX = "56 24 400 400";
/** Bosh kiyim bilan: tepasi va chetlari qirqilmasin. */
const HAT_VIEWBOX = "38 -10 436 436";

/** "Hop" (sakrash) siklining kalit nuqtalari: tinch turish, o'tirish, sakrash, qo'nish. */
const HOP_KEYS = "0;0.25;0.5;0.62;0.67;0.76;0.85;0.9;1";
const IDLE_STYLES = ["bounce", "sway", "hop", "breathe"];

/**
 * Qahramonning harakat xarakteri va vaqtlari. Har bir harakat (asosiy sikl, ko'z yumish,
 * atrofga qarash, qo'l harakati) o'z davomiyligida — ular bir-biriga karrali emas.
 */
function heroMotion(i) {
  const fix = (n) => Number(n.toFixed(2));
  const bob = fix(1.6 + (i % 5) * 0.15);
  const blinkDur = fix(4.3 + (i % 5) * 0.55);
  const glanceDur = fix(7.1 + (i % 6) * 0.9);
  const actionDur = fix(5.3 + (i % 4) * 0.85);
  const dir = i % 2 ? 1 : -1;
  const a = -11 * dir;
  const b = 9 * dir;
  return {
    style: IDLE_STYLES[i % IDLE_STYLES.length],
    bob,
    begin: fix(-((i * 0.37) % 2)),
    blinkDur,
    blinkBegin: fix(-((i * 1.7) % blinkDur)),
    glanceDur,
    glanceBegin: fix(-((i * 2.3) % glanceDur)),
    glanceValues: `0 0;0 0;${a} -2;${a} -2;0 0;0 0;${b} 0;${b} 0;0 0;0 0`,
    actionDur,
    actionBegin: fix(-((i * 1.9) % actionDur)),
  };
}

function renderAvatarSvg({ hero, head, face, outfit }, portrait = false) {
  const i = hero - 1;
  const parts = heroParts(i);
  const { half: hairHalf = 0, grow = 1 } = parts.hairSize || {};
  const bodyFit = HEAD_FIT[parts.body];
  const fit = { ...bodyFit, body: parts.body, half: bodyFit.half + hairHalf, grow };
  const frame = BODY_FRAMES[parts.body];
  // Ko'z yumish markazi — ko'zlar qayerda bo'lsa o'sha yerda (maskotda pastroqda)
  const eyeY = parts.eyeY || 262;
  // Kiyim tanlansa: o'z aksessuari (shox, quloq, bantik...) yechiladi, soch qoladi
  const hatItem = head ? HEAD_ITEMS[head] : OWN_HATS[parts.ownHat];
  const hat = hatItem ? wearHat(hatItem, fit) : null;
  const back = head && !parts.hairSize ? "" : parts.back;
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

  // ----- Harakat "xarakteri": har qahramonda boshqacha, hech biri bir xil takrorlanmaydi -----
  // Davomiyliklar o'zaro karrali emas: sakrash, qarash, ko'z yumish va qo'l harakati har safar
  // boshqa birikmada uchrashadi, sikl qayerda qaytgani sezilmaydi.
  const motion = heroMotion(i);
  const { bob, begin } = motion;
  const sway = anim(
    "rotate",
    "-4 256 170;4 256 170;-4 256 170",
    (bob * 2).toFixed(2),
    begin,
    EASE,
  );
  // Ko'z yumish: notekis — goh bir marta, goh ketma-ket ikki marta
  const blink = blinks
    ? anim(
        "scale",
        "1 1;1 1;1 0.08;1 1;1 1;1 0.08;1 1;1 0.08;1 1;1 1",
        motion.blinkDur,
        motion.blinkBegin,
        'keyTimes="0;0.4;0.43;0.46;0.84;0.865;0.89;0.915;0.94;1"',
      )
    : "";
  // Atrofga qarash: yuz (ko'z, og'iz, ko'zoynak) goh chapga, goh o'ngga siljib qaytadi
  const glance = portrait
    ? ""
    : anim(
        "translate",
        motion.glanceValues,
        motion.glanceDur,
        motion.glanceBegin,
        `calcMode="spline" keyTimes="0;0.28;0.33;0.45;0.5;0.7;0.75;0.86;0.91;1" keySplines="${Array(9).fill(SMOOTH).join(";")}"`,
      );
  const bodyFill = "url(#bg)";
  const bodySvg = BODIES[parts.body](parts.color, parts.shade);
  // Ko'rinadigan tana: hajmli (yorug' tepa-chap, to'qroq past) va hoshiyali
  const bodyStroke = parts.limbOutline
    ? ""
    : ` stroke="${parts.outline}" stroke-width="9" stroke-linejoin="round"`;
  const bodyView = BODIES[parts.body](bodyFill, parts.shade).replace(
    `fill="${bodyFill}"`,
    `fill="${bodyFill}"${bodyStroke}`,
  );
  // Kiyim tana ustidan chiziladi — hoshiya uning ustidan yana bir bor (faqat chiziq)
  const bodyEdge = BODIES[parts.body]("none", parts.shade).replace(
    'fill="none"',
    `fill="none"${bodyStroke}`,
  );
  const gradDefs = `<radialGradient id="bg" cx="0.36" cy="0.28" r="0.85">
      <stop offset="0" stop-color="${mix(parts.color, "#ffffff", 0.3)}"/>
      <stop offset="0.5" stop-color="${parts.color}"/>
      <stop offset="1" stop-color="${mix(parts.shade, INK, 0.12)}"/>
    </radialGradient>`;
  const outfitItem = outfit ? OUTFIT_ITEMS[outfit] : null;
  const isFullOutfit = Boolean(outfitItem?.full);
  // To'liq libosda yoqa yo'q — maskot yuzini ko'tarish shart emas
  const faceLift = outfitItem && !isFullOutfit ? parts.outfitFaceLift || 0 : 0;
  let outfitSvg = "";
  if (outfitItem) {
    const [cTop, cDip] = outfitItem.collarClip || [];
    // Naqshli kiyim (chopon, o'rgimchak to'ri) to'rtburchak chiziladi — yoqadan yuqorisi kesiladi
    const collarClip = outfitItem.collarClip
      ? `<clipPath id="oc"><path d="${collarCurve(cTop, cDip)}V540H-10Z"/></clipPath>`
      : "";
    const inner = outfitItem.collarClip
      ? `<g clip-path="url(#oc)">${outfitItem.svg}</g>`
      : outfitItem.svg;
    outfitSvg = `${collarClip ? `<defs>${collarClip}</defs>` : ""}
      <g clip-path="url(#bc)">${inner}</g>`;
  }
  // Kiyilgan narsa bosh bilan birga harakatlanadi — faqat sezilar-sezilmas qimirlaydi
  const hatSway = anim("rotate", `-1.2 256 ${fit.rimY};1.2 256 ${fit.rimY};-1.2 256 ${fit.rimY}`, (bob * 2).toFixed(2), begin, EASE);
  const underHat = (inner) => (hat?.clip && inner ? `<g clip-path="url(#hc)">${inner}</g>` : inner);
  const clipDefs = `<clipPath id="bc">${bodyClipShape(bodySvg)}</clipPath>${hat?.clip || ""}${gradDefs}`;
  const faceGroup = (inner) => (glance ? `<g>${glance}${inner}</g>` : inner);

  /** Kalla (tana) qatlamlari; qo'llar faqat to'liq ko'rinishda — tana ortida chiziladi. */
  const headLayers = (arms = "") => `
          <g>${sway}${parts.hairSize?.drop ? underHat(back) : back}</g>
          ${arms}
          ${underHat(`${bodyView}
          ${isFullOutfit ? outfitSvg : ""}
          ${outfitItem?.mask ? faceGroup(`<g transform="${parts.faceShift || ""}">${outfitItem.mask}</g>`) : ""}
          <ellipse cx="256" cy="402" rx="120" ry="28" fill="${isFullOutfit ? INK : parts.shade}" opacity="${isFullOutfit ? ".14" : ".3"}" clip-path="url(#bc)"/>
          <ellipse cx="196" cy="190" rx="44" ry="24" fill="#fff" opacity=".3" transform="rotate(-24 196 190)" clip-path="url(#bc)"/>
          <ellipse cx="168" cy="164" rx="10" ry="7" fill="#fff" opacity=".5" transform="rotate(-30 168 164)" clip-path="url(#bc)"/>`)}
          ${faceGroup(`${parts.cheeks}
          <g transform="translate(0 ${faceLift})"><g transform="translate(256 ${eyeY})"><g>${blink}<g transform="translate(-256 -${eyeY})"><g transform="${eyesShift}">${eyes()}</g></g></g></g></g>
          ${parts.mouth()}`)}
          ${isFullOutfit ? "" : outfitSvg}
          ${outfitItem ? underHat(bodyEdge) : ""}
          ${underHat(parts.hair)}
          ${faceItem ? faceGroup(`<g transform="translate(0 ${faceLift})"><g transform="${parts.faceShift || ""}">${faceItem.svg}</g></g>`) : ""}
          ${ornament ? `<g>${sway}${ornament}</g>` : ""}
          ${hat ? `<g>${hatSway}${hat.svg}</g>` : ""}`;

  // Kalla ko'rinishi: qo'l-oyoq, soya va sakrash yo'q — ro'yxatlarda ko'zni charchatmaydi
  if (portrait) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${hat ? HAT_VIEWBOX : HEAD_VIEWBOX}" width="512" height="512">
  <defs>${clipDefs}</defs>
  <g transform="translate(256 ${FRAME_Y}) scale(${FRAME_SCALE}) translate(-256 -272)">${headLayers()}
  </g>
</svg>`;
  }

  // ----- Qo'l va oyoqlar -----
  const limbs = (outfit && OUTFIT_LIMBS[outfit]) || {};
  const arm = armSvg(parts, limbs);
  const leg = legSvg(parts, limbs, frame);
  const shoulderX = frame.half - SHOULDER_INSET;
  const R = ARM_REST;
  const splines = (n) =>
    `calcMode="spline" keySplines="${Array(n).fill(SMOOTH).join(";")}"`;

  // Qo'llar: xarakterga qarab — salom berish, "ura!" (sakrash bilan birga) yoki kerishish
  const armSwing = anim("rotate", `${R};${R - 9};${R}`, bob, begin, EASE);
  let leftArm = armSwing;
  let rightArm;
  if (motion.style === "hop") {
    const cheer = anim(
      "rotate",
      `${R};${R - 6};${R};${R};${R + 10};148;128;${R};${R}`,
      motion.actionDur,
      motion.actionBegin,
      `${splines(8)} keyTimes="${HOP_KEYS}"`,
    );
    leftArm = cheer;
    rightArm = cheer;
  } else if (motion.style === "breathe") {
    const stretch = anim(
      "rotate",
      `${R};${R};132;138;132;${R};${R}`,
      motion.actionDur,
      motion.actionBegin,
      `${splines(6)} keyTimes="0;0.55;0.64;0.72;0.8;0.9;1"`,
    );
    leftArm = stretch;
    rightArm = stretch;
  } else {
    rightArm = anim(
      "rotate",
      `${R};${R};142;120;150;120;142;${R};${R}`,
      motion.actionDur,
      motion.actionBegin,
      `${splines(8)} keyTimes="0;0.6;0.68;0.73;0.78;0.83;0.88;0.96;1"`,
    );
  }
  // Qo'l va oyoq bir marta chiziladi, ikkinchisi — ko'zgu aksi (<use>)
  const arms = `<g transform="translate(${256 - shoulderX} ${SHOULDER_Y})"><g>${leftArm}<use href="#arm"/></g></g>
    <g transform="translate(${256 + shoulderX} ${SHOULDER_Y}) scale(-1 1)"><g>${rightArm}<use href="#arm"/></g></g>`;
  const legs = `<g transform="translate(${256 - HIP_X} 0)"><use href="#leg"/></g>
    <g transform="translate(${256 + HIP_X} 0) scale(-1 1)"><use href="#leg"/></g>`;
  // Yerdagi soya: oyoqlar ostida (kadr koordinatasida)
  const groundY = Math.round(FRAME_Y + (GROUND_Y - 272) * FRAME_SCALE);

  // Tana harakati: xarakterga qarab sakrash, chayqalish, "hop" yoki nafas olish
  const B = frame.bottom;
  let lift;
  let squash;
  let shadow;
  let lean = "";
  let legLift = "";
  if (motion.style === "hop") {
    const hop = `${splines(8)} keyTimes="${HOP_KEYS}"`;
    // Sakrashda oyoqlar ham yerdan uziladi (aks holda cho'zilib qolardi)
    legLift = anim("translate", "0 0;0 0;0 0;0 0;0 0;0 -26;0 0;0 0;0 0", motion.actionDur, motion.actionBegin, hop);
    lift = anim("translate", "0 0;0 -5;0 0;0 0;0 4;0 -32;0 0;0 3;0 0", motion.actionDur, motion.actionBegin, hop);
    squash = anim("scale", "1 1;0.99 1.01;1 1;1 1;1.1 0.9;0.94 1.07;1 1;1.07 0.94;1 1", motion.actionDur, motion.actionBegin, hop);
    shadow = anim("scale", "1;0.96;1;1;1.04;0.7;1;1.03;1", motion.actionDur, motion.actionBegin, hop);
  } else if (motion.style === "sway") {
    lift = anim("translate", "0 0;0 -6;0 0", bob, begin, EASE);
    squash = anim("scale", "1.02 0.98;1 1;1.02 0.98", bob, begin, EASE);
    shadow = anim("scale", "1;0.95;1", bob, begin, EASE);
    lean = anim("rotate", `-5 256 ${B};5 256 ${B};-5 256 ${B}`, (bob * 2).toFixed(2), begin, EASE);
  } else if (motion.style === "breathe") {
    const slow = (bob * 1.6).toFixed(2);
    lift = anim("translate", "0 0;0 -4;0 0", slow, begin, EASE);
    squash = anim("scale", "1 1;1.025 1.035;1 1", slow, begin, EASE);
    shadow = anim("scale", "1;1.03;1", slow, begin, EASE);
    lean = anim("rotate", `-2.5 256 ${B};2.5 256 ${B};-2.5 256 ${B}`, (bob * 3.4).toFixed(2), begin, EASE);
  } else {
    lift = anim("translate", "0 0;0 -12;0 0", bob, begin, EASE);
    squash = anim("scale", "1.03 0.97;0.99 1.01;1.03 0.97", bob, begin, EASE);
    shadow = anim("scale", "1;0.9;1", bob, begin, EASE);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${FULL_VIEWBOX}" width="512" height="512">
  <defs>${clipDefs}<g id="arm">${arm}</g><g id="leg">${leg}</g></defs>
  <g transform="translate(256 ${groundY})"><g>${shadow}<ellipse cx="0" cy="0" rx="132" ry="14" fill="${INK}" opacity=".26"/></g></g>
  <g transform="translate(256 ${FRAME_Y}) scale(${FRAME_SCALE}) translate(-256 -272)">
    ${legLift ? `<g>${legLift}${legs}</g>` : legs}
    <g>${lift}<g>${lean}
      <g transform="translate(256 ${B})"><g>${squash}
        <g transform="translate(-256 -${B})">
          <ellipse cx="256" cy="${B - 4}" rx="72" ry="14" fill="${INK}" opacity=".22"/>
          ${headLayers(arms)}
        </g>
      </g></g>
    </g></g>
  </g>
</svg>`;
}

const srcCache = new Map();

/**
 * <img src> uchun manzil: Hatify retsepti bo'lsa — tayyor SVG (data URL, keshlanadi),
 * aks holda (eski rasm, profil surati) — o'zgarishsiz.
 * `portrait: true` — kichik joylar uchun faqat kalla (qo'l-oyoqsiz, kallaga yaqinlashtirilgan).
 */
export function avatarImageSrc(src, { portrait = false } = {}) {
  const parsed = parseAvatar(src);
  if (!parsed) return src;
  const key = `${buildAvatarId(parsed)}${portrait ? "#p" : ""}`;
  if (!srcCache.has(key)) {
    srcCache.set(
      key,
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderAvatarSvg(parsed, portrait))}`,
    );
  }
  return srcCache.get(key);
}
