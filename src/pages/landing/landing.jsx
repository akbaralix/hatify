import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  TbArrowRight,
  TbBackpack,
  TbBolt,
  TbCheck,
  TbChristmasTree,
  TbClock,
  TbGift,
  TbPresentation,
  TbSchool,
  TbSparkles,
  TbSquareCheck,
  TbTrophy,
  TbWheel,
} from "react-icons/tb";
import hatifyLogoDark from "../../assets/images/logo/hatify_black_logo.png";
import hatifyLogoLight from "../../assets/images/logo/hatify_white_logo.png";
import { useTheme } from "../../theme/theme.js";
import ThemeToggle from "../../components/ThemeToggle/ThemeToggle.jsx";
import { joinByPin } from "../../api/quizApi.js";
import { NEW_YEAR_ACTIVE } from "../../season/newYear.js";
import {
  Garland,
  SantaHat,
  SnowToggle,
  useNewYearCountdown,
} from "../../components/NewYear/NewYearDecor.jsx";
import "./landing.css";

const NAV_LINKS = [
  { href: "#imkoniyatlar", label: "Imkoniyatlar" },
  { href: "#kimlar-uchun", label: "Kimlar uchun" },
  { href: "#qanday-ishlaydi", label: "Qanday ishlaydi" },
];

const FEATURES = [
  {
    Icon: TbBolt,
    tile: "orange",
    title: "Jonli viktorina",
    text: "Savollarni ekranga chiqaring, o'quvchilar telefonidan javob beradi, natijalar shu zahoti ko'rinadi.",
  },
  {
    Icon: TbSparkles,
    tile: "violet",
    title: "AI yordamida yaratish",
    text: "Mavzuni yozing, AI savollar va javob variantlarini bir necha soniyada tayyorlab beradi.",
  },
  {
    Icon: TbWheel,
    tile: "red",
    title: "Aylanuvchi baraban",
    text: "O'quvchini barabanda tasodifiy tanlang va unga savol bering. Hamma darsda faol bo'ladi.",
  },
  {
    Icon: TbSquareCheck,
    tile: "green",
    title: "To'g'ri / Noto'g'ri",
    text: "Tezkor bellashuvlar: dars boshida takrorlash yoki oxirida mustahkamlash uchun ideal.",
  },
  {
    Icon: TbPresentation,
    tile: "blue",
    title: "Slaydlar",
    text: "Dars taqdimotlarini tez tayyorlang va kerak bo'lsa PowerPoint formatida yuklab oling.",
  },
  {
    Icon: TbTrophy,
    tile: "pink",
    title: "Reyting va XP",
    text: "Har bir to'g'ri javob XP beradi. Peshqadamlar jadvali o'quvchilarni yana o'ynashga undaydi.",
  },
];

const AUDIENCES = [
  {
    Icon: TbSchool,
    tile: "violet",
    title: "O'qituvchilar uchun",
    text: "Darsni tayyorlashga kamroq, o'quvchilar bilan ishlashga ko'proq vaqt.",
    points: [
      "Viktorina, baraban va slaydlar bitta joyda",
      "AI bilan savollarni bir necha soniyada tuzish",
      "Kim qanday javob berganini real vaqtda ko'rish",
      "Ommaviy kutubxonadagi tayyor viktorinalardan foydalanish",
    ],
    cta: { to: "/login", label: "O'qituvchi sifatida boshlash" },
  },
  {
    Icon: TbBackpack,
    tile: "green",
    title: "O'quvchilar uchun",
    text: "Bilimingizni sinang, do'stlaringiz bilan bellashing va reytingda ko'tariling.",
    points: [
      "PIN-kod bilan qo'shilish — ro'yxatdan o'tish shart emas",
      "Istalgan telefon yoki kompyuterdan ishlaydi",
      "Har bir to'g'ri javob uchun XP va yangi darajalar",
      "Peshqadamlar jadvalida o'z o'rningizni ko'ring",
    ],
    cta: { to: "/live", label: "O'yinga qo'shilish" },
  },
];

const STEPS = [
  {
    title: "Yarating",
    text: "Viktorinani o'zingiz tuzing, AI'dan yordam oling yoki ommaviy kutubxonadan tanlang.",
  },
  {
    title: "Kodni ulashing",
    text: "O'yinni boshlang — ekranda PIN-kod chiqadi. O'quvchilar uni telefonida kiritadi.",
  },
  {
    title: "Jonli o'ynang",
    text: "Savollar birma-bir chiqadi, ballar hisoblanadi va g'oliblar e'lon qilinadi.",
  },
];

const PIN_NOT_FOUND = "Bunday kodli faol o'yin topilmadi";

/**
 * O'quvchilar uchun tezkor qo'shilish: PIN shu yerning o'zida server orqali
 * tekshiriladi. To'g'ri bo'lsa jonli o'yin sahifasiga (ism kiritish bosqichiga)
 * o'tiladi, noto'g'ri bo'lsa xato forma ostida ko'rsatiladi.
 */
function JoinForm({ variant = "main" }) {
  const navigate = useNavigate();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [isChecking, setIsChecking] = useState(false);

  const inputId = `landing-pin-${variant}`;
  const errorId = `${inputId}-error`;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isChecking) return;

    const clean = pin.trim();
    if (!clean) {
      setError("O'yin kodini kiriting");
      return;
    }

    setError("");
    setIsChecking(true);
    try {
      const res = await joinByPin(clean);
      if (!res?.sessionId) {
        setError(PIN_NOT_FOUND);
        setIsChecking(false);
        return;
      }
      navigate(`/live/${encodeURIComponent(clean)}`);
    } catch (err) {
      setError(err?.message || PIN_NOT_FOUND);
      setIsChecking(false);
    }
  };

  return (
    <div className={`landing-join-wrap landing-join-wrap--${variant}`}>
      <form
        className={`landing-join ${variant === "cta" ? "cta" : ""} ${error ? "has-error" : ""}`.trim()}
        onSubmit={handleSubmit}
        noValidate
      >
        <label htmlFor={inputId} className="sr-only">
          O'yin kodi (PIN)
        </label>
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="O'yin kodi (PIN)"
          value={pin}
          maxLength={10}
          disabled={isChecking}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, ""));
            if (error) setError("");
          }}
        />
        <button type="submit" disabled={isChecking} aria-busy={isChecking}>
          {isChecking ? (
            <>
              <span className="landing-join-spinner" aria-hidden="true" />
              Tekshirilmoqda
            </>
          ) : (
            <>
              Qo'shilish
              <TbArrowRight aria-hidden="true" />
            </>
          )}
        </button>
      </form>
      <p id={errorId} className="landing-join-error" role="alert">
        {error}
      </p>
    </div>
  );
}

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

/** Hero o'ng tomonidagi jonli o'yin ko'rinishi (rasm o'rniga sof HTML/CSS). */
function HeroPreview() {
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
    <div className="landing-preview" aria-hidden="true">
      <div className="landing-preview-card">
        <div className="landing-preview-top">
          <span className="landing-preview-live">
            <span className="landing-live-dot" /> Jonli
          </span>
          <span className="landing-preview-pin">PIN: 482 913</span>
          <span className="landing-preview-timer">
            <TbClock /> 12
          </span>
        </div>

        <p className="landing-preview-meta">Savol 3 / 10 · Matematika</p>
        <p className="landing-preview-question">5 × 8 nechaga teng?</p>

        <div className="landing-preview-options">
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

        <div className="landing-preview-board">
          {leaders.map((l, i) => (
            <div key={l.name} className="landing-board-row">
              <span className={`landing-board-rank rank-${i + 1}`}>{i + 1}</span>
              <span className="landing-board-name">{l.name}</span>
              <span className="landing-board-xp">{l.xp} XP</span>
            </div>
          ))}
        </div>
      </div>

      <div className="landing-float landing-float--xp">
        <span className="landing-tile landing-tile--orange landing-tile--sm">
          <TbTrophy />
        </span>
        +120 XP
      </div>
      {NEW_YEAR_ACTIVE ? (
        <NewYearFloat />
      ) : (
        <div className="landing-float landing-float--players">
          <span className="landing-tile landing-tile--green landing-tile--sm">
            <TbBackpack />
          </span>
          28 o'quvchi qo'shildi
        </div>
      )}
    </div>
  );
}

/** Mavsumiy hero belgisi: dekabrda "yilni boshlang", yanvarda tabrik. */
function NewYearBadge() {
  const { year, done } = useNewYearCountdown();
  return (
    <span className="landing-badge">
      <TbChristmasTree className="ny-badge-icon" aria-hidden="true" />
      {done
        ? `${year}-yil muborak — bilim bilan boshlang!`
        : `${year}-yilni bilim bilan boshlang`}
    </span>
  );
}

function Landing() {
  const { isDark } = useTheme();
  const logo = isDark ? hatifyLogoLight : hatifyLogoDark;

  return (
    <div className="landing">
      <header className="landing-header">
        <Garland />
        <div className="landing-container landing-header-inner">
          <Link to="/" className="landing-logo" aria-label="Hatify bosh sahifa">
            <img src={logo} alt="Hatify" />
            <SantaHat variant="wordmark" />
          </Link>

          <nav className="landing-nav" aria-label="Sahifa bo'limlari">
            {NAV_LINKS.map((l) => (
              <a key={l.href} href={l.href}>
                {l.label}
              </a>
            ))}
          </nav>

          <div className="landing-header-actions">
            <SnowToggle />
            <ThemeToggle variant="icon" />
            <Link to="/login" className="landing-btn landing-btn--ghost landing-login">
              Kirish
            </Link>
            <Link to="/login" className="landing-btn landing-btn--primary">
              Boshlash
            </Link>
          </div>
        </div>
      </header>

      {/* ---------- Hero ---------- */}
      <section className="landing-hero">
        <div className="landing-container landing-hero-inner">
          <div className="landing-hero-text">
            {NEW_YEAR_ACTIVE ? (
              <NewYearBadge />
            ) : (
              <span className="landing-badge">
                <TbSparkles aria-hidden="true" />
                O'qituvchilar va o'quvchilar uchun
              </span>
            )}
            <h1>
              Darsni <span className="landing-accent">jonli o'yinga</span> aylantiring
            </h1>
            <p className="landing-lead">
              Hatify bilan viktorina, baraban va slaydlarni bir necha daqiqada
              tayyorlang. O'quvchilar esa telefonidan kod bilan qo'shilib, bilimini
              sinaydi va reytingda bellashadi.
            </p>

            <div className="landing-hero-actions">
              <Link to="/login" className="landing-btn landing-btn--primary landing-btn--lg">
                Bepul boshlash
                <TbArrowRight aria-hidden="true" />
              </Link>
              <Link to="/ommaviy" className="landing-btn landing-btn--ghost landing-btn--lg">
                Viktorinalarni ko'rish
              </Link>
            </div>

            <div className="landing-hero-join">
              <p>O'quvchimisiz? O'qituvchingiz bergan kodni kiriting:</p>
              <JoinForm />
            </div>
          </div>

          <HeroPreview />
        </div>
      </section>

      {/* ---------- Imkoniyatlar ---------- */}
      <section id="imkoniyatlar" className="landing-section">
        <div className="landing-container">
          <div className="landing-section-head">
            <span className="landing-eyebrow">Imkoniyatlar</span>
            <h2>Qiziqarli dars uchun kerak bo'lgan hamma narsa</h2>
            <p>Bitta platformada — tayyorlash, o'tkazish va natijalarni kuzatish.</p>
          </div>

          <div className="landing-features">
            {FEATURES.map(({ Icon, tile, title, text }) => (
              <article key={title} className="landing-card landing-feature">
                <span className={`landing-tile landing-tile--${tile}`} aria-hidden="true">
                  <Icon />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Kimlar uchun ---------- */}
      <section id="kimlar-uchun" className="landing-section landing-section--soft">
        <div className="landing-container">
          <div className="landing-section-head">
            <span className="landing-eyebrow">Kimlar uchun</span>
            <h2>Sinfdagi har bir kishi uchun qulay</h2>
          </div>

          <div className="landing-audiences">
            {AUDIENCES.map(({ Icon, tile, title, text, points, cta }) => (
              <article key={title} className="landing-card landing-audience">
                <span className={`landing-tile landing-tile--${tile} landing-tile--lg`} aria-hidden="true">
                  <Icon />
                </span>
                <h3>{title}</h3>
                <p className="landing-audience-text">{text}</p>
                <ul>
                  {points.map((p) => (
                    <li key={p}>
                      <TbCheck aria-hidden="true" />
                      {p}
                    </li>
                  ))}
                </ul>
                <Link to={cta.to} className="landing-link">
                  {cta.label}
                  <TbArrowRight aria-hidden="true" />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Qanday ishlaydi ---------- */}
      <section id="qanday-ishlaydi" className="landing-section">
        <div className="landing-container">
          <div className="landing-section-head">
            <span className="landing-eyebrow">Qanday ishlaydi</span>
            <h2>Uch qadamda birinchi o'yiningiz</h2>
          </div>

          <ol className="landing-steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="landing-card landing-step">
                <span className="landing-step-num" aria-hidden="true">
                  {i + 1}
                </span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------- Yakuniy CTA ---------- */}
      <section className="landing-section landing-section--cta">
        <div className="landing-container">
          <div className="landing-cta">
            <h2>Keyingi darsingizni unutilmas qiling</h2>
            <p>Ro'yxatdan o'tish bepul va bir daqiqadan kam vaqt oladi.</p>
            <div className="landing-cta-actions">
              <Link to="/login" className="landing-btn landing-btn--white landing-btn--lg">
                Bepul boshlash
                <TbArrowRight aria-hidden="true" />
              </Link>
              <JoinForm variant="cta" />
            </div>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <img src={logo} alt="Hatify" className="landing-footer-logo" />
          <nav className="landing-footer-links" aria-label="Pastki havolalar">
            <Link to="/ommaviy">Ommaviy viktorinalar</Link>
            <Link to="/live">O'yinga qo'shilish</Link>
            <Link to="/login">Kirish</Link>
          </nav>
          <p className="landing-copy">© {new Date().getFullYear()} Hatify</p>
        </div>
      </footer>
    </div>
  );
}

export default Landing;
