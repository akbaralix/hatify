import { useEffect } from "react";

const SITE = "https://hatify-uz.web.app";

const DEFAULT = {
  title: "Hatify – Bilimingizni sinang, o‘yin orqali o‘rganing",
  description:
    "Hatify — bilim olishni qiziqarli o‘yinga aylantiruvchi ta’limiy platforma. Jonli viktorinalarda qatnashing, do‘stlaringiz bilan bellashing va reytingda yuqorilang!",
};

// Har bir sahifa uchun Google'da ko'rinadigan sarlavha va tavsif
const PAGES = {
  "/": {
    title: "Hatify – Jonli viktorina va ta’limiy o‘yinlar o‘zbek tilida",
    description:
      "O‘zbek tilida jonli viktorina yarating, o‘quvchilar va do‘stlar bilan onlayn bellashing. Matematika, ingliz tili, tarix va boshqa fanlar bo‘yicha bepul quiz platformasi.",
  },
  "/imkoniyatlar": {
    title: "Imkoniyatlar – jonli viktorina, AI ustoz, baraban va slaydlar | Hatify",
    description:
      "Hatify imkoniyatlari: jonli viktorina, AI yordamida savol tuzish, PowerPoint va PDF’dan viktorina, sinf uchun ovozli AI ustoz (Hatify AI Tutor), aylanuvchi baraban, To‘g‘ri/Noto‘g‘ri, AI slaydlar, XP va reyting.",
  },
  "/oqituvchilar": {
    title: "O‘qituvchilar uchun – darsni jonli o‘yinga aylantiring | Hatify",
    description:
      "Hatify o‘qituvchi vaqtini tejaydi: AI savollarni daqiqalarda tuzadi, butun sinf telefondan qatnashadi, natijalar real vaqtda ko‘rinadi. Bepul va o‘zbek tilida.",
  },
  "/oquvchilar": {
    title: "O‘quvchilar uchun – PIN bilan qo‘shiling va bellashing | Hatify",
    description:
      "PIN-kodni kiriting, avatar yarating va sinfdoshlaringiz bilan jonli viktorinada bellashing. XP to‘plang, reytingda ko‘tariling.",
  },
  "/nega-hatify": {
    title: "Nega Hatify? – o‘zbek sinfi uchun interaktiv dars platformasi",
    description:
      "Hatify’ning kuchli tomonlari: to‘liq o‘zbek tilida, AI har qadamda yordam beradi, o‘quvchiga akkaunt kerak emas, hammasi bitta platformada va bepul boshlanadi.",
  },
  "/reytinglar": {
    title: "Reytinglar – eng ko‘p XP to‘plaganlar | Hatify",
    description:
      "Hatify peshqadamlari: jonli viktorinalarda eng ko‘p XP to‘plagan o‘quvchi va o‘qituvchilar reytingi. Ro‘yxatdan o‘ting va siz ham reytingga kiring!",
  },
  "/ommaviy": {
    title: "Ommaviy viktorinalar – Hatify",
    description:
      "Hatify’dagi ommaviy viktorinalar: tayyor quizlarni tanlang, jonli o‘yin boshlang yoki hozir davom etayotgan o‘yinga qo‘shiling.",
  },
  "/oyinlar/ai-tutor": {
    title: "Hatify AI Tutor – sinf uchun ovozli AI ustoz | Hatify",
    description:
      "PDF yoki PowerPoint dars materialini yuklang va darsda yoqing: AI ustoz mavzuni sinfga ovozda tushuntiradi, savol-javob o‘tkazib, talabalarni baholaydi.",
  },
  "/oyinlar/bomba": {
    title: "Bomba – jonli 3D savol-javob o‘yini | Hatify",
    description:
      "Bombani do‘stingizga oting! Kimda portlasa, savol o‘shanga: topsa qoladi, topolmasa chiqadi. Sinf uchun jonli 3D o‘yin.",
  },
  "/live": {
    title: "O‘yinga qo‘shilish – PIN kodni kiriting | Hatify",
    description:
      "Hatify jonli viktorinasiga qo‘shiling: o‘qituvchi bergan PIN kodni kiriting, avatar tanlang va bellashuvni boshlang.",
  },
  "/login": {
    title: "Kirish – Hatify",
    description:
      "Hatify’ga Google yoki Telegram orqali kiring va o‘z viktorinalaringizni yarating.",
  },
};

function setMeta(selector, attr, value) {
  const el = document.head.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}

export function usePageMeta(pathname) {
  useEffect(() => {
    const key = pathname.startsWith("/live")
      ? "/live"
      : pathname.startsWith("/oyinlar/ai-tutor")
        ? "/oyinlar/ai-tutor"
        : pathname;
    const page = PAGES[key] || DEFAULT;
    const url = SITE + (PAGES[key] ? key : pathname);

    document.title = page.title;
    setMeta('meta[name="description"]', "content", page.description);
    setMeta('link[rel="canonical"]', "href", url);
    setMeta('meta[property="og:title"]', "content", page.title);
    setMeta('meta[property="og:description"]', "content", page.description);
    setMeta('meta[property="og:url"]', "content", url);
  }, [pathname]);
}
