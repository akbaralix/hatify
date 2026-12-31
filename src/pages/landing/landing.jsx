import { Link } from "react-router-dom";
import {
  TbArrowRight,
  TbBackpack,
  TbBolt,
  TbCheck,
  TbChristmasTree,
  TbClock,
  TbFileTypePdf,
  TbFileUpload,
  TbGift,
  TbMicrophone,
  TbPlus,
  TbPresentation,
  TbReportAnalytics,
  TbSchool,
  TbSparkles,
  TbTrophy,
  TbWheel,
} from "react-icons/tb";
import { NEW_YEAR_ACTIVE } from "../../season/newYear.js";
import { useNewYearCountdown } from "../../components/NewYear/NewYearDecor.jsx";
import JoinForm from "./JoinForm.jsx";
import { LandingFooter, LandingHeader } from "./LandingShell.jsx";
import TutorLessonMock from "./TutorLessonMock.jsx";
import "./landing.css";
import "./home.css";
import { STICKERS } from "../../components/Sticker/stickers.js";

/* ==========================================================================
   Ma'lumotlar
   ========================================================================== */

/** Har qadamda kim nima qilishi alohida ko'rsatiladi: ustoz va o'quvchi o'z ishini darhol topadi. */
const STEPS = [
  {
    art: STICKERS.stepCreate,
    who: "O'qituvchi",
    tone: "violet",
    title: "Viktorina tayyorlaydi",
    text: "Savollarni o'zi yozadi, AI'ga tuzdiradi yoki kutubxonadan tayyorini oladi.",
  },
  {
    art: STICKERS.enterPin,
    who: "O'quvchilar",
    tone: "green",
    title: "Kod bilan qo'shiladi",
    text: "Ekrandagi PIN-kodni telefonida kiritadi va ismini yozadi. Akkaunt kerak emas.",
  },
  {
    art: STICKERS.stepResult,
    who: "Butun sinf",
    tone: "orange",
    title: "Birga o'ynaydi",
    text: "Hamma telefonidan javob beradi. Oxirida g'oliblar va har bir savol natijasi chiqadi.",
  },
];

const AUDIENCES = [
  {
    Icon: TbSchool,
    tone: "violet",
    tag: "O'qituvchilarga",
    title: "Tayyorgarlik kamayadi, butun sinf qatnashadi",
    points: [
      "Savollarni mavzu, slayd yoki PDF asosida AI tuzadi, siz tekshirasiz",
      "Jim o'tiradigan o'quvchi ham o'z telefonidan javob beradi",
      "Qaysi savol qiyin bo'lganini shu darsning o'zida ko'rasiz",
      "Boshqa o'qituvchilar ulashgan tayyor viktorinalar bor",
    ],
    cta: { to: "/oqituvchilar", label: "O'qituvchilar uchun batafsil" },
  },
  {
    Icon: TbBackpack,
    tone: "green",
    tag: "O'quvchilarga",
    title: "Dars o'yindek o'tadi, bilim esa qoladi",
    points: [
      "Kod va ism yetarli, hech narsa o'rnatilmaydi",
      "Har qanday telefon, planshet yoki kompyuterda ishlaydi",
      "To'g'ri va tez javob ko'proq ball beradi",
      "Akkaunt ochsangiz, XP saqlanadi va umumiy reytingga kirasiz",
    ],
    cta: { to: "/oquvchilar", label: "O'quvchilar uchun batafsil" },
  },
];

const FAQ = [
  {
    q: "Hatify pullikmi?",
    a: "Viktorina yaratish (10 tagacha), jonli o'yin va baraban bepul, bank kartasi ham so'ralmaydi. AI bilan savol va slayd tuzish hamda AI Tutor'ning bepul limiti bor. Ko'proq kerak bo'lsa, Pro tarif bu limitlarni oshiradi.",
  },
  {
    q: "O'quvchilar ro'yxatdan o'tishi kerakmi?",
    a: "Yo'q. O'quvchi ekrandagi PIN-kodni kiritadi, ismini yozadi va darhol o'yinga qo'shiladi.",
  },
  {
    q: "Sinfda proyektor bo'lishi shartmi?",
    a: "Savollarni katta ekranga chiqarish qulay, lekin shart emas: ular o'quvchilarning telefonida ham ko'rinadi.",
  },
  {
    q: "Qanday qurilmalarda ishlaydi?",
    a: "Brauzeri bor har qanday telefon, planshet yoki kompyuterda. Ilova o'rnatish shart emas.",
  },
  {
    q: "AI tuzgan savollarni o'zgartirsa bo'ladimi?",
    a: "Ha. Har bir savol, variant va to'g'ri javobni o'yindan oldin tahrirlaysiz. AI ham xato qilishi mumkin, shuning uchun savollarni ko'zdan kechirib chiqishni maslahat beramiz.",
  },
  {
    q: "AI Tutor uchun sinfda nima kerak?",
    a: "O'qituvchining Hatify akkaunti, karnay va mikrofon. O'quvchilarga akkaunt kerak emas. Dars o'zbek, rus yoki ingliz tilida o'tadi, baholar va hisobot faqat o'qituvchiga ko'rinadi.",
  },
];

/* ==========================================================================
   Hero
   ========================================================================== */

/** Yangi yil mavsumida "o'quvchi qo'shildi" kartochkasi o'rnida chiqadigan sanoq. */
function NewYearFloat() {
  const { year, done, days, hours, minutes, seconds, pad2 } =
    useNewYearCountdown();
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

/** Hero ostidagi namuna: chapda o'qituvchi ekrani, o'ngda (telefonda pastda) o'quvchi telefoni. */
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
      <div className="lh-stage">
        <div className="lh-stage-bar">
          <span className="lh-stage-label">
            <TbSchool /> O'qituvchi ekrani
          </span>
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
              <span style={{ width: "75%" }} />
            </div>
            <p className="lh-stage-answered">
              28 o'quvchidan 21 tasi javob berdi
            </p>
          </div>

          <div className="lh-stage-side">
            <div className="lh-stage-pin">
              <span>PIN-kod</span>
              <strong>482 913</strong>
            </div>
            <p className="lh-stage-side-title">
              <TbTrophy /> Peshqadamlar
            </p>
            {leaders.map((l, i) => (
              <div key={l.name} className="lh-stage-row">
                <span className={`landing-board-rank rank-${i + 1}`}>
                  {i + 1}
                </span>
                <span className="lh-stage-name">{l.name}</span>
                <span className="lh-stage-xp">{l.xp}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="lh-phone">
        <div className="lh-phone-notch" />
        <p className="lh-phone-label">O'quvchi telefoni</p>
        <div className="lh-phone-grid">
          {options.map((o) => (
            <span
              key={o.text}
              className={`landing-option--${o.color} ${o.correct ? "is-picked" : ""}`.trim()}
            >
              {o.text}
            </span>
          ))}
        </div>
        <p className="lh-phone-ok">
          <TbCheck /> To'g'ri! +120 XP
        </p>
      </div>

      {NEW_YEAR_ACTIVE && <NewYearFloat />}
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
              <span className="lh-badge-more">, sinf uchun AI ustoz</span>
            </span>
            <TbArrowRight aria-hidden="true" />
          </a>
        )}

        <h1 className="lh-title">Darsni jonli o'yinga aylantiring</h1>
        <p className="lh-lead">
          O'qituvchi savolni ekranga chiqaradi, o'quvchilar telefonidan javob
          beradi. Natija shu zahoti ko'rinadi.
        </p>

        {/* Ikki yo'l: tashrif buyuruvchi o'zini darhol topsin */}
        <div className="lh-ways">
          <section className="lh-way" aria-labelledby="lh-way-teacher">
            <h2 id="lh-way-teacher">
              <TbSchool aria-hidden="true" /> O'qituvchiman
            </h2>
            <p>Viktorina tuzing va sinfingiz bilan o'ynang.</p>
            <Link to="/login" className="lh-btn lh-btn--primary">
              Bepul boshlash
              <TbArrowRight aria-hidden="true" />
            </Link>
          </section>
          <section className="lh-way" aria-labelledby="lh-way-student">
            <h2 id="lh-way-student">
              <TbBackpack aria-hidden="true" /> O'quvchiman
            </h2>
            <p>O'qituvchingiz bergan kodni kiriting.</p>
            <JoinForm />
          </section>
        </div>

        <ul className="lh-micro">
          <li>
            <TbCheck aria-hidden="true" /> Boshlash bepul
          </li>
          <li>
            <TbCheck aria-hidden="true" /> Ilova o'rnatilmaydi
          </li>
          <li>
            <TbCheck aria-hidden="true" /> O'quvchiga akkaunt kerak emas
          </li>
        </ul>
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

function Steps() {
  return (
    <section id="qanday-ishlaydi" className="lh-sec">
      <div className="landing-container">
        <Head
          title="Hatify qanday ishlaydi?"
          text="Birinchi o'yingacha uch qadam."
        />
        <ol className="lh-steps">
          {STEPS.map(({ art, who, tone, title, text }, i) => (
            <li key={title} className={`lh-step lh-tone--${tone}`}>
              <div className="lh-step-art" aria-hidden="true">
                <img src={art} alt="" loading="lazy" decoding="async" />
              </div>
              <div className="lh-step-body">
                <p className="lh-step-who">
                  <b>{i + 1}</b> {who}
                </p>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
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
    text: "Ustoz butun sinfga tushuntiradi, o'quvchilar istalgan payt savol beradi.",
  },
  {
    Icon: TbReportAnalytics,
    tone: "green",
    title: "Savol-javob va baholar",
    text: "3–4 o'quvchi javob beradi, har biriga alohida baho va sizga hisobot.",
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
              text="PDF yoki PowerPoint faylni yuklang va darsda yoqib qo'ying. AI ustoz mavzuni butun sinfga ovozda tushuntiradi, misollar keltiradi va o'quvchilar bilan savol-javob o'tkazadi."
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
            <div
              className="landing-float lh-tutor-float lh-tutor-float--file"
              aria-hidden="true"
            >
              <span className="landing-tile landing-tile--red landing-tile--sm">
                <TbFileTypePdf />
              </span>
              <span className="lh-tutor-float-text">
                <b>Biologiya 7-sinf.pdf</b>
                <small>Tahlil qilindi · 4 bo'lim</small>
              </span>
            </div>
            <div
              className="landing-float lh-tutor-float lh-tutor-float--score"
              aria-hidden="true"
            >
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

function VisSlides() {
  return (
    <div className="lv-slides">
      <span />
      <span />
      <span />
    </div>
  );
}

/** O'yin hisoboti: savollar eng qiyinidan boshlab, haqiqiy hisobotdagi tartibda. */
function VisReport() {
  const rows = [
    { label: "4-savol", value: 38, low: true },
    { label: "2-savol", value: 71 },
    { label: "1-savol", value: 92 },
  ];
  return (
    <div className="lv-report">
      {rows.map((r) => (
        <div
          key={r.label}
          className={`lv-report-row ${r.low ? "is-low" : ""}`.trim()}
        >
          <span>{r.label}</span>
          <span className="lv-report-bar">
            <i style={{ width: `${r.value}%` }} />
          </span>
          <b>{r.value}%</b>
        </div>
      ))}
    </div>
  );
}

const BENTO = [
  {
    Icon: TbBolt,
    tone: "violet",
    size: "wide",
    title: "Jonli viktorina",
    text: "Test yoki To'g'ri/Noto'g'ri savollar. O'quvchilar telefonidan javob beradi, ball va o'rinlar darhol chiqadi.",
    Vis: VisQuiz,
  },
  {
    Icon: TbSparkles,
    tone: "pink",
    title: "AI bilan savol tuzish",
    text: "Mavzuni yozing yoki fayl yuklang, savol va variantlar tayyor bo'ladi.",
    Vis: VisAI,
  },
  {
    Icon: TbWheel,
    tone: "orange",
    title: "Baraban",
    text: "Doskaga kim chiqishini tasodif hal qiladi.",
    Vis: VisWheel,
  },
  {
    Icon: TbPresentation,
    tone: "blue",
    title: "AI slaydlar",
    text: "Yangi mavzuga taqdimot tuzing va PowerPoint'ga yuklab oling.",
    Vis: VisSlides,
  },
  {
    Icon: TbReportAnalytics,
    tone: "green",
    title: "Natijalar hisoboti",
    text: "Qaysi savol qiyin bo'lgani va har bir o'quvchining natijasi saqlanadi.",
    Vis: VisReport,
  },
];

function Bento() {
  return (
    <section id="imkoniyatlar" className="lh-sec lh-sec--soft">
      <div className="landing-container">
        <Head
          title="Dars uchun kerakli vositalar"
          text="Tayyorlash, o'tkazish va natijani ko'rish bitta joyda."
        />
        <div className="lh-bento">
          {BENTO.map(({ Icon, tone, size, title, text, Vis }) => (
            <article
              key={title}
              className={`lh-bcard lh-tone--${tone} ${size ? `is-${size}` : ""}`.trim()}
            >
              <div className="lh-bcard-vis" aria-hidden="true">
                <Vis />
              </div>
              <div className="lh-bcard-text">
                <h3>
                  <span className="lh-bcard-icon" aria-hidden="true">
                    <Icon />
                  </span>
                  {title}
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
        <Head title="Ustozga ham, o'quvchiga ham foydali" />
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

function Faq() {
  return (
    <section id="savollar" className="lh-sec lh-sec--soft">
      <div className="landing-container lh-faq-wrap">
        <div className="lh-faq-side">
          <img
            className="lh-faq-art"
            src={STICKERS.thinking}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
          />
          <Head
            center={false}
            title="Ko'p so'raladigan"
            accent="savollar"
            text="Javob topa olmadingizmi? Pastdagi «Admin bilan chat» orqali yozing."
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
            src={STICKERS.trophy}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
          />
          <h2>Keyingi darsingizni qiziqarliroq qiling.</h2>
          <div className="lh-final-actions">
            <Link to="/login" className="lh-btn lh-btn--white">
              Bepul boshlash
              <TbArrowRight aria-hidden="true" />
            </Link>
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
      <Steps />
      <Bento />
      <Audiences />
      <TutorSpotlight />
      <Faq />
      <FinalCta />
      <LandingFooter />
    </div>
  );
}

export default Landing;
