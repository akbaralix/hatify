import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  TbArrowRight,
  TbArrowUp,
  TbArrowUpRight,
  TbChevronRight,
  TbBrandInstagram,
  TbBrandTelegram,
  TbLifebuoy,
  TbMessageCircle,
  TbRobot,
  TbMenu2,
  TbX,
} from "react-icons/tb";
import hatifyLogoDark from "../../assets/images/logo/hatify_black_logo.png";
import hatifyLogoLight from "../../assets/images/logo/hatify_white_logo.png";
import { useTheme } from "../../theme/theme.js";
import { useAuthToken } from "../../hooks/useAuth.js";
import ThemeToggle from "../../components/ThemeToggle/ThemeToggle.jsx";
import {
  Garland,
  SantaHat,
  SnowToggle,
} from "../../components/NewYear/NewYearDecor.jsx";
import JoinForm from "./JoinForm.jsx";
import "./landing.css";

/** Landing bo'limidagi alohida sahifalar (header, footer va sitemap'da bir xil). */
export const LANDING_PAGES = [
  { to: "/imkoniyatlar", label: "Imkoniyatlar" },
  { to: "/oqituvchilar", label: "O'qituvchilarga" },
  { to: "/oquvchilar", label: "O'quvchilarga" },
  { to: "/nega-hatify", label: "Nega Hatify" },
];

function useLogo() {
  const { isDark } = useTheme();
  return isDark ? hatifyLogoLight : hatifyLogoDark;
}

// Header va footer'dagi havolalar: bosh sahifa + bo'lim sahifalari
const NAV_LINKS = [{ to: "/", label: "Bosh sahifa" }, ...LANDING_PAGES];

function NavLinks() {
  return NAV_LINKS.map((p) => (
    <NavLink
      key={p.to}
      to={p.to}
      end={p.to === "/"}
      className={({ isActive }) => (isActive ? "is-active" : undefined)}
    >
      {p.label}
    </NavLink>
  ));
}

const MENU_ID = "landing-mobile-menu";

/**
 * Telefon/planshet uchun to'liq ekranli menyu. Header'dagi backdrop-filter
 * ichida position:fixed ishlamagani uchun body'ga portal orqali chiqariladi.
 */
function MobileMenu({ open, onClose, token }) {
  const logo = useLogo();
  const panelRef = useRef(null);
  const closeBtnRef = useRef(null);

  // Ochiq menyu: sahifa aylanmaydi, Esc yopadi, fokus menyu ichida aylanadi
  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();

    const onKey = (e) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const items = panelRef.current.querySelectorAll(
        "a[href], button:not([disabled]), input:not([disabled])",
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return createPortal(
    <div
      className={`lm ${open ? "is-open" : ""}`}
      aria-hidden={!open}
      inert={!open}
    >
      <div
        ref={panelRef}
        id={MENU_ID}
        className="lm-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Sayt menyusi"
      >
        <div className="lm-top">
          <Link
            to="/"
            className="landing-logo"
            aria-label="Hatify bosh sahifa"
            onClick={onClose}
          >
            <img src={logo} alt="Hatify" />
          </Link>
          <button
            ref={closeBtnRef}
            type="button"
            className="lm-icon-btn"
            onClick={onClose}
            aria-label="Menyuni yopish"
          >
            <TbX aria-hidden="true" />
          </button>
        </div>

        <nav className="lm-nav" aria-label="Sayt bo'limlari">
          {NAV_LINKS.map((p, i) => (
            <NavLink
              key={p.to}
              to={p.to}
              end={p.to === "/"}
              onClick={onClose}
              className={({ isActive }) =>
                `lm-link ${isActive ? "is-active" : ""}`
              }
              style={{ "--i": i }}
            >
              {p.label}
              <TbChevronRight aria-hidden="true" />
            </NavLink>
          ))}
        </nav>

        <div className="lm-section">
          <p className="lm-label">O'yinga qo'shilish</p>
          <JoinForm variant="menu" />
        </div>

        <div className="lm-bottom">
          <div className="lm-actions">
            {token ? (
              <Link
                to="/"
                className="landing-btn landing-btn--primary landing-btn--lg"
                onClick={onClose}
              >
                Platformaga o'tish
                <TbArrowRight aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="landing-btn landing-btn--ghost landing-btn--lg"
                  onClick={onClose}
                >
                  Kirish
                </Link>
                <Link
                  to="/login"
                  className="landing-btn landing-btn--primary landing-btn--lg"
                  onClick={onClose}
                >
                  Bepul boshlash
                  <TbArrowRight aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function LandingHeader() {
  const logo = useLogo();
  const token = useAuthToken();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const burgerRef = useRef(null);

  // Boshqa sahifaga o'tilganda menyu yopiladi
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Ekran kengaysa (masalan, telefon yotqizilsa) ochiq menyu yopiladi
  useEffect(() => {
    if (!menuOpen) return undefined;
    const mq = window.matchMedia("(min-width: 1141px)");
    const onChange = (e) => e.matches && setMenuOpen(false);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [menuOpen]);

  const closeMenu = () => {
    setMenuOpen(false);
    burgerRef.current?.focus();
  };

  return (
    <header className="landing-header">
      <Garland />
      <div className="landing-container landing-header-inner">
        <Link to="/" className="landing-logo" aria-label="Hatify bosh sahifa">
          <img src={logo} alt="Hatify" />
          <SantaHat variant="wordmark" />
        </Link>

        <nav className="landing-nav" aria-label="Sayt bo'limlari">
          <NavLinks />
        </nav>

        <div className="landing-header-actions">
          <SnowToggle className="landing-desktop-only" />
          <ThemeToggle variant="icon" className="landing-desktop-only" />
          {token ? (
            <Link to="/" className="landing-btn landing-btn--primary">
              Platformaga o'tish
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="landing-btn landing-btn--ghost landing-login"
              >
                Kirish
              </Link>
              <Link to="/login" className="landing-btn landing-btn--primary">
                Boshlash
              </Link>
            </>
          )}
          <button
            ref={burgerRef}
            type="button"
            className="landing-burger"
            onClick={() => setMenuOpen(true)}
            aria-label="Menyuni ochish"
            aria-expanded={menuOpen}
            aria-controls={MENU_ID}
          >
            <TbMenu2 aria-hidden="true" />
          </button>
        </div>
      </div>

      <MobileMenu open={menuOpen} onClose={closeMenu} token={token} />
    </header>
  );
}

/** Rasmiy kanallar va yordam (footer'da). */
const SOCIAL_LINKS = [
  {
    href: "https://t.me/hatifyuz",
    label: "Telegram kanal",
    handle: "@hatifyuz",
    Icon: TbBrandTelegram,
    tone: "telegram",
  },
  {
    href: "https://instagram.com/hatify.uz",
    label: "Instagram",
    handle: "@hatify.uz",
    Icon: TbBrandInstagram,
    tone: "instagram",
  },
  {
    href: "https://t.me/Hatifybot",
    label: "Telegram bot",
    handle: "@Hatifybot",
    Icon: TbRobot,
    tone: "bot",
  },
];

// Bot shu parametr bilan ochilganda yordam menyusi va "Adminga yozish" tugmasini chiqaradi
const SUPPORT_URL = "https://t.me/Hatifybot?start=yordam";

const PLATFORM_LINKS = [
  { to: "/ommaviy", label: "Ommaviy viktorinalar" },
  { to: "/reytinglar", label: "Reytinglar" },
  { to: "/live", label: "O'yinga qo'shilish" },
  { to: "/oyinlar/ai-tutor", label: "Hatify AI Tutor" },
  { to: "/login", label: "Kirish / ro'yxatdan o'tish" },
];

function ExternalLink({ href, children, ...rest }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" {...rest}>
      {children}
    </a>
  );
}

// Sahifa yuklanganda bir marta hisoblanadi (render ichida Date chaqirilmasin)
const CURRENT_YEAR = new Date().getFullYear();

export function LandingFooter() {
  const logo = useLogo();
  const year = CURRENT_YEAR;

  return (
    <footer className="landing-footer">
      <div className="landing-container">
        {/* Yordam kartasi */}
        <div className="lf-support">
          <span
            className="landing-tile landing-tile--violet lf-support-icon"
            aria-hidden="true"
          >
            <TbLifebuoy />
          </span>
          <div className="lf-support-text">
            <h2>Savolingiz bormi?</h2>
            <p>
              Telegram botimizda tez-tez so'raladigan savollarga javob topasiz
              yoki to'g'ridan-to'g'ri admin bilan yozishasiz.
            </p>
          </div>
          <div className="lf-support-actions">
            <ExternalLink
              href={SUPPORT_URL}
              className="landing-btn landing-btn--primary"
            >
              <TbMessageCircle aria-hidden="true" />
              Admin bilan chat
            </ExternalLink>
            <ExternalLink
              href={SUPPORT_URL}
              className="landing-btn landing-btn--ghost"
            >
              Yordam markazi
            </ExternalLink>
          </div>
        </div>

        <div className="lf-grid">
          <div className="lf-brand">
            <Link to="/" className="lf-logo" aria-label="Hatify bosh sahifa">
              <img src={logo} alt="Hatify" />
            </Link>
            <p>
              Darsni jonli o'yinga aylantiruvchi o'zbek tilidagi platforma:
              viktorina, baraban, AI slaydlar, AI ustoz va reyting — bir joyda.
            </p>
            <ul className="lf-socials" aria-label="Ijtimoiy tarmoqlar">
              {SOCIAL_LINKS.map(({ href, label, Icon, tone }) => (
                <li key={href}>
                  <ExternalLink
                    href={href}
                    className={`lf-social lf-social--${tone}`}
                    aria-label={label}
                    title={label}
                  >
                    <Icon aria-hidden="true" />
                  </ExternalLink>
                </li>
              ))}
            </ul>
          </div>

          <nav className="lf-col" aria-labelledby="lf-pages">
            <h3 id="lf-pages">Sahifalar</h3>
            <ul>
              {NAV_LINKS.map((p) => (
                <li key={p.to}>
                  <Link to={p.to}>{p.label}</Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav className="lf-col" aria-labelledby="lf-platform">
            <h3 id="lf-platform">Platforma</h3>
            <ul>
              {PLATFORM_LINKS.map((p) => (
                <li key={p.to}>
                  <Link to={p.to}>{p.label}</Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav className="lf-col" aria-labelledby="lf-contact">
            <h3 id="lf-contact">Biz bilan aloqa</h3>
            <ul>
              {SOCIAL_LINKS.map(({ href, label, handle }) => (
                <li key={href}>
                  <ExternalLink href={href} className="lf-ext">
                    <span>
                      {label}
                      <small>{handle}</small>
                    </span>
                    <TbArrowUpRight aria-hidden="true" />
                  </ExternalLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="lf-bottom">
          <p className="landing-copy">
            © {year} Hatify. Barcha huquqlar himoyalangan.
          </p>
          <p className="lf-made">O'zbekistonda ❤️ bilan yaratilgan</p>
          <button
            type="button"
            className="lf-top"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          >
            Yuqoriga
            <TbArrowUp aria-hidden="true" />
          </button>
        </div>
      </div>
    </footer>
  );
}

/** Sahifa oxiridagi binafsha chaqiruv bloki. */
export function LandingCTA({
  title = "Keyingi darsingizni unutilmas qiling",
  text = "Ro'yxatdan o'tish bepul va bir daqiqadan kam vaqt oladi.",
  withJoin = true,
}) {
  return (
    <section className="landing-section landing-section--cta">
      <div className="landing-container">
        <div className="landing-cta">
          <h2>{title}</h2>
          <p>{text}</p>
          <div className="landing-cta-actions">
            <Link
              to="/login"
              className="landing-btn landing-btn--white landing-btn--lg"
            >
              Bepul boshlash
              <TbArrowRight aria-hidden="true" />
            </Link>
            {withJoin && <JoinForm variant="cta" />}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Ichki sahifalar uchun ixcham hero: belgi, sarlavha, matn va tugmalar. */
export function PageHero({ badge, BadgeIcon, title, accent, lead, children }) {
  return (
    <section className="landing-hero landing-page-hero">
      <div className="landing-container">
        <div className="landing-page-hero-text">
          <span className="landing-badge">
            {BadgeIcon && <BadgeIcon aria-hidden="true" />}
            {badge}
          </span>
          <h1>
            {title} {accent}
          </h1>
          <p className="landing-lead">{lead}</p>
          {children}
        </div>
      </div>
    </section>
  );
}

export function SectionHead({ eyebrow, title, text }) {
  return (
    <div className="landing-section-head">
      {eyebrow && <span className="landing-eyebrow">{eyebrow}</span>}
      <h2>{title}</h2>
      {text && <p>{text}</p>}
    </div>
  );
}

/** Ichki landing sahifalari uchun umumiy qobiq: header, kontent, CTA va footer. */
export default function LandingShell({ children, cta }) {
  const { pathname, hash } = useLocation();

  // Sahifalar orasida o'tilganda yuqoridan boshlansin; havolada bo'lim ko'rsatilgan bo'lsa
  // (masalan, /imkoniyatlar#ai-tutor) — to'g'ridan-to'g'ri o'sha bo'limdan
  useEffect(() => {
    const target = hash.length > 1 && document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash]);

  return (
    <div className="landing">
      <LandingHeader />
      {children}
      {cta !== false && <LandingCTA {...cta} />}
      <LandingFooter />
    </div>
  );
}
