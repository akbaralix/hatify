import { Link } from "react-router-dom";
import {
  TbArrowRight,
  TbBackpack,
  TbBolt,
  TbCheck,
  TbChristmasTree,
  TbClock,
  TbDeviceMobile,
  TbFileTypePdf,
  TbFileUpload,
  TbGift,
  TbLibrary,
  TbMicrophone,
  TbPlus,
  TbPresentation,
  TbReportAnalytics,
  TbSchool,
  TbSparkles,
  TbSquareCheck,
  TbTrophy,
  TbUsers,
  TbWheel,
  TbX,
} from "react-icons/tb";
import { NEW_YEAR_ACTIVE } from "../../season/newYear.js";
import { useNewYearCountdown } from "../../components/NewYear/NewYearDecor.jsx";
import TutorAvatar from "../oyinlar/aiTutor/avatar/TutorAvatar.jsx";
import JoinForm from "./JoinForm.jsx";
import { LandingFooter, LandingHeader } from "./LandingShell.jsx";
import LiveLeaderboard from "./LiveLeaderboard.jsx";
import TutorLessonMock from "./TutorLessonMock.jsx";
import "./landing.css";
import "./home.css";
import artOylayotgan from "../../assets/images/illustrations/stickers/oylayotgan.webp";
import artKubok from "../../assets/images/illustrations/stickers/kubok.webp";
import artFaolSinf from "../../assets/images/illustrations/outcomes/faol-sinf.webp";
import artAiVaqt from "../../assets/images/illustrations/outcomes/ai-vaqt.webp";
import artNatijalar from "../../assets/images/illustrations/outcomes/natijalar.webp";
import artXpReyting from "../../assets/images/illustrations/outcomes/xp-reyting.webp";
import artHammasiBirda from "../../assets/images/illustrations/outcomes/hammasi-birda.webp";

/* ==========================================================================
   Ma'lumotlar
   ========================================================================== */

const FACTS = [
  { Icon: TbBolt, tile: "violet", value: "7 xil", label: "o'yin va dars vositasi" },
  { Icon: TbDeviceMobile, tile: "blue", value: "PIN-kod", label: "bilan ro'yxatdan o'tmasdan qo'shilish" },
  { Icon: TbSparkles, tile: "pink", value: "AI", label: "savol tuzadi va ovozli dars o'tadi" },
  { Icon: TbGift, tile: "green", value: "Bepul", label: "boshlash, karta shart emas" },
];

const OUTCOMES = [
  {
    art: artFaolSinf,
    title: "Har bir o'quvchi darsda faol qatnashadi",
    text: "Savol ekranda, javob telefonda. Jim o'tirganlar ham bellashuvga qo'shiladi.",
  },
  {
    art: artAiVaqt,
    title: "Dars tayyorlashga ketadigan vaqt qisqaradi",
    text: "Mavzuni yozing, AI savollar va javob variantlarini o'zi tayyorlaydi.",
  },
  {
    art: artNatijalar,
    title: "Kim nimani tushunmaganini darhol ko'rasiz",
    text: "Har bir savol bo'yicha natijalar real vaqtda chiqadi.",
  },
  {
    art: artXpReyting,
    title: "O'quvchilar yana o'ynashni xohlaydi",
    text: "XP, darajalar va peshqadamlar jadvali qiziqishni saqlaydi.",
  },
  {
    art: artHammasiBirda,
    title: "Hammasi bitta joyda",
    text: "Viktorina, baraban, slaydlar, AI ustoz va kutubxona: boshqa ilova kerak emas.",
  },
];

const AUDIENCES = [
  {
    Icon: TbSchool,
    tone: "violet",
    tag: "O'qituvchilarga",
    title: "Darsni kamroq tayyorlang, ko'proq o'rgating",
    points: [
      "Viktorina, baraban va slaydlar bitta joyda",
      "AI bilan savollarni bir necha soniyada tuzish",
      "Kim qanday javob berganini real vaqtda ko'rish",
      "Sinfda ovozli dars o'tib, talabalarni baholaydigan AI ustoz",
      "Ommaviy kutubxonadagi tayyor viktorinalar",
    ],
    cta: { to: "/oqituvchilar", label: "O'qituvchilar uchun batafsil" },
  },
  {
    Icon: TbBackpack,
    tone: "green",
    tag: "O'quvchilarga",
    title: "Bilimingizni sinang va reytingda ko'tariling",
    points: [
      "PIN-kod bilan qo'shilish, ro'yxatdan o'tish shart emas",
      "Istalgan telefon yoki kompyuterdan ishlaydi",
      "Har bir to'g'ri javob uchun XP, darajalar va reytingda o'rin",
    ],
    cta: { to: "/oquvchilar", label: "O'quvchilar uchun batafsil" },
  },
];

const STEPS = [
  {
    Icon: TbPlus,
    tone: "violet",
    title: "Yarating",
    text: "Viktorinani o'zingiz tuzing, AI'dan yordam oling yoki kutubxonadan tanlang.",
  },
  {
    Icon: TbUsers,
    tone: "blue",
    title: "Kodni ulashing",
    text: "O'yinni boshlang, ekranda PIN-kod chiqadi. O'quvchilar uni telefonida kiritadi.",
  },
  {
    Icon: TbTrophy,
    tone: "orange",
    title: "Jonli o'ynang",
    text: "Savollar birma-bir chiqadi, ballar hisoblanadi va g'oliblar e'lon qilinadi.",
  },
];

const FAQ = [
  {
    q: "Hatify pullikmi?",
    a: "Yo'q, ro'yxatdan o'tish va asosiy imkoniyatlardan foydalanish bepul. Boshlash uchun bank kartasi kerak emas.",
  },
  {
    q: "O'quvchilar ro'yxatdan o'tishi kerakmi?",
    a: "Shart emas. O'quvchi o'qituvchi bergan PIN-kodni kiritadi, ismini yozadi va darhol o'yinga qo'shiladi.",
  },
  {
    q: "Qanday qurilmalarda ishlaydi?",
    a: "Brauzeri bor har qanday telefon, planshet yoki kompyuterda. Ilova o'rnatish shart emas.",
  },
  {
    q: "AI savollarni qanday tuzadi?",
    a: "Mavzu va savollar sonini kiritasiz, AI savollar hamda javob variantlarini tayyorlaydi. Natijani o'zingiz tahrirlab, keyin saqlaysiz.",
  },
  {
    q: "Hatify AI Tutor nima?",
    a: "O'qituvchi dars paytida sinf uchun yoqib qo'yadigan AI ustoz. Siz PDF yoki PowerPoint dars materialini yuklaysiz, AI uni tahlil qilib dars rejasini tuzadi. Darsda AI ustoz mavzuni o'zbek, rus yoki ingliz tilida butun sinfga ovozda tushuntiradi, talabalar istalgan payt savol berishi mumkin. Oxirida 3–4 talaba bilan savol-javob o'tkazadi va har biriga alohida baho qo'yadi, hisobot esa sizga chiqadi. Buning uchun o'qituvchiga Hatify akkaunti, sinfga karnay va mikrofon kerak.",
  },
  {
    q: "Tayyor viktorinalar bormi?",
    a: "Ha. Ommaviy kutubxonada boshqa o'qituvchilar ulashgan viktorinalar bor, ulardan to'g'ridan-to'g'ri foydalanishingiz mumkin.",
  },
];

/* ==========================================================================
   Hero
   ========================================================================== */

/** Yangi yil mavsumida "o'quvchi qo'shildi" kartochkasi o'rnida chiqadigan sanoq. */
function NewYearFloat() {
  const { year, done, days, hours, minutes, seconds, pad2 } = useNewYearCountdown();
  return (
    <div className="landing-float landing-float--players">
      <span className="landing-tile landing-tile--red landing-tile--sm">
        <TbGift />
      </span>
      {done ? (
        <span className="ny-countdown">
          <span className="ny-countdown-label">Hatify jamoasidan</span>
          <span className="ny-countdown-value">{year}-yil muborak! 🎉</span>
        </span>
      ) : (
        <span className="ny-countdown">
          <span className="ny-countdown-label">{year}-yilgacha</span>
          <span className="ny-countdown-value">
            {days} kun · {pad2(hours)}:{pad2(minutes)}:{pad2(seconds)}
          </span>
        </span>
      )}
    </div>
  );
}

/** Mavsumiy hero belgisi: dekabrda "yilni boshlang", yanvarda tabrik. */
function NewYearBadge() {
  const { year, done } = useNewYearCountdown();
  return (
    <span className="lh-badge">
      <TbChristmasTree className="ny-badge-icon" aria-hidden="true" />
      {done
        ? `${year}-yil muborak — bilim bilan boshlang!`
        : `${year}-yilni bilim bilan boshlang`}
    </span>
  );
}

/** Hero ostidagi katta "ekran": chapda o'qituvchi ekrani, o'ngda o'quvchi telefoni. */
function HeroStage() {
  const options = [
    { text: "40", color: "green", correct: true },
    { text: "45", color: "blue" },
    { text: "35", color: "orange" },
    { text: "48", color: "red" },
  ];
  const leaders = [
    { name: "Malika", xp: "1 240" },
    { name: "Jasur", xp: "1 180" },
    { name: "Dilnoza", xp: "990" },
  ];

  return (
    <div className="lh-stage-wrap" aria-hidden="true">
      <div className="lh-stage-glow" />
      <div className="lh-stage">
        <div className="lh-stage-bar">
          <span className="lh-dots">
            <i />
            <i />
            <i />
          </span>
          <span className="lh-stage-url">hatify.uz/quiz/host</span>
          <span className="lh-stage-live">
            <span className="landing-live-dot" /> Jonli
          </span>
        </div>

        <div className="lh-stage-body">
          <div className="lh-stage-main">
            <div className="lh-stage-meta">
              <span>Savol 3 / 10 · Matematika</span>
              <span className="lh-stage-timer">
                <TbClock /> 12
              </span>
            </div>
            <p className="lh-stage-q">5 × 8 nechaga teng?</p>
            <div className="lh-stage-options">
              {options.map((o) => (
                <div
                  key={o.text}
                  className={`landing-option landing-option--${o.color} ${o.correct ? "is-correct" : ""}`}
                >
                  <span>{o.text}</span>
                  {o.correct && <TbCheck />}
                </div>
              ))}
            </div>
            <div className="lh-stage-progress">
              <span style={{ width: "72%" }} />
            </div>
            <p className="lh-stage-answered">28 o'quvchidan 21 tasi javob berdi</p>
          </div>

          <div className="lh-stage-side">
            <p className="lh-stage-side-title">
              PIN-kod
            </p>
            <div className="lh-stage-pin">
              <span>PIN</span>
              <strong>482 913</strong>
            </div>
            <p className="lh-stage-side-title">
              <TbTrophy /> Peshqadamlar
            </p>
            {leaders.map((l, i) => (
              <div key={l.name} className="lh-stage-row">
                <span className={`landing-board-rank rank-${i + 1}`}>{i + 1}</span>
                <span className="lh-stage-name">{l.name}</span>
                <span className="lh-stage-xp">{l.xp}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="lh-phone">
        <div className="lh-phone-notch" />
        <p className="lh-phone-label">Javobingiz</p>
        <div className="lh-phone-grid">
          <span className="landing-option--green is-picked">40</span>
          <span className="landing-option--blue">45</span>
          <span className="landing-option--orange">35</span>
          <span className="landing-option--red">48</span>
        </div>
        <p className="lh-phone-ok">
          <TbCheck /> To'g'ri! +120 XP
        </p>
      </div>

      <div className="landing-float landing-float--xp lh-float-xp">
        <span className="landing-tile landing-tile--orange landing-tile--sm">
          <TbTrophy />
        </span>
        +120 XP
      </div>
      {NEW_YEAR_ACTIVE ? (
        <NewYearFloat />
      ) : (
        <div className="landing-float landing-float--players lh-float-players">
          <span className="landing-tile landing-tile--green landing-tile--sm">
            <TbBackpack />
          </span>
          28 o'quvchi qo'shildi
        </div>
      )}
    </div>
  );
}

function Hero() {
  return (
    <section className="lh-hero">
      <div className="lh-hero-bg" aria-hidden="true" />
      <div className="landing-container lh-hero-inner">
        {NEW_YEAR_ACTIVE ? (
          <NewYearBadge />
        ) : (
          <a href="#ai-tutor" className="lh-badge lh-badge--link">
            <span className="lh-badge-dot" aria-hidden="true" />
            <span>
              Yangi: Hatify AI Tutor
              <span className="lh-badge-more"> — sinf uchun AI ustoz</span>
            </span>
            <TbArrowRight aria-hidden="true" />
          </a>
        )}

        <h1 className="lh-title">
          Darsni jonli o'yinga
          aylantiring
        </h1>
        <p className="lh-lead">
          Viktorina, baraban va slaydlarni bir necha daqiqada tayyorlang. O'quvchilar
          telefonidan kod bilan qo'shiladi, bilimini sinaydi va reytingda bellashadi.
        </p>

        <div className="lh-actions">
          <Link to="/login" className="lh-btn lh-btn--primary">
            Bepul boshlash
            <TbArrowRight aria-hidden="true" />
          </Link>
          <a href="#natijalar" className="lh-btn lh-btn--ghost">
            Nimalar bor?
          </a>
        </div>

        <ul className="lh-micro">
          <li>
            <TbCheck aria-hidden="true" /> Ro'yxatdan o'tish bepul
          </li>
          <li>
            <TbCheck aria-hidden="true" /> Karta shart emas
          </li>
          <li>
            <TbCheck aria-hidden="true" /> Ilova o'rnatilmaydi
          </li>
        </ul>

        <div className="lh-join">
          <p>O'quvchimisiz? O'qituvchingiz bergan kodni kiriting:</p>
          <JoinForm />
        </div>
      </div>

      <div className="landing-container">
        <HeroStage />
      </div>
    </section>
  );
}

/* ==========================================================================
   Bo'limlar
   ========================================================================== */

function Head({ eyebrow, title, accent, text, center = true }) {
  return (
    <div className={`lh-head ${center ? "is-center" : ""}`}>
      {eyebrow && <span className="lh-eyebrow">{eyebrow}</span>}
      <h2>
        {title} {accent}
      </h2>
      {text && <p>{text}</p>}
    </div>
  );
}

function Facts() {
  return (
    <section className="lh-facts-sec">
      <div className="landing-container">
        <div className="lh-facts">
          {FACTS.map(({ Icon, tile, value, label }) => (
            <div key={value} className="lh-fact">
              <span className={`lh-fact-icon landing-tile--${tile}`} aria-hidden="true">
                <Icon />
              </span>
              <strong>{value}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Outcomes() {
  return (
    <section id="natijalar" className="lh-sec">
      <div className="landing-container">
        <Head
          eyebrow="Natijalar"
          title="Darsingizda nima"
          accent="o'zgaradi?"
          text="Hatify — bu shunchaki test emas. Bu o'quvchilarni darsga qaytaradigan o'yin."
        />
        <div className="lh-outcomes">
          {OUTCOMES.map((o, i) => (
            <article key={o.title} className={`lh-outcome lh-outcome--${i + 1}`}>
              <div className="lh-outcome-art" aria-hidden="true">
                <img src={o.art} alt="" loading="lazy" decoding="async" />
              </div>
              <div className="lh-outcome-body">
                <span className="lh-outcome-num">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3>{o.title}</h3>
                <p>{o.text}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ==========================================================================
   Hatify AI Tutor — yangi imkoniyat
   ========================================================================== */

const TUTOR_STEPS = [
  {
    Icon: TbFileUpload,
    tone: "violet",
    title: "Materialni yuklang",
    text: "PDF, PPTX yoki PPT: bitta darsga 5 tagacha fayl.",
  },
  {
    Icon: TbSparkles,
    tone: "pink",
    title: "AI dars rejasini tuzadi",
    text: "Asosiy mavzular, muhim tushunchalar, misol va savollar.",
  },
  {
    Icon: TbMicrophone,
    tone: "blue",
    title: "Darsda yoqing",
    text: "Ustoz butun sinfga tushuntiradi, talabalar istalgan payt savol beradi.",
  },
  {
    Icon: TbReportAnalytics,
    tone: "green",
    title: "Savol-javob va baholar",
    text: "3–4 talaba javob beradi, har biriga alohida baho va sizga hisobot.",
  },
];

function TutorSpotlight() {
  return (
    <section id="ai-tutor" className="lh-sec lh-tutor-sec">
      <div className="landing-container">
        <div className="lh-tutor">
          <div className="lh-tutor-text">
            <Head
              center={false}
              eyebrow={
                <>
                  <TbSparkles aria-hidden="true" /> Yangi · Hatify AI Tutor
                </>
              }
              title="Darsda sinfingiz uchun"
              accent={"yordamchi AI\u00a0ustoz"}
              text="PDF yoki PowerPoint faylni yuklang va darsda yoqib qo'ying — AI ustoz mavzuni butun sinfga ovozda tushuntiradi, real hayotdan misollar keltiradi va talabalar bilan savol-javob o'tkazadi."
            />
            <ol className="lh-tutor-steps">
              {TUTOR_STEPS.map(({ Icon, tone, title, text }) => (
                <li key={title} className={`lh-tutor-step lh-tone--${tone}`}>
                  <span className="lh-tutor-step-icon" aria-hidden="true">
                    <Icon />
                  </span>
                  <span className="lh-tutor-step-text">
                    <strong>{title}</strong>
                    <span>{text}</span>
                  </span>
                </li>
              ))}
            </ol>
            <div className="lh-tutor-actions">
              <Link to="/oyinlar/ai-tutor" className="lh-btn lh-btn--primary">
                AI Tutor'ni sinab ko'rish
                <TbArrowRight aria-hidden="true" />
              </Link>
              <Link to="/imkoniyatlar#ai-tutor" className="lh-link">
                Batafsil
                <TbArrowRight aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="lh-tutor-visual">
            <div className="lh-tutor-glow" aria-hidden="true" />
            <TutorLessonMock tone="dark" />
            <div className="landing-float lh-tutor-float lh-tutor-float--file" aria-hidden="true">
              <span className="landing-tile landing-tile--red landing-tile--sm">
                <TbFileTypePdf />
              </span>
              <span className="lh-tutor-float-text">
                <b>Biologiya 7-sinf.pdf</b>
                <small>Tahlil qilindi · 4 bo'lim</small>
              </span>
            </div>
            <div className="landing-float lh-tutor-float lh-tutor-float--score" aria-hidden="true">
              <span className="landing-tile landing-tile--orange landing-tile--sm">
                <TbTrophy />
              </span>
              Malika: 5 baho
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Bento kartalar ichidagi kichik "jonli" ko'rinishlar ---------- */

function VisQuiz() {
  return (
    <div className="lv-quiz">
      <span className="lv-quiz-q">Poytaxtimiz qaysi shahar?</span>
      <span className="lv-opt lv-opt--ok">Toshkent</span>
      <span className="lv-opt">Samarqand</span>
      <span className="lv-opt">Buxoro</span>
    </div>
  );
}

function VisAI() {
  return (
    <div className="lv-ai">
      <span className="lv-ai-prompt">
        <TbSparkles /> "Fotosintez, 5 ta savol"
      </span>
      <span className="lv-ai-line" style={{ "--w": "88%", "--d": "0s" }} />
      <span className="lv-ai-line" style={{ "--w": "64%", "--d": ".4s" }} />
      <span className="lv-ai-line" style={{ "--w": "76%", "--d": ".8s" }} />
    </div>
  );
}

function VisWheel() {
  return (
    <div className="lv-wheel">
      <span className="lv-wheel-disc" />
      <span className="lv-wheel-pin" />
    </div>
  );
}

function VisTF() {
  return (
    <div className="lv-tf">
      <span className="lv-tf-btn lv-tf-btn--yes">
        <TbCheck /> To'g'ri
      </span>
      <span className="lv-tf-btn lv-tf-btn--no">
        <TbX /> Noto'g'ri
      </span>
    </div>
  );
}

function VisSlides() {
  return (
    <div className="lv-slides">
      <span />
      <span />
      <span />
    </div>
  );
}

function VisXP() {
  return (
    <div className="lv-xp">
      <div className="lv-xp-top">
        <span>Daraja 7</span>
        <span>2 340 XP</span>
      </div>
      <div className="lv-xp-bar">
        <span />
      </div>
    </div>
  );
}

// Karta kengligi ekranga qarab 260–700px oralig'ida o'zgaradi: tartibni container query boshqaradi
function VisTutor() {
  return (
    <div className="lv-tutor">
      <div className="lv-tutor-row">
        <span className="lv-tutor-files">
          <span className="lv-tutor-file lv-tutor-file--pdf">
            <TbFileTypePdf /> PDF
          </span>
          <span className="lv-tutor-file lv-tutor-file--ppt">
            <TbPresentation /> PPTX
          </span>
        </span>
        <div className="lv-tutor-avatar">
          <TutorAvatar activity="idle" mood="happy" />
        </div>
        <span className="lv-tutor-say">
          <span className="lv-tutor-bars">
            {[0, 1, 2, 3, 4].map((i) => (
              <i key={i} style={{ "--i": i }} />
            ))}
          </span>
          <span className="lv-tutor-say-text">Aziz talabalar, darsni boshlaymiz!</span>
        </span>
      </div>
    </div>
  );
}

const BENTO = [
  {
    Icon: TbBolt,
    tone: "violet",
    size: "wide",
    title: "Jonli viktorina",
    text: "Savollarni ekranga chiqaring, o'quvchilar telefonidan javob beradi, natijalar shu zahoti ko'rinadi.",
    Vis: VisQuiz,
  },
  {
    Icon: TbSparkles,
    tone: "pink",
    title: "AI yordamida yaratish",
    text: "Mavzuni yozing, savollar soniyalarda tayyor.",
    Vis: VisAI,
  },
  {
    Icon: TbWheel,
    tone: "orange",
    title: "Aylanuvchi baraban",
    text: "O'quvchini tasodifiy tanlab, savol bering.",
    Vis: VisWheel,
  },
  {
    Icon: TbSquareCheck,
    tone: "green",
    title: "To'g'ri / Noto'g'ri",
    text: "Dars boshida takrorlash uchun tezkor bellashuv.",
    Vis: VisTF,
  },
  {
    Icon: TbPresentation,
    tone: "blue",
    title: "Slaydlar",
    text: "Taqdimot tayyorlang va PowerPoint'ga yuklab oling.",
    Vis: VisSlides,
  },
  {
    Icon: TbTrophy,
    tone: "gold",
    title: "Reyting va XP",
    text: "Har bir to'g'ri javob XP beradi. Peshqadamlar jadvali o'quvchilarni yana o'ynashga undaydi.",
    Vis: VisXP,
  },
  {
    Icon: TbMicrophone,
    tone: "purple",
    size: "wide-lg",
    badge: "Yangi",
    title: "Hatify AI Tutor",
    text: "PDF yoki slaydingizni yuklab, darsda yoqing: AI ustoz mavzuni sinfga ovozda tushuntiradi va talabalarni baholaydi.",
    Vis: VisTutor,
  },
];

function Bento() {
  return (
    <section id="imkoniyatlar" className="lh-sec lh-sec--soft">
      <div className="landing-container">
        <Head
          eyebrow="Imkoniyatlar"
          title="Qiziqarli dars uchun"
          accent="hamma narsa"
          text="Tayyorlash, o'tkazish va natijalarni kuzatish — bitta platformada."
        />
        <div className="lh-bento">
          {BENTO.map(({ Icon, tone, size, badge, title, text, Vis }) => (
            <article key={title} className={`lh-bcard lh-tone--${tone} ${size ? `is-${size}` : ""}`}>
              <div className="lh-bcard-vis" aria-hidden="true">
                <Vis />
              </div>
              <div className="lh-bcard-text">
                <span className="lh-bcard-icon" aria-hidden="true">
                  <Icon />
                </span>
                <h3>
                  {title}
                  {badge && <span className="lh-new">{badge}</span>}
                </h3>
                <p>{text}</p>
              </div>
            </article>
          ))}
        </div>
        <div className="lh-more">
          <Link to="/imkoniyatlar" className="lh-btn lh-btn--ghost">
            Barcha imkoniyatlar
            <TbArrowRight aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

function Audiences() {
  return (
    <section id="kimlar-uchun" className="lh-sec">
      <div className="landing-container">
        <Head eyebrow="Kimlar uchun" title="Sinfdagi har bir kishi uchun" accent="qulay" />
        <div className="lh-aud">
          {AUDIENCES.map(({ Icon, tone, tag, title, points, cta }) => (
            <article key={tag} className={`lh-aud-card lh-tone--${tone}`}>
              <span className="lh-aud-tag">
                <Icon aria-hidden="true" /> {tag}
              </span>
              <h3>{title}</h3>
              <ul>
                {points.map((p) => (
                  <li key={p}>
                    <span className="lh-check" aria-hidden="true">
                      <TbCheck />
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
              <Link to={cta.to} className="lh-link">
                {cta.label}
                <TbArrowRight aria-hidden="true" />
              </Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Steps() {
  return (
    <section id="qanday-ishlaydi" className="lh-sec">
      <div className="landing-container">
        <Head eyebrow="Qanday ishlaydi" title="Uch qadamda" accent="birinchi o'yin" />
        <ol className="lh-steps">
          {STEPS.map(({ Icon, tone, title, text }, i) => (
            <li key={title} className={`lh-step lh-tone--${tone}`}>
              <span className="lh-step-icon" aria-hidden="true">
                <Icon />
                <b>{i + 1}</b>
              </span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section id="savollar" className="lh-sec lh-sec--soft">
      <div className="landing-container lh-faq-wrap">
        <div className="lh-faq-side">
          <img
            className="lh-faq-art"
            src={artOylayotgan}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
          />
          <Head
            center={false}
            eyebrow="Savollar"
            title="Ko'p so'raladigan"
            accent="savollar"
            text="Javob topa olmadingizmi? Pastdagi aloqa havolalari orqali yozing."
          />
        </div>
        <div className="lh-faq">
          {FAQ.map(({ q, a }, i) => (
            <details key={q} className="lh-faq-item" open={i === 0}>
              <summary>
                {q}
                <span className="lh-faq-plus" aria-hidden="true">
                  <TbPlus />
                </span>
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="lh-sec lh-final-sec">
      <div className="landing-container">
        <div className="lh-final">
          <div className="lh-final-glow" aria-hidden="true" />
          <img
            className="lh-final-art"
            src={artKubok}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
          />
          <span className="lh-eyebrow lh-eyebrow--dark">
            <TbLibrary aria-hidden="true" /> Bugunoq boshlang
          </span>
          <h2>
            Keyingi darsingizni unutilmas
            qiling
          </h2>
          <p>Ro'yxatdan o'tish bepul va bir daqiqadan kam vaqt oladi.</p>
          <div className="lh-final-actions">
            <Link to="/login" className="lh-btn lh-btn--white">
              Bepul boshlash
              <TbArrowRight aria-hidden="true" />
            </Link>
            <JoinForm variant="cta" />
          </div>
        </div>
      </div>
    </section>
  );
}

function Landing() {
  return (
    <div className="landing lh">
      <LandingHeader />
      <Hero />
      <Facts />
      <Outcomes />
      <TutorSpotlight />
      <Bento />
      <Audiences />
      <LiveLeaderboard soft />
      <Steps />
      <Faq />
      <FinalCta />
      <LandingFooter />
    </div>
  );
}

export default Landing;
