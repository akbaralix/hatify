import { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MdNotificationsNone } from "react-icons/md";
import { GoTrophy } from "react-icons/go";
import { IoGameControllerOutline, IoArrowForward } from "react-icons/io5";
import { useAuthUser } from "../../hooks/useAuth.js";

import hatifyLogoDark from "../../assets/hatify_black_logo.png";
import hatifyLogoLight from "../../assets/hatify_white_logo.png";
import { useTheme } from "../../theme/theme.js";
import ThemeToggle from "../../components/ThemeToggle/ThemeToggle.jsx";
import liveJoin from "../../assets/rasmlar/live-join.svg";
import liveGame from "../../assets/rasmlar/livi-game.svg";
import slaydCreate from "../../assets/rasmlar/slayd-create.svg";

import "./home.css";

const TOOLBAR_ITEMS = [
  {
    href: "/quiz/builder",
    img: liveGame,
    title: "Viktorina yarating",
    description: "Qiziqarli viktorina va savol-javob o'yinlarini tuzing",
  },
  {
    href: "/live",
    img: liveJoin,
    title: "Jonli o'yinga qo'shiling",
    description: "Maxsus kod orqali jonli o'yinlarda ishtirok eting",
  },
  {
    href: "/slayd",
    img: slaydCreate,
    title: "Slaydlar yarating",
    description: "Professional taqdimotlaringizni tez va oson tayyorlang",
  },
];

/** Bildirishnomalar popoveri: tashqariga bosish va Escape bilan yopiladi. */
function NotificationMenu() {
  const navigate = useNavigate();
  const menuRef = useRef(null);
  const buttonRef = useRef(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div className="notification" ref={menuRef}>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Bildirishnomalar"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="home-notifications"
        onClick={() => setOpen((prev) => !prev)}
      >
        <MdNotificationsNone />
      </button>
      {open && (
        <div
          id="home-notifications"
          className="notification-popover"
          role="menu"
          aria-label="Bildirishnomalar"
        >
          <div className="notif-popover-header">Bildirishnomalar</div>
          <button
            type="button"
            role="menuitem"
            className="notif-item-btn"
            onClick={() => {
              setOpen(false);
              navigate("/reytinglar");
            }}
          >
            <span className="notif-item-title">Peshqadamlar jadvali</span>
            <span className="notif-item-sub">
              Hozirgi reytingingizni tekshiring
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

function Home() {
  const { isDark } = useTheme();
  const hatifyLogo = isDark ? hatifyLogoLight : hatifyLogoDark;
  // XP va boshqa ma'lumotlar App darajasida server bilan sinxronlanadi (useAuthUser orqali reaktiv)
  const user = useAuthUser();

  const xp = Number(user?.xp || 0);

  return (
    <div className="home-container">
      <header className="home-header">
        <Link to="/" className="home-logo" aria-label="Hatify bosh sahifa">
          <img src={hatifyLogo} alt="Hatify" />
        </Link>

        <div className="header-action">
          <ThemeToggle variant="icon" className="home-theme-toggle" />
          <NotificationMenu />
          <span className="header-divider" aria-hidden="true" />
          <Link
            to="/reytinglar"
            className="user-pointes"
            title="To'plangan XP — reytingni ko'rish"
          >
            <GoTrophy aria-hidden="true" />
            <span>{xp.toLocaleString("uz-UZ")} XP</span>
          </Link>
        </div>
      </header>

      {/* Sahifa sarlavhasi faqat ekran o'quvchilar uchun (vizual ko'rinmaydi) */}
      <h1 className="sr-only">Hatify — bosh sahifa</h1>

      <section className="toolbar-for-business" aria-labelledby="toolbar-title">
        <h2 id="toolbar-title" className="toolbar-section-title">
          Yaratish va boshlash
        </h2>
        <div className="tolbar-div">
          {TOOLBAR_ITEMS.map((item) => (
            <Link
              to={item.href}
              className="toolbar-for-business-item"
              key={item.href}
            >
              <div className="toolbar-for-business-img">
                <img src={item.img} alt="" loading="lazy" />
              </div>
              <div className="toolbar-for-business-text">
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </div>
              <div className="toolbar-btn" aria-hidden="true">
                <IoArrowForward />
              </div>
            </Link>
          ))}
        </div>
      </section>

      <nav className="home-sections-grid" aria-label="Tezkor bo'limlar">
        <Link to="/oyinlar" className="home-nav-card card-games">
          <div className="home-card-icon" aria-hidden="true">
            <IoGameControllerOutline />
          </div>
          <div className="home-card-info">
            <h3>Intellektual O'yinlar</h3>
            <p>Aylanuvchi Baraban, To'g'ri/Noto'g'ri va Hatify Quiz o'yinlari.</p>
          </div>
          <IoArrowForward className="home-card-arrow" aria-hidden="true" />
        </Link>

        <Link to="/reytinglar" className="home-nav-card card-ratings">
          <div className="home-card-icon" aria-hidden="true">
            <GoTrophy />
          </div>
          <div className="home-card-info">
            <h3>Peshqadamlar Jadvali</h3>
            <p>Eng yuqori ball to'plagan bilimdonlar reytingi bilan tanishing.</p>
          </div>
          <IoArrowForward className="home-card-arrow" aria-hidden="true" />
        </Link>
      </nav>
    </div>
  );
}

export default Home;
