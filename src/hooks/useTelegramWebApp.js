import { useEffect, useState, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { loginWithTelegramWebApp } from "../api/authApi.js";
import {
  getAuthToken,
  getStoredAuthUser,
  setAuthSession,
} from "../utils/authSession.js";
import { useTheme } from "../theme/theme.js";
import {
  getTelegramAuthPending,
  getTelegramBackGuard,
  setTelegramAuthPending,
  subscribeTelegramAuthPending,
  subscribeTelegramBackGuard,
  supportsVersion,
  whenTelegramWebApp,
} from "../telegram/telegramWebApp.js";
import {
  clearPendingTelegramRegistration,
  savePendingTelegramRegistration,
} from "../telegram/pendingRegistration.js";

// SDK yuklanmasa yoki server javob bermasa, yuklanish ekrani shundan uzoq turmaydi
const AUTH_PENDING_TIMEOUT_MS = 8000;

// Yangi foydalanuvchi shu sahifalarda bo'lsa, darhol ro'yxatdan o'tishga o'tkaziladi.
// /live (PIN bilan o'yinga qo'shilish) va boshqa sahifalar to'xtatilmaydi.
const REGISTER_REDIRECT_PATHS = new Set(["/", "/login"]);

/** Mini App'da avtomatik kirish hali tugamaganmi (Router yuklanish ekrani uchun). */
export function useTelegramAuthPending() {
  return useSyncExternalStore(subscribeTelegramAuthPending, getTelegramAuthPending, () => false);
}

// Kompyuterdagi Telegram ilovalari — u yerda mini ilova to'liq ekranda ochiladi
const DESKTOP_PLATFORMS = new Set(["tdesktop", "macos"]);

const THEME_COLORS = {
  light: { header: "#ffffff", background: "#ffffff" },
  dark: { header: "#212121", background: "#212121" },
};

/** Ilova ichida orqaga qaytish mumkinmi (React Router har bir yozuvga idx qo'yadi). */
function hasInAppHistory() {
  return (window.history.state?.idx ?? 0) > 0;
}

/**
 * Telegram Mini App integratsiyasi:
 * - ready() + expand(): ilova to'liq balandlikda ochiladi
 * - BackButton: sarlavhadagi "orqaga" tugmasi va Android'dagi tizim
 *   "orqaga" tugmasi bitta sahifa orqaga qaytaradi. Qaytadigan joy qolmaganda
 *   tugma yashiriladi — shunda Telegram odatdagidek ilovani yopadi.
 * - Sarlavha va fon ranglari sayt mavzusiga moslashadi.
 */
export function useTelegramWebApp() {
  const [webApp, setWebApp] = useState(null);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { theme } = useTheme();

  useEffect(() => {
    let cancelled = false;
    // Himoya: nima bo'lishidan qat'i nazar, yuklanish ekrani cheksiz turib qolmaydi
    const pendingTimer = setTimeout(() => setTelegramAuthPending(false), AUTH_PENDING_TIMEOUT_MS);
    whenTelegramWebApp().then((app) => {
      if (cancelled) return;
      if (!app) {
        setTelegramAuthPending(false);
        return;
      }
      app.ready();
      app.expand();
      setWebApp(app);
    });
    return () => {
      cancelled = true;
      clearTimeout(pendingTimer);
    };
  }, []);

  // Mini ilova ochilganda foydalanuvchi o'zining Telegram akkaunti bilan avtomatik kiradi.
  // initData'ni Telegram imzolaydi, server uni tekshiradi — soxtalashtirib bo'lmaydi.
  useEffect(() => {
    if (!webApp) return;
    const telegramId = String(webApp.initDataUnsafe?.user?.id || "");
    if (!webApp.initData || !telegramId) {
      setTelegramAuthPending(false);
      return;
    }
    const storedUser = getStoredAuthUser(null);
    // Allaqachon aynan shu Telegram akkaunti bilan kirilgan — hech narsa qilinmaydi
    if (getAuthToken() && String(storedUser?.telegramId || "") === telegramId) {
      setTelegramAuthPending(false);
      return;
    }
    // Telegram'ga bog'lanmagan (masalan, faqat Google bilan kirilgan) akkaunt ochiq bo'lsa,
    // u jimgina boshqa akkauntga almashtirilmaydi. Boshqa Telegram akkaunti bilan kirilgan
    // bo'lsa esa (bitta qurilmada boshqa odam) — joriy Telegram foydalanuvchisiga o'tiladi.
    if (getAuthToken() && storedUser && !storedUser.telegramId) {
      setTelegramAuthPending(false);
      return;
    }

    let cancelled = false;
    loginWithTelegramWebApp(webApp.initData)
      .then((res) => {
        if (cancelled || !res?.success) return;
        if (!res.isNewUser && res.token) {
          clearPendingTelegramRegistration();
          setAuthSession(res.token, res.user);
          // Boshqa akkauntdan o'tilgan bo'lishi mumkin — eski ma'lumotlar qayta yuklansin
          queryClient.invalidateQueries();
          return;
        }
        if (res.isNewUser && res.token && res.secret) {
          // Ro'yxatdan o'tmagan: Telegram tasdiqlagan, faqat ism va ta'lim bosqichlari qoladi.
          // Bosh sahifa yoki login'da bo'lsa — darhol shu bosqichlarga o'tkaziladi.
          // /live kabi sahifalardan (PIN bilan o'yin) majburan olib ketilmaydi: ma'lumot
          // saqlanadi va "Kirish" bosilganda login shu bosqichdan boshlanadi.
          const telegramRegistration = {
            token: res.token,
            secret: res.secret,
            telegramData: res.telegramData,
          };
          savePendingTelegramRegistration(telegramRegistration);
          if (REGISTER_REDIRECT_PATHS.has(window.location.pathname)) {
            navigate("/login", {
              replace: window.location.pathname === "/login",
              state: { telegramRegistration },
            });
          }
        }
      })
      .catch(() => {
        // Tasdiqlanmasa foydalanuvchi odatdagidek saytdan kiradi
      })
      .finally(() => {
        if (!cancelled) setTelegramAuthPending(false);
      });
    return () => {
      cancelled = true;
    };
  }, [webApp, navigate, queryClient]);

  // Orqaga tugmasi bosilganda: tarixda bo'lsa bitta orqaga, bo'lmasa bosh sahifaga
  useEffect(() => {
    if (!webApp || !supportsVersion(webApp, "6.1")) return;
    const goBack = () => {
      if (hasInAppHistory()) navigate(-1);
      else if (window.location.pathname !== "/") navigate("/", { replace: true });
      else webApp.close();
    };
    const handleBack = () => {
      const guard = getTelegramBackGuard();
      if (!guard) return goBack();
      // Jonli o'yin kabi sahifalarda avval Telegram'ning o'z tasdiqlash oynasi
      const onAnswer = (ok) => {
        if (ok && !guard.onConfirm?.()) goBack();
      };
      if (supportsVersion(webApp, "6.2")) webApp.showConfirm(guard.message, onAnswer);
      else onAnswer(window.confirm(guard.message));
    };
    webApp.BackButton.onClick(handleBack);
    return () => webApp.BackButton.offClick(handleBack);
  }, [webApp, navigate]);

  // Har bir sahifa almashganda tugmani ko'rsatish / yashirish
  useEffect(() => {
    if (!webApp || !supportsVersion(webApp, "6.1")) return;
    if (hasInAppHistory() || location.pathname !== "/") webApp.BackButton.show();
    else webApp.BackButton.hide();
  }, [webApp, location.key, location.pathname]);

  // Tasdiqlash faol bo'lsa, mini ilovani yopishda (pastga surish, ✕) ham so'ralsin
  useEffect(() => {
    if (!webApp || !supportsVersion(webApp, "6.2")) return;
    const sync = (guard) => {
      if (guard) webApp.enableClosingConfirmation();
      else webApp.disableClosingConfirmation();
    };
    sync(getTelegramBackGuard());
    return subscribeTelegramBackGuard(sync);
  }, [webApp]);

  // Kompyuterda to'liq ekran (Bot API 8.0+). To'liq ekranda Telegram tugmalari sahifa
  // tepasiga tushadi — shu balandlik --tg-top-inset orqali CSS'ga beriladi.
  useEffect(() => {
    if (!webApp || !supportsVersion(webApp, "8.0")) return;
    const root = document.documentElement;
    const sync = () => {
      const top = webApp.isFullscreen
        ? (webApp.safeAreaInset?.top || 0) + (webApp.contentSafeAreaInset?.top || 0)
        : 0;
      root.style.setProperty("--tg-top-inset", `${top}px`);
      root.classList.toggle("tg-fullscreen", Boolean(webApp.isFullscreen));
    };
    const events = ["fullscreenChanged", "safeAreaChanged", "contentSafeAreaChanged"];
    sync();
    events.forEach((name) => webApp.onEvent(name, sync));
    if (DESKTOP_PLATFORMS.has(webApp.platform) && !webApp.isFullscreen) {
      try {
        webApp.requestFullscreen();
      } catch {
        // eski klient — oddiy oynada qoladi
      }
    }
    return () => {
      events.forEach((name) => webApp.offEvent(name, sync));
      root.style.removeProperty("--tg-top-inset");
      root.classList.remove("tg-fullscreen");
    };
  }, [webApp]);

  // Telegram sarlavhasi va foni sayt mavzusiga mos bo'lsin
  useEffect(() => {
    if (!webApp || !supportsVersion(webApp, "6.1")) return;
    const colors = THEME_COLORS[theme] || THEME_COLORS.light;
    try {
      webApp.setHeaderColor(colors.header);
      webApp.setBackgroundColor(colors.background);
      if (supportsVersion(webApp, "7.10")) webApp.setBottomBarColor(colors.background);
    } catch {
      // eski klientlar ba'zi ranglarni qo'llab-quvvatlamaydi
    }
  }, [webApp, theme]);

  return webApp;
}
