/**
 * Slayd ikonkalari. AI shu nomlardan tanlaydi (server/utils/slideIcons.js dagi ro'yxat bilan bir
 * xil bo'lishi shart: server/utils/slideIcons.test.js). Ikonkasi yo'q slaydlarda (eski taqdimotlar,
 * AI bermagan holat) kalit so'z bo'yicha topiladi.
 */
import {
  Activity,
  Atom,
  Award,
  Banknote,
  BookOpen,
  Brain,
  Briefcase,
  Building2,
  Calculator,
  Calendar,
  Camera,
  ChartColumn,
  ChartPie,
  CircleCheck,
  Clock,
  Cloud,
  Code,
  Coins,
  Compass,
  Cpu,
  Database,
  Dna,
  Droplets,
  Earth,
  Factory,
  FileText,
  Film,
  Flag,
  FlaskConical,
  Gamepad2,
  GraduationCap,
  Handshake,
  Heart,
  House,
  Key,
  Landmark,
  Languages,
  Leaf,
  Lightbulb,
  Link,
  ListChecks,
  Lock,
  Magnet,
  Map as MapIcon,
  Megaphone,
  MessageCircle,
  Microscope,
  Moon,
  Mountain,
  Music,
  Network,
  Palette,
  PawPrint,
  Pencil,
  Phone,
  Plane,
  Puzzle,
  Recycle,
  Rocket,
  Scale,
  School,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Star,
  Stethoscope,
  Sun,
  Swords,
  Target,
  Thermometer,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Trophy,
  Truck,
  Users,
  Utensils,
  Wheat,
  Wifi,
  Wind,
  Wrench,
  Zap,
} from "lucide-react";

/** nom → [komponent, o'zbekcha nomi, matndan topish uchun so'z boshlari] */
const ICONS = {
  activity: [Activity, "Faollik", ["faollik", "puls", "sport", "harakat"]],
  atom: [Atom, "Atom", ["atom", "fizika", "molekula", "kvant", "yadro"]],
  award: [Award, "Mukofot", ["mukofot", "sifat", "sertifikat"]],
  banknote: [Banknote, "Pul", ["pul", "daromad", "narx", "maosh", "budjet"]],
  "book-open": [
    BookOpen,
    "Kitob",
    ["kitob", "adabiyot", "o'qish", "tushuncha", "ta'rif", "nazariya", "she'r"],
  ],
  brain: [
    Brain,
    "Miya",
    ["miya", "aql", "fikrlash", "psixolog", "xotira", "tafakkur"],
  ],
  briefcase: [
    Briefcase,
    "Ish",
    ["biznes", "kasb", "ish ", "tadbirkor", "kompaniya", "mehnat"],
  ],
  building: [
    Building2,
    "Bino",
    ["bino", "shahar", "qurilish", "tashkilot", "arxitektura"],
  ],
  calculator: [
    Calculator,
    "Hisob",
    ["matematik", "hisob", "tenglama", "formula", "algebra", "kasr"],
  ],
  calendar: [Calendar, "Taqvim", ["taqvim", "sana", "yil", "kun ", "jadval"]],
  camera: [Camera, "Kamera", ["foto", "surat", "kamera"]],
  "chart-column": [
    ChartColumn,
    "Diagramma",
    ["statistik", "raqam", "ko'rsatkich", "natija", "tahlil"],
  ],
  "chart-pie": [ChartPie, "Ulush", ["ulush", "foiz", "taqsimot"]],
  check: [
    CircleCheck,
    "Tasdiq",
    ["afzallik", "to'g'ri", "foyda", "yutuq", "samarador"],
  ],
  clock: [Clock, "Vaqt", ["vaqt", "soat", "tezkor", "tarixiy", "davr"]],
  cloud: [Cloud, "Bulut", ["bulut", "kondensat", "ob-havo", "atmosfera"]],
  code: [Code, "Kod", ["dastur", "kod", "algoritm", "sayt"]],
  coins: [
    Coins,
    "Tangalar",
    ["tanga", "iqtisod", "moliya", "investits", "tejam", "kripto", "soliq"],
  ],
  compass: [Compass, "Kompas", ["yo'nalish", "geometriya", "sayohat"]],
  cpu: [
    Cpu,
    "Protsessor",
    [
      "texnologi",
      "raqamli",
      "kompyuter",
      "sun'iy intellekt",
      "robot",
      "avtomat",
    ],
  ],
  database: [Database, "Ma'lumotlar", ["ma'lumot", "baza", "blokcheyn"]],
  dna: [Dna, "DNK", ["dnk", "gen", "biolog", "irsiyat", "hujayra", "evolyuts"]],
  droplets: [
    Droplets,
    "Suv",
    [
      "suv",
      "tomchi",
      "yomg'ir",
      "yog'in",
      "dengiz",
      "okean",
      "daryo",
      "namlik",
    ],
  ],
  earth: [
    Earth,
    "Yer shari",
    ["dunyo", "global", "geograf", "sayyora", "yer ", "xalqaro", "ekolog"],
  ],
  factory: [Factory, "Zavod", ["zavod", "sanoat", "ishlab chiqar", "ifloslan"]],
  "file-text": [
    FileText,
    "Hujjat",
    ["hujjat", "matn", "qonun", "shartnoma", "insho"],
  ],
  film: [Film, "Film", ["film", "kino", "video"]],
  flag: [
    Flag,
    "Bayroq",
    ["xulosa", "yakun", "mustaqil", "vatan", "o'zbekiston", "davlat"],
  ],
  flask: [
    FlaskConical,
    "Kimyo",
    ["kimyo", "tajriba", "reaksiya", "modda", "laborator"],
  ],
  gamepad: [Gamepad2, "O'yin", ["o'yin"]],
  "graduation-cap": [
    GraduationCap,
    "Ta'lim",
    ["ta'lim", "o'quvchi", "talaba", "universitet", "bilim"],
  ],
  handshake: [
    Handshake,
    "Hamkorlik",
    ["hamkor", "kelishuv", "do'st", "shartlash"],
  ],
  heart: [Heart, "Yurak", ["yurak", "mehr", "sevgi", "qon ", "sog'lom"]],
  home: [House, "Uy", ["uy ", "oila", "uyda"]],
  key: [Key, "Kalit", ["kalit", "asosiy", "muhim"]],
  landmark: [
    Landmark,
    "Tarixiy bino",
    [
      "tarix",
      "imperi",
      "davlatchilik",
      "podsho",
      "bank",
      "madaniyat",
      "meros",
      "temur",
    ],
  ],
  languages: [
    Languages,
    "Tillar",
    ["til ", "tili", "ingliz", "tarjima", "grammatik", "so'z"],
  ],
  leaf: [
    Leaf,
    "Barg",
    ["o'simlik", "tabiat", "barg", "fotosintez", "yashil", "daraxt", "o'rmon"],
  ],
  lightbulb: [
    Lightbulb,
    "G'oya",
    ["g'oya", "fikr", "kashfiyot", "ixtiro", "innovats", "maslahat", "tavsiya"],
  ],
  link: [Link, "Bog'lanish", ["bog'li", "aloqador", "zanjir"]],
  "list-checks": [
    ListChecks,
    "Ro'yxat",
    ["reja", "ro'yxat", "vazifa", "bosqich", "qadam", "tayyorgarlik"],
  ],
  lock: [Lock, "Qulf", ["maxfiy", "parol", "cheklov", "yopiq"]],
  magnet: [Magnet, "Magnit", ["magnit", "tortish", "jalb"]],
  map: [MapIcon, "Xarita", ["xarita", "hudud", "joylash", "mintaqa", "yo'l"]],
  megaphone: [
    Megaphone,
    "Karnay",
    ["marketing", "reklama", "e'lon", "targ'ib"],
  ],
  message: [
    MessageCircle,
    "Suhbat",
    ["muloqot", "suhbat", "savol", "nutq", "ijtimoiy tarmoq"],
  ],
  microscope: [
    Microscope,
    "Mikroskop",
    ["tadqiqot", "ilmiy", "bakteriya", "virus", "kuzatish"],
  ],
  moon: [Moon, "Oy", ["oy ", "tun", "uyqu"]],
  mountain: [Mountain, "Tog'", ["tog'", "cho'qqi", "relyef", "qiyinchilik"]],
  music: [Music, "Musiqa", ["musiqa", "qo'shiq", "ohang", "kuy"]],
  network: [Network, "Tarmoq", ["tarmoq", "tizim", "tuzilma", "tarkib"]],
  palette: [Palette, "San'at", ["san'at", "rassom", "dizayn", "rang", "ijod"]],
  paw: [PawPrint, "Hayvonlar", ["hayvon", "qush", "baliq", "mushuk", "it "]],
  pencil: [
    Pencil,
    "Qalam",
    ["yozuv", "yozish", "mashq", "amaliy", "topshiriq"],
  ],
  phone: [Phone, "Telefon", ["qo'ng'iroq", "aloqa"]],
  plane: [Plane, "Samolyot", ["samolyot", "parvoz", "turizm", "aviats"]],
  puzzle: [Puzzle, "Bo'laklar", ["misol", "yechim", "qism", "element", "omil"]],
  recycle: [Recycle, "Aylanish", ["aylan", "qayta", "sikl", "chiqindi"]],
  rocket: [
    Rocket,
    "Raketa",
    [
      "raketa",
      "koinot",
      "kosmos",
      "startap",
      "boshlash",
      "kelajak",
      "istiqbol",
    ],
  ],
  scale: [
    Scale,
    "Tarozi",
    ["taqqos", "huquq", "adolat", "muvozanat", "farq", "og'irlik"],
  ],
  school: [School, "Maktab", ["maktab", "sinf", "dars"]],
  search: [Search, "Qidiruv", ["qidir", "izla", "aniqla", "o'rgan"]],
  settings: [
    Settings,
    "Sozlama",
    ["jarayon", "mexanizm", "ishlash", "boshqar", "usul"],
  ],
  shield: [
    ShieldCheck,
    "Himoya",
    ["himoya", "xavfsiz", "immun", "mudofaa", "ishonch"],
  ],
  cart: [ShoppingCart, "Savdo", ["savdo", "bozor", "mijoz", "xarid", "sotish"]],
  smartphone: [Smartphone, "Smartfon", ["telefon", "mobil", "ilova"]],
  sparkles: [Sparkles, "Yangilik", ["yangi", "zamonaviy", "imkoniyat"]],
  star: [Star, "Yulduz", ["yulduz", "xususiyat", "mashhur"]],
  stethoscope: [
    Stethoscope,
    "Tibbiyot",
    ["tibbiyot", "shifo", "kasal", "davola", "salomat"],
  ],
  sun: [Sun, "Quyosh", ["quyosh", "yorug'lik", "yoz", "bug'lan", "iqlim"]],
  swords: [Swords, "Jang", ["urush", "jang", "kurash", "harbiy"]],
  target: [Target, "Maqsad", ["maqsad", "strategi", "aniqlik", "mohiyat"]],
  thermometer: [
    Thermometer,
    "Harorat",
    ["harorat", "issiq", "sovuq", "temperatura"],
  ],
  "trending-down": [
    TrendingDown,
    "Pasayish",
    ["pasay", "kamay", "tushish", "isrof", "kamchilik"],
  ],
  "trending-up": [
    TrendingUp,
    "O'sish",
    ["o'sish", "rivoj", "ortish", "oshir", "ko'taril", "taraqqiyot"],
  ],
  alert: [
    TriangleAlert,
    "Ogohlantirish",
    ["muammo", "xavf", "xato", "zarar", "ogoh", "tahdid"],
  ],
  trophy: [Trophy, "Kubok", ["g'alaba", "musobaqa", "chempion", "muvaffaq"]],
  truck: [
    Truck,
    "Transport",
    ["transport", "yetkaz", "avtomobil", "logistika"],
  ],
  users: [
    Users,
    "Odamlar",
    ["odam", "inson", "jamiyat", "aholi", "jamoa", "xalq", "guruh"],
  ],
  utensils: [Utensils, "Ovqat", ["ovqat", "taom", "oziq", "vitamin", "hazm"]],
  wheat: [
    Wheat,
    "Ekin",
    ["qishloq xo'jalig", "bug'doy", "hosil", "ekin", "paxta", "dehqon"],
  ],
  wifi: [Wifi, "Internet", ["internet", "onlayn", "signal", "simsiz"]],
  wind: [Wind, "Shamol", ["shamol", "havo", "nafas"]],
  wrench: [
    Wrench,
    "Asbob",
    ["ta'mir", "asbob", "muhandis", "qurilma", "yechish"],
  ],
  zap: [
    Zap,
    "Energiya",
    ["energiya", "elektr", "tok ", "quvvat", "tezlik", "kuch"],
  ],
};

export const ICON_NAMES = Object.keys(ICONS);

/** Foydalanuvchi ikonkani olib tashlagan. */
export const NO_ICON = "none";

/** Mos so'z topilmaganda ketma-ket qo'yiladigan betaraf ikonkalar. */
const NEUTRAL = [
  "star",
  "target",
  "puzzle",
  "lightbulb",
  "compass",
  "sparkles",
];

/** Slayd sarlavhasi uchun, mos so'z topilmaganda. */
const LAYOUT_ICONS = {
  cover: "sparkles",
  agenda: "list-checks",
  split: "book-open",
  cards: "puzzle",
  stats: "chart-column",
  process: "settings",
  comparison: "scale",
  conclusion: "flag",
};

export const getIconComponent = (name) => ICONS[name]?.[0] || null;
export const getIconLabel = (name) => ICONS[name]?.[1] || "";

function normalizeText(text) {
  return ` ${String(text || "")
    .toLowerCase()
    .replace(/[‘’ʻʼ`]/g, "'")
    .replace(/[^\p{L}\p{N}']+/gu, " ")} `;
}

/** Matnda eng oldin uchragan (tenglikda uzunroq) so'z boshi bo'yicha ikonka nomi (`used` dagilardan tashqari). */
export function findIconByText(text, used = new Set()) {
  const haystack = normalizeText(text);
  let best = null;
  for (const [name, [, , words]] of Object.entries(ICONS)) {
    if (used.has(name)) continue;
    for (const word of words) {
      const at = haystack.indexOf(` ${word}`);
      if (at < 0) continue;
      if (
        !best ||
        at < best.at ||
        (at === best.at && word.length > best.length)
      ) {
        best = { name, at, length: word.length };
      }
    }
  }
  return best?.name || null;
}

/**
 * Karta, bosqich, ko'rsatkich yoki ustunlar ikonkalari. Tanlangani o'zicha qoladi, topilgani esa
 * shu slaydda takrorlanmaydi.
 */
export function resolveItemIcons(items, slideIcon) {
  const used = new Set([slideIcon, ...items.map((item) => item.icon)]);
  return items.map((item) => {
    if (item.icon === NO_ICON) return null;
    if (ICONS[item.icon]) return item.icon;
    const name =
      findIconByText(item.title || item.label, used) ||
      findIconByText(item.desc, used) ||
      NEUTRAL.find((n) => !used.has(n)) ||
      NEUTRAL[0];
    used.add(name);
    return name;
  });
}

/** Slaydning o'z ikonkasi (sarlavha bloki, muqova). */
export function resolveSlideIcon(slide) {
  if (slide.icon === NO_ICON) return null;
  if (ICONS[slide.icon]) return slide.icon;
  const fixed = slide.layout === "agenda" || slide.layout === "conclusion";
  return (
    (!fixed && findIconByText(slide.title)) ||
    LAYOUT_ICONS[slide.layout] ||
    NEUTRAL[0]
  );
}
