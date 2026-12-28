import { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Router from "./router/router.jsx";
import Navbar from "./pages/navbar/navbar.jsx";
import Toaster from "./components/Toast/Toaster.jsx";
import Snowfall from "./components/NewYear/Snowfall.jsx";
import { NEW_YEAR_ACTIVE, useSnowEnabled } from "./season/newYear.js";
import { getMe } from "./api/authApi.js";
import { getAuthToken, setAuthSession } from "./utils/authSession.js";
import { usePresenceSocket } from "./hooks/usePresenceSocket.js";
import { useAuthToken } from "./hooks/useAuth.js";
import { useTelegramWebApp } from "./hooks/useTelegramWebApp.js";
import { ACTIVE_HOST_SESSION_KEY } from "./pages/quiz/activeHostSession.js";
import {
  isFullscreenRoute,
  isLandingRoute,
  isLiveGameRoute,
  isSnowFreeRoute,
} from "./router/routeConfig.js";
import "./App.css";

// Logout bo'lganda tozalanadigan, foydalanuvchiga tegishli so'rov keshlari
const USER_SCOPED_QUERY_KEYS = [
  "userProfile",
  "myQuizGames",
  "otherUserProfile",
  "ratings", // javobda joriy foydalanuvchining o'rni (me) bor
  "proStatus",
  "gameReports",
  "siteNotifications", // o'qilgan holati foydalanuvchiga bog'liq
  ACTIVE_HOST_SESSION_KEY, // boshqa foydalanuvchiga "Davom etish" ko'rinmasin
];
const SIDEBAR_STATE_KEY = "hatify_sidebar_collapsed";

function readSidebarState() {
  try {
    return window.localStorage?.getItem(SIDEBAR_STATE_KEY) === "1";
  } catch {
    return false;
  }
}

function App() {
  const location = useLocation();
  const [isCollapsed, setIsCollapsed] = useState(readSidebarState);

  const queryClient = useQueryClient();
  const token = useAuthToken();
  const prevTokenRef = useRef(token);
  const snowEnabled = useSnowEnabled();

  usePresenceSocket(location.pathname, {
    enabled: !isLiveGameRoute(location.pathname),
  });
  // Telegram Mini App: orqaga tugmasi, to'liq ekran va mavzu ranglari
  useTelegramWebApp();

  // Logout bo'lganda oldingi foydalanuvchiga tegishli keshni tozalash
  // (aks holda keyingi login qilgan foydalanuvchi eski profil ma'lumotlarini ko'rib qolishi mumkin)
  useEffect(() => {
    if (prevTokenRef.current && !token) {
      for (const key of USER_SCOPED_QUERY_KEYS) {
        queryClient.removeQueries({ queryKey: [key] });
      }
    }
    prevTokenRef.current = token;
  }, [token, queryClient]);

  // Sessiyani server bilan sinxronlash (cookie orqali tiklash ham shu yerda).
  // "userProfile" kaliti profil sahifasi bilan umumiy — takroriy /me so'rovlari bo'lmaydi,
  // oyna fokusga qaytganda (staleTime o'tgach) XP kabi ma'lumotlar avtomatik yangilanadi.
  const { data: meResponse } = useQuery({
    queryKey: ["userProfile"],
    queryFn: getMe,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
    retry: false,
  });

  useEffect(() => {
    if (!meResponse?.success || !meResponse?.user) return;
    const resolvedToken = meResponse.token || getAuthToken();
    if (resolvedToken) setAuthSession(resolvedToken, meResponse.user);
  }, [meResponse]);

  // Sahifa almashganda yuqoriga qaytish. Havola mavjud bo'limga olib borsa (/imkoniyatlar#ai-tutor),
  // unga sahifaning o'zi o'tkazadi (LandingShell) — bu effekt undan keyin ishlagani uchun
  // o'sha joyni tepaga qaytarib yubormasligi kerak.
  useEffect(() => {
    const sectionId = window.location.hash.slice(1);
    if (sectionId && document.getElementById(sectionId)) return;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [location.pathname]);

  const toggleSidebar = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage?.setItem(SIDEBAR_STATE_KEY, next ? "1" : "0");
      } catch {
        // storage mavjud bo'lmasa holat faqat sessiya davomida saqlanadi
      }
      return next;
    });
  };

  const showNavbar =
    !isFullscreenRoute(location.pathname) &&
    !isLandingRoute(location.pathname, token);

  return (
    <div className="app-layout">
      <a href="#main-content" className="skip-link">
        Asosiy kontentga o'tish
      </a>
      <Toaster />
      {/* Yangi yil: qor barcha sahifalarda, faqat o'yin va muharrir ekranlarida o'chiq */}
      {NEW_YEAR_ACTIVE && snowEnabled && !isSnowFreeRoute(location.pathname) && (
        <Snowfall />
      )}
      {showNavbar && (
        <Navbar isCollapsed={isCollapsed} onToggle={toggleSidebar} />
      )}
      <main
        id="main-content"
        tabIndex={-1}
        className={`app-content ${!showNavbar ? "no-navbar" : ""}`}
      >
        <Router />
      </main>
    </div>
  );
}

export default App;
