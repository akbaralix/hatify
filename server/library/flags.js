import crypto from "node:crypto";
import { makeQuiz, seededRandom } from "./core.js";

/**
 * "Davlatlar bayroqlari": BMTning 193 a'zosi, Vatikan va Falastin — jami 195 davlat.
 * Hamma savol bazada bitta viktorinada turadi, har o'yin boshlanganda ulardan DRAW_COUNT tasi
 * tasodifiy olinadi (utils/quizSnapshot.js). Rasmlar: public/flags/.
 */
const DRAW_COUNT = 20;
const QUESTION_TEXT = "Bu qaysi davlatning bayrog'i?";

/** Xato variantlar shu qit'adan olinadi — javobni taxmin qilish oson bo'lmaydi. */
const REGIONS = {
  Osiyo: `uz O'zbekiston, kz Qozog'iston, kg Qirg'iziston, tj Tojikiston, tm Turkmaniston, af Afg'oniston,
    az Ozarbayjon, am Armaniston, ge Gruziya, tr Turkiya, ir Eron, iq Iroq, sy Suriya, lb Livan, il Isroil,
    ps Falastin, jo Iordaniya, sa Saudiya Arabistoni, ye Yaman, om Ummon, ae Birlashgan Arab Amirliklari,
    qa Qatar, bh Bahrayn, kw Quvayt, cy Kipr, pk Pokiston, in Hindiston, np Nepal, bt Butan, bd Bangladesh,
    lk Shri-Lanka, mv Maldiv orollari, cn Xitoy, mn Mongoliya, kp Shimoliy Koreya, kr Janubiy Koreya,
    jp Yaponiya, vn Vyetnam, la Laos, kh Kambodja, th Tailand, mm Myanma, my Malayziya, sg Singapur,
    id Indoneziya, bn Bruney, ph Filippin, tl Sharqiy Timor`,
  Yevropa: `ru Rossiya, ua Ukraina, by Belarus, md Moldova, ro Ruminiya, bg Bolgariya, gr Gretsiya, al Albaniya,
    mk Shimoliy Makedoniya, rs Serbiya, me Chernogoriya, ba Bosniya va Gersegovina, hr Xorvatiya, si Sloveniya,
    hu Vengriya, sk Slovakiya, cz Chexiya, pl Polsha, lt Litva, lv Latviya, ee Estoniya, fi Finlandiya,
    se Shvetsiya, no Norvegiya, dk Daniya, is Islandiya, gb Buyuk Britaniya, ie Irlandiya, nl Niderlandiya,
    be Belgiya, lu Lyuksemburg, fr Fransiya, mc Monako, ch Shveysariya, li Lixtenshteyn, at Avstriya,
    de Germaniya, it Italiya, sm San-Marino, va Vatikan, mt Malta, es Ispaniya, pt Portugaliya, ad Andorra`,
  Afrika: `eg Misr, ly Liviya, tn Tunis, dz Jazoir, ma Marokash, mr Mavritaniya, ml Mali, ne Niger, td Chad,
    sd Sudan, ss Janubiy Sudan, er Eritreya, et Efiopiya, dj Jibuti, so Somali, ke Keniya, ug Uganda,
    rw Ruanda, bi Burundi, tz Tanzaniya, cd Kongo Demokratik Respublikasi, cg Kongo Respublikasi, ga Gabon,
    gq Ekvatorial Gvineya, cm Kamerun, cf Markaziy Afrika Respublikasi, ng Nigeriya, bj Benin, tg Togo,
    gh Gana, ci Kot-d'Ivuar, bf Burkina-Faso, lr Liberiya, sl Syerra-Leone, gn Gvineya, gw Gvineya-Bisau,
    sn Senegal, gm Gambiya, cv Kabo-Verde, st San-Tome va Prinsipi, ao Angola, zm Zambiya, mw Malavi,
    mz Mozambik, zw Zimbabve, bw Botsvana, na Namibiya, za Janubiy Afrika Respublikasi, ls Lesoto, sz Esvatini,
    mg Madagaskar, km Komor orollari, mu Mavrikiy, sc Seyshel orollari`,
  Amerika: `us AQSH, ca Kanada, mx Meksika, gt Gvatemala, bz Beliz, sv Salvador, hn Gonduras, ni Nikaragua,
    cr Kosta-Rika, pa Panama, cu Kuba, jm Yamayka, ht Gaiti, do Dominikana Respublikasi, bs Bagama orollari,
    bb Barbados, tt Trinidad va Tobago, gd Grenada, lc Sent-Lyusiya, vc Sent-Vinsent va Grenadin,
    ag Antigua va Barbuda, dm Dominika, kn Sent-Kits va Nevis, co Kolumbiya, ve Venesuela, gy Gayana,
    sr Surinam, ec Ekvador, pe Peru, bo Boliviya, br Braziliya, py Paragvay, uy Urugvay, ar Argentina, cl Chili`,
  Okeaniya: `au Avstraliya, nz Yangi Zelandiya, pg Papua — Yangi Gvineya, fj Fiji, sb Solomon orollari, vu Vanuatu,
    ws Samoa, to Tonga, tv Tuvalu, ki Kiribati, nr Nauru, pw Palau, fm Mikroneziya, mh Marshall orollari`,
};

/** Bayrog'i deyarli bir xil davlatlar bitta savolda birga chiqmaydi. */
const LOOKALIKES = ["nl lu", "au nz", "ml gn", "sn ml", "ro md", "si sk", "ru si", "ru sk", "ve co", "ec co", "ve ec",
  "sv ni", "hn ni", "sv hn", "qa bh"];

export const COUNTRIES = Object.entries(REGIONS).flatMap(([region, list]) =>
  list.split(",").map((item) => {
    const [, code, name] = /^\s*([a-z]{2})\s+(.+?)\s*$/s.exec(item);
    return { code, name, region };
  }),
);

/** Fayl nomida davlat kodi yo'q: rasm manzilidan javobni bilib bo'lmasin. */
export const flagImage = (code) =>
  `/flags/${crypto.createHash("sha256").update(`hatify-flag:${code}`).digest("hex").slice(0, 12)}.webp`;

const alike = (a, b) => LOOKALIKES.some((pair) => pair === `${a} ${b}` || pair === `${b} ${a}`);

/** Muharrirda bayroq tanlash uchun ro'yxat (scripts/buildFlagList.mjs uni frontendga yozadi). */
export const flagList = () =>
  COUNTRIES.map(({ code, name, region }) => ({
    image: flagImage(code),
    name,
    region,
    alike: COUNTRIES.filter((c) => alike(code, c.code)).map((c) => c.name),
  }));

export function flagQuizzes() {
  const r = seededRandom("hatify-flags");
  const questions = COUNTRIES.map(({ code, name, region }) => {
    const wrongs = [];
    for (const other of r.shuffle(COUNTRIES.filter((c) => c.region === region && c.code !== code))) {
      if (wrongs.length === 3) break;
      if (![code, ...wrongs.map((w) => w.code)].some((c) => alike(c, other.code))) wrongs.push(other);
    }
    const options = r.shuffle([name, ...wrongs.map((w) => w.name)]);
    return {
      type: "quiz",
      text: QUESTION_TEXT,
      image: flagImage(code),
      options,
      correctIndex: options.indexOf(name),
      timeLimit: 20,
      points: 100,
      explanation: `${name} — ${region}.`,
    };
  });
  const quiz = makeQuiz({
    subject: "Geografiya",
    level: "maktab",
    title: "Davlatlar bayroqlari",
    description: `Dunyodagi ${COUNTRIES.length} ta davlat bayrog'i.`,
    questions,
    draw: DRAW_COUNT,
  });
  const library = { ...quiz.library, alsoLevel: "institut", icon: "flag" };
  return [{ ...quiz, library }];
}
