import { Link } from "react-router-dom";
import {
  TbArrowRight,
  TbBolt,
  TbBooks,
  TbDeviceMobile,
  TbFileText,
  TbFlame,
  TbMicrophone,
  TbMoon,
  TbMoodSmile,
  TbPresentation,
  TbRefresh,
  TbSparkles,
  TbSquareCheck,
  TbTrophy,
  TbUserCircle,
  TbWheel,
} from "react-icons/tb";
import LandingShell, { PageHero, SectionHead } from "../LandingShell.jsx";
import { CardGrid, Showcase } from "./blocks.jsx";
import {
  AiMock,
  LeaderboardMock,
  LiveQuizMock,
  SlidesMock,
  SourceMock,
  TrueFalseMock,
  TutorMock,
  WheelMock,
} from "./mocks.jsx";
import "./landingPages.css";

const SHOWCASE = [
  {
    id: "jonli-viktorina",
    Icon: TbBolt,
    tile: "orange",
    eyebrow: "Hatify Live",
    title: "Jonli viktorina — butun sinf bitta o'yinda",
    text: "Savollar katta ekranda chiqadi, o'quvchilar esa telefonidan javob beradi. Kim qancha tez va to'g'ri javob bersa, shuncha ko'p ball oladi.",
    points: [
      "PIN-kod bilan bir zumda qo'shilish",
      "Har bir savol uchun vaqt chegarasi",
      "Kim javob berganini real vaqtda ko'rish",
      "Oddiy, To'g'ri/Noto'g'ri yoki aralash format",
    ],
    Mock: LiveQuizMock,
  },
  {
    id: "ai",
    Icon: TbSparkles,
    tile: "violet",
    eyebrow: "Sun'iy intellekt",
    title: "Mavzuni yozing — savollarni AI tuzadi",
    text: "Bir nechta so'z bilan mavzu va savollar sonini ko'rsating. AI javob variantlari va to'g'ri javobi bilan to'liq viktorina tayyorlaydi — siz faqat ko'zdan kechirasiz.",
    points: [
      "O'zbek tilida tabiiy savollar",
      "Har bir savolni tahrirlash yoki o'chirish mumkin",
      "Dars tayyorlash vaqtini soatlardan daqiqalarga qisqartiradi",
    ],
    Mock: AiMock,
  },
  {
    id: "slayddan",
    Icon: TbFileText,
    tile: "red",
    eyebrow: "Fayldan viktorina",
    title: "Slayd yoki PDF'dan viktorina",
    text: "Tayyor dars taqdimotingiz yoki darslik bobingiz bormi? PowerPoint (.pptx) yoki PDF faylni yuklang — AI uning mazmunidan savollar tuzib beradi.",
    points: [
      "PPTX va PDF fayllar qo'llab-quvvatlanadi",
      "PDF'dagi jadval va rasmlar ham hisobga olinadi",
      "Hatify'da yaratilgan slaydlardan ham savol tuzish",
    ],
    Mock: SourceMock,
  },
  {
    id: "ai-tutor",
    Icon: TbMicrophone,
    tile: "violet",
    eyebrow: "Hatify AI Tutor",
    badge: "Yangi",
    title: "Darsda sinf uchun AI\u00a0ustoz",
    text: "Dars materialini — PDF yoki PowerPoint faylni — yuklang, AI uni tahlil qilib dars rejasini tuzadi. Darsda yoqib qo'ysangiz, AI ustoz mavzuni butun sinfga ovozda tushuntiradi, oxirida esa talabalar bilan savol-javob o'tkazadi.",
    points: [
      "PDF, PPTX va PPT fayllar: bitta darsga 5 tagacha",
      "O'zbek, rus yoki ingliz tilida, uch xil murakkablik darajasi",
      "Talabalar istalgan payt mikrofonga kelib, savol berishi mumkin",
      "Oxirida 3–4 talaba navbat bilan javob beradi, har biriga alohida baho",
      "Yakunda o'qituvchiga hisobot va keyingi darslar uchun tavsiyalar",
    ],
    link: { to: "/oyinlar/ai-tutor", label: "AI Tutor'ni sinab ko'rish" },
    Mock: TutorMock,
  },
  {
    id: "baraban",
    Icon: TbWheel,
    tile: "blue",
    eyebrow: "Aylanuvchi baraban",
    title: "Hech kim chetda qolmaydi",
    text: "O'quvchilar ismini barabanga kiriting va aylantiring. Tasodifiy tanlov adolatli va qiziqarli — har bir o'quvchi navbati kelishini kutib, darsga diqqat qiladi.",
    points: [
      "Ismlar ro'yxatini bir marta kiritib, qayta ishlatish",
      "Savol berish, navbat yoki guruhga bo'lish uchun qulay",
    ],
    Mock: WheelMock,
  },
  {
    id: "togri-notogri",
    Icon: TbSquareCheck,
    tile: "green",
    eyebrow: "To'g'ri / Noto'g'ri",
    title: "Tezkor takrorlash uchun ideal format",
    text: "Faqat ikki tugma — qaror tez qabul qilinadi. Dars boshida o'tgan mavzuni eslash yoki oxirida mustahkamlash uchun 3–5 daqiqalik bellashuv.",
    points: [
      "Kichik sinflar uchun ham juda oson",
      "AI bir zumda tasdiq-gaplar tuzib beradi",
    ],
    Mock: TrueFalseMock,
  },
  {
    id: "slaydlar",
    Icon: TbPresentation,
    tile: "pink",
    eyebrow: "Slaydlar",
    title: "AI bilan chiroyli taqdimot",
    text: "Mavzuni kiriting, slaydlar sonini va dizayn mavzusini tanlang — taqdimot tayyor. Uni to'liq ekranda namoyish qiling yoki PowerPoint faylida yuklab oling.",
    points: [
      "Bir nechta tayyor dizayn mavzulari",
      "Har bir slaydni tahrirlash mumkin",
      "PowerPoint (.pptx) formatida yuklab olish",
      "To'liq ekranli namoyish rejimi",
    ],
    Mock: SlidesMock,
  },
  {
    id: "reyting",
    Icon: TbTrophy,
    tile: "orange",
    eyebrow: "Reyting va XP",
    title: "O'quvchilarni yana o'ynashga undaydigan motivatsiya",
    text: "Har bir to'g'ri javob XP beradi. Peshqadamlar jadvali har savoldan keyin yangilanadi va kim necha pog'ona ko'tarilganini ko'rsatadi.",
    points: [
      "Ketma-ket to'g'ri javoblar uchun 🔥 seriya",
      "O'yin davomida emoji reaksiyalar",
      "Umumiy reyting va shaxsiy profil",
    ],
    link: { to: "/reytinglar", label: "Haqiqiy reytingni ko'rish" },
    Mock: LeaderboardMock,
  },
];

const EXTRAS = [
  {
    Icon: TbBooks,
    tile: "violet",
    title: "Ommaviy kutubxona",
    text: "Boshqa o'qituvchilar ulashgan tayyor viktorinalarni toping va bir bosishda o'yin boshlang.",
  },
  {
    Icon: TbUserCircle,
    tile: "green",
    title: "Avatar studiyasi",
    text: "O'quvchilar o'yinga kirishda o'z avatarini yaratadi — har bir ishtirokchi o'ziga xos.",
  },
  {
    Icon: TbRefresh,
    tile: "blue",
    title: "Uzilishdan keyin davom etish",
    text: "Internet uzilib qoldimi? Sahifani qayta oching — o'yin to'xtagan joyidan davom etadi.",
  },
  {
    Icon: TbDeviceMobile,
    tile: "orange",
    title: "Istalgan qurilmada",
    text: "Telefon, planshet yoki kompyuter — ilova o'rnatish shart emas, brauzerning o'zi yetarli.",
  },
  {
    Icon: TbFlame,
    tile: "red",
    title: "Seriya va reaksiyalar",
    text: "Ketma-ket to'g'ri javoblar 🔥 seriyasini, emoji reaksiyalar esa sinfda jonli muhit yaratadi.",
  },
  {
    Icon: TbMoon,
    tile: "violet",
    title: "Qorong'i rejim",
    text: "Kunduzi yorug', kechqurun qorong'i — ko'zni charchatmaydigan qulay interfeys.",
  },
  {
    Icon: TbMoodSmile,
    tile: "pink",
    title: "Oson kirish",
    text: "Google yoki Telegram orqali bir bosishda kiring — parol eslab qolish shart emas.",
  },
  {
    Icon: TbSquareCheck,
    tile: "green",
    title: "Aralash format",
    text: "Bitta viktorinada oddiy savollar va To'g'ri/Noto'g'ri savollarni birlashtiring.",
  },
];

export default function Imkoniyatlar() {
  return (
    <LandingShell>
      <PageHero
        badge="Barcha imkoniyatlar"
        BadgeIcon={TbSparkles}
        title="Qiziqarli dars uchun"
        accent="bitta platforma"
        lead="Viktorina, baraban, slaydlar, AI ustoz va reyting — hammasi bir joyda, o'zbek tilida. Quyida har bir vosita qanday ishlashini ko'ring."
      >
        <nav className="lp-jump" aria-label="Imkoniyatlar bo'yicha o'tish">
          {SHOWCASE.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              {s.eyebrow}
            </a>
          ))}
        </nav>
      </PageHero>

      <section className="landing-section lp-section-tight">
        <div className="landing-container">
          <Showcase items={SHOWCASE} />
        </div>
      </section>

      <section className="landing-section landing-section--soft">
        <div className="landing-container">
          <SectionHead
            eyebrow="Va yana"
            title="Kichik detallar — katta qulaylik"
            text="Kundalik darsni yanada silliq va qiziqarli qiladigan qo'shimcha imkoniyatlar."
          />
          <CardGrid items={EXTRAS} columns={4} />
          <div className="landing-more">
            <Link to="/ommaviy" className="landing-btn landing-btn--ghost">
              Ommaviy viktorinalarni ko'rish
              <TbArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </LandingShell>
  );
}
