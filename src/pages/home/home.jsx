import { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MdCampaign, MdNotificationsNone } from "react-icons/md";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getNotifications,
  markNotificationsSeen,
} from "../../api/notificationApi.js";
import { removeStorageKeys } from "../../utils/storageMigration.js";
import { GoTrophy } from "react-icons/go";
import {
  IoGameControllerOutline,
  IoArrowForward,
  IoDocumentTextOutline,
} from "react-icons/io5";
import { useAuthUser } from "../../hooks/useAuth.js";
import { Hourglass, Play } from "lucide-react";
import { useResumableLivePlayer } from "../quiz/livePlayerResume.js";

import hatifyLogoDark from "../../assets/images/logo/hatify_black_logo.png";
import hatifyLogoLight from "../../assets/images/logo/hatify_white_logo.png";
import { useTheme } from "../../theme/theme.js";
import ThemeToggle from "../../components/ThemeToggle/ThemeToggle.jsx";
import LinkifiedText from "../../components/LinkifiedText/LinkifiedText.jsx";
import {
  Garland,
  SantaHat,
  SnowToggle,
} from "../../components/NewYear/NewYearDecor.jsx";
import liveJoin from "../../assets/images/illustrations/live-join.svg";
import liveGame from "../../assets/images/illustrations/livi-game.svg";
import slaydCreate from "../../assets/images/illustrations/slayd-create.svg";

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

const NOTIF_QUERY_KEY = ["siteNotifications"];
const NOTIF_REFETCH_MS = 2 * 60 * 1000;
const EMPTY_NOTIFICATIONS = { notifications: [], seenAt: null };

// "O'qilgan" holati endi bazada saqlanadi — eski brauzer kaliti tozalanadi
removeStorageKeys(["hatify_notif_seen_at"]);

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
        <MdNotificationsNone />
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
                      <MdCampaign />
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
    <section className="home-resume-banner" aria-label="Tugallanmagan jonli o'yin">
      <span className="home-resume-icon" aria-hidden="true">
        <Hourglass size={19} strokeWidth={2.1} />
      </span>
      <p className="home-resume-text">
        Jonli o'yin tugamagan — <strong>PIN {saved.pin}</strong>
      </p>
      <Link to={`/live/${saved.pin}`} className="home-resume-btn">
        <Play size={15} strokeWidth={2.2} aria-hidden="true" />
        <span>Davom etish</span>
      </Link>
    </section>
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
        <Garland />
        <Link to="/" className="home-logo" aria-label="Hatify bosh sahifa">
          <img src={hatifyLogo} alt="Hatify" />
          <SantaHat variant="wordmark" />
        </Link>

        <div className="header-action">
          <SnowToggle />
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

      <LiveResumeBanner />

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

        {/* AI: slayd yoki PDF'dan viktorina — QuizBuilder "Slayddan" oynasi ochiq holda ochiladi */}
        <Link to="/quiz/builder?ai=slides" className="home-ai-slides">
          <span className="home-ai-slides-icon" aria-hidden="true">
            <IoDocumentTextOutline />
          </span>
          <span className="home-ai-slides-text">
            <strong>
              Slayddan viktorina <span className="home-ai-slides-badge">✨ Yangi</span>
            </strong>
            <span>PowerPoint yoki PDF yuklang — AI undan savollar tuzib beradi</span>
          </span>
          <span className="home-ai-slides-btn">
            Boshlash <IoArrowForward aria-hidden="true" />
          </span>
        </Link>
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
