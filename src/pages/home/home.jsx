import { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  TbArrowRight,
  TbBell,
  TbDeviceGamepad2,
  TbSpeakerphone,
  TbTrophy,
  TbUpload,
} from "react-icons/tb";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getNotifications,
  markNotificationsSeen,
} from "../../api/notificationApi.js";
import { useAuthUser } from "../../hooks/useAuth.js";
import { useResumableLivePlayer } from "../quiz/livePlayerResume.js";

import hatifyLogoDark from "../../assets/images/logo/hatify_black_logo.png";
import hatifyLogoLight from "../../assets/images/logo/hatify_white_logo.png";
import slideQuizImage from "../../assets/images/illustrations/slayddan-viktorina.webp";
import { useTheme } from "../../theme/theme.js";
import ThemeToggle from "../../components/ThemeToggle/ThemeToggle.jsx";
import LinkifiedText from "../../components/LinkifiedText/LinkifiedText.jsx";
import { StickerCover } from "../../components/Sticker/Sticker.jsx";
import ResumeBanner from "../../components/ResumeBanner/ResumeBanner.jsx";

import "./home.css";

const CREATE_ITEMS = [
  {
    href: "/quiz/builder",
    sticker: "stepCreate",
    title: "Viktorina yarating",
    description: "Savollarni o'zingiz yozing yoki AI'dan so'rang",
  },
  {
    href: "/live",
    sticker: "enterPin",
    title: "Jonli o'yinga qo'shiling",
    description: "O'qituvchi bergan PIN-kodni kiriting va o'ynang",
  },
  {
    href: "/slayd",
    sticker: "createSlides",
    title: "Slaydlar yarating",
    description: "Mavzuni yozing, taqdimot bir necha soniyada tayyor",
  },
];

const SECTION_LINKS = [
  {
    href: "/oyinlar",
    Icon: TbDeviceGamepad2,
    tile: "violet",
    title: "Barcha o'yinlar",
    description: "AI Tutor, viktorina, To'g'ri/Noto'g'ri va Baraban",
  },
  {
    href: "/reytinglar",
    Icon: TbTrophy,
    tile: "orange",
    title: "Peshqadamlar jadvali",
    description: "Eng ko'p XP to'plagan bilimdonlar",
  },
];

const NOTIF_QUERY_KEY = ["siteNotifications"];
const NOTIF_REFETCH_MS = 2 * 60 * 1000;
const EMPTY_NOTIFICATIONS = { notifications: [], seenAt: null };

function toMs(iso) {
  const ms = Date.parse(iso || "");
  return Number.isFinite(ms) ? ms : 0;
}

const UZ_MONTHS = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];

/** "hozirgina", "5 daqiqa oldin", "kecha", "12-dek" ko'rinishidagi vaqt. */
function formatNotifTime(value) {
  const date = new Date(value);
  const ms = date.getTime();
  if (!Number.isFinite(ms)) return "";
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return "hozirgina";
  if (diffMin < 60) return `${diffMin} daqiqa oldin`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} soat oldin`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "kecha";
  if (diffDays < 7) return `${diffDays} kun oldin`;
  return `${date.getDate()}-${UZ_MONTHS[date.getMonth()]}`;
}

/**
 * Bildirishnomalar popoveri: admin Telegram bot orqali joylagan e'lonlar.
 * O'qilmaganlar soni qo'ng'iroqcha ustida ko'rinadi; ochilganda o'qilgan deb
 * belgilanadi — bu holat foydalanuvchi akkauntiga (bazaga) yoziladi, shuning
 * uchun barcha qurilmalarda bir xil bo'ladi. Tashqariga bosish va Escape bilan yopiladi.
 */
function NotificationMenu() {
  const navigate = useNavigate();
  const menuRef = useRef(null);
  const buttonRef = useRef(null);
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  // Ochilgan paytdagi "yangi" e'lonlar — ro'yxatda belgilanib turishi uchun (faqat UI holati)
  const [highlightAfter, setHighlightAfter] = useState(0);

  const { data = EMPTY_NOTIFICATIONS } = useQuery({
    queryKey: NOTIF_QUERY_KEY,
    queryFn: getNotifications,
    staleTime: 60 * 1000,
    refetchInterval: NOTIF_REFETCH_MS,
    refetchOnWindowFocus: true,
  });
  const { notifications } = data;
  const seenAtMs = toMs(data.seenAt);

  const unreadCount = notifications.filter(
    (n) => toMs(n.createdAt) > seenAtMs,
  ).length;

  const markAllSeen = (latestIso) => {
    // Belgi darhol yo'qoladi (optimistik), server javobini kutmaydi
    queryClient.setQueryData(NOTIF_QUERY_KEY, (prev) => ({
      ...(prev || EMPTY_NOTIFICATIONS),
      seenAt: latestIso,
    }));
    markNotificationsSeen(latestIso).catch(() => {
      // Saqlanmasa — serverdagi haqiqiy holat qayta yuklanadi
      queryClient.invalidateQueries({ queryKey: NOTIF_QUERY_KEY });
    });
  };

  const toggleOpen = () => {
    if (!open) {
      setHighlightAfter(seenAtMs);
      const latest = notifications[0]?.createdAt;
      if (latest && toMs(latest) > seenAtMs) {
        markAllSeen(latest);
      }
    }
    setOpen(!open);
  };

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

  const bellLabel = unreadCount
    ? `Bildirishnomalar: ${unreadCount} ta yangi`
    : "Bildirishnomalar";

  return (
    <div className="notification" ref={menuRef}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={bellLabel}
        title={bellLabel}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="home-notifications"
        onClick={toggleOpen}
      >
        <TbBell />
        {unreadCount > 0 && (
          <span className="notif-badge" aria-hidden="true">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div
          id="home-notifications"
          className="notification-popover"
          role="menu"
          aria-label="Bildirishnomalar"
        >
          <div className="notif-popover-header">Bildirishnomalar</div>

          {notifications.length > 0 ? (
            <div className="notif-list">
              {notifications.map((n) => {
                const isNew = toMs(n.createdAt) > highlightAfter;
                return (
                  <div
                    key={n.id}
                    role="menuitem"
                    className={`notif-entry ${isNew ? "is-new" : ""}`}
                  >
                    <span className="notif-entry-icon" aria-hidden="true">
                      <TbSpeakerphone />
                    </span>
                    <div className="notif-entry-body">
                      <div className="notif-entry-top">
                        <span className="notif-item-title">
                          <LinkifiedText text={n.title} onNavigate={() => setOpen(false)} />
                        </span>
                        {isNew && <span className="notif-new-dot" aria-label="Yangi" />}
                      </div>
                      {n.text && (
                        <p className="notif-entry-text">
                          <LinkifiedText text={n.text} onNavigate={() => setOpen(false)} />
                        </p>
                      )}
                      <span className="notif-entry-time">
                        {formatNotifTime(n.createdAt)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              <p className="notif-empty">Hozircha yangi bildirishnoma yo'q</p>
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
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * O'yinchi jonli o'yin o'rtasida chiqib ketgan bo'lsa (masalan, Telegram mini
 * ilovasini yopgan bo'lsa) — bir bosishda o'sha joyiga qaytaradi.
 */
function LiveResumeBanner() {
  const saved = useResumableLivePlayer();
  if (!saved) return null;
  return (
    <ResumeBanner to={`/live/${saved.pin}`}>
      Jonli o'yin tugamagan: <strong>PIN {saved.pin}</strong>
    </ResumeBanner>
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
            <TbTrophy aria-hidden="true" />
            <span>{xp.toLocaleString("uz-UZ")} XP</span>
          </Link>
        </div>
      </header>

      {/* Sahifa sarlavhasi faqat ekran o'quvchilar uchun (vizual ko'rinmaydi) */}
      <h1 className="sr-only">Hatify — bosh sahifa</h1>

      <div className="ui-page">
        <LiveResumeBanner />

        <section aria-labelledby="create-title">
          <h2 id="create-title" className="home-title">
            Bugun nima qilamiz?
          </h2>
          <div className="home-create-grid">
            {CREATE_ITEMS.map((item) => (
              <Link to={item.href} className="home-create-card" key={item.href}>
                <StickerCover name={item.sticker} className="home-create-card__cover" eager />
                <div className="home-create-card__text">
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
                <TbArrowRight className="home-arrow" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>

        {/* AI: slayd yoki PDF'dan viktorina — QuizBuilder "Slayddan" oynasi ochiq holda ochiladi */}
        <Link to="/quiz/builder?ai=slides" className="home-slide-quiz">
          <div className="home-slide-quiz__text">
            <h2>
              Slayddan viktorina <span className="home-new-badge">Yangi</span>
            </h2>
            <p>PowerPoint yoki PDF yuklang, AI undan savollar tuzib beradi</p>
            <span className="ui-btn home-slide-quiz__btn">
              <TbUpload aria-hidden="true" />
              Fayl yuklash
            </span>
          </div>
          <img
            src={slideQuizImage}
            alt=""
            className="home-slide-quiz__image"
            width="815"
            height="480"
            decoding="async"
            draggable="false"
          />
        </Link>

        <nav className="home-links" aria-label="Tezkor bo'limlar">
          {SECTION_LINKS.map(({ href, Icon, tile, title, description }) => (
            <Link to={href} className="home-link-card" key={href}>
              <span className={`ui-tile ui-tile--${tile}`} aria-hidden="true">
                <Icon />
              </span>
              <span className="home-link-card__text">
                <strong>{title}</strong>
                <span>{description}</span>
              </span>
              <TbArrowRight className="home-arrow" aria-hidden="true" />
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

export default Home;
