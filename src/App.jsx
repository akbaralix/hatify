import { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import Router from "./router/router.jsx";
import Navbar from "./pages/navbar/navbar.jsx";
import { getMe } from "./api/authApi.js";
import { getAuthToken, setAuthSession } from "./utils/authSession.js";
import { usePresenceSocket } from "./hooks/usePresenceSocket.js";
import { useAuthToken } from "./hooks/useAuth.js";
import { isFullscreenRoute } from "./router/routeConfig.js";
import "./App.css";

// Logout bo'lganda tozalanadigan, foydalanuvchiga tegishli so'rov keshlari
const USER_SCOPED_QUERY_KEYS = [
  "userProfile",
  "myQuizGames",
  "otherUserProfile",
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

  usePresenceSocket(location.pathname);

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

  // Sahifa almashganda yuqoriga qaytish
  useEffect(() => {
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

  const showNavbar = !isFullscreenRoute(location.pathname);

  return (
    <div className="app-layout">
      <a href="#main-content" className="skip-link">
        Asosiy kontentga o'tish
      </a>
      <ToastContainer
        position="top-right"
        autoClose={3000}
        newestOnTop
        closeOnClick
        pauseOnFocusLoss
        draggable
        pauseOnHover
        theme="colored"
        limit={3}
        style={{ zIndex: 999999 }}
      />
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
