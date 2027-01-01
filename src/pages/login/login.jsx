import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FaTelegram } from "react-icons/fa";
import { IoIosArrowBack } from "react-icons/io";
import { toast } from "../../components/Toast/toast.js";
import {
  initTelegramSession,
  checkTelegramSession,
  loginWithTelegramWebApp,
  loginWithGoogle,
} from "../../api/authApi.js";
import {
  clearPendingLogin,
  expireRegistration,
  readRegistration,
  readWaiting,
  saveWaiting,
  startRegistration,
} from "../../auth/pendingLogin.js";
import logoDark from "../../assets/images/logo/hatify_black_logo.png";
import logoLight from "../../assets/images/logo/hatify_white_logo.png";
import telegramImg from "../../assets/images/icons/telegram.png";
import { useTheme } from "../../theme/theme.js";
import { isInstalledApp } from "../../app/installedApp.js";
import { getTelegramWebApp } from "../../telegram/telegramWebApp.js";
import { setAuthSession } from "../../utils/authSession.js";
import GoogleSignInButton from "./GoogleSignInButton.jsx";
import RegistrationSteps from "./RegistrationSteps.jsx";
import { getPollDelay } from "./pollDelay.js";
import "./login.css";

const POLL_FIRST_DELAY_MS = 1500;
/** Botga o'tish havolasi bosilgach, foydalanuvchi qaytishini kutmasdan tekshirish. */
const POLL_AFTER_BOT_OPEN_MS = 1200;

/** Sessiya ochiladi; qaysi sahifaga qaytishni LoginRoute hal qiladi (router.jsx). */
function finishLogin({ token, user }, message) {
  clearPendingLogin();
  setAuthSession(token, user);
  toast.success(message);
}

const welcomeBack = (res) => finishLogin(res, `Xush kelibsiz! ${res.user?.firstName || "Foydalanuvchi"} 🎉`);

/**
 * Botdagi tasdiqni kutadi: javob kelguncha navbatma-navbat tekshiradi, foydalanuvchi saytga
 * qaytishi bilan darhol. Kirish tugasa onVerified(res), muddati o'tsa onExpired() chaqiriladi.
 */
function useTelegramConfirmation(waiting, { onVerified, onExpired }) {
  const handlers = useRef({});
  const checkNowRef = useRef(() => {});
  useEffect(() => {
    handlers.current = { onVerified, onExpired };
  });

  useEffect(() => {
    if (!waiting) return undefined;
    const startedAt = Date.now();
    let active = true;
    let inFlight = false;
    let timer = null;

    const check = async () => {
      if (!active || inFlight) return;
      clearTimeout(timer);
      inFlight = true;
      let status = 0;
      try {
        const res = await checkTelegramSession(waiting.token, waiting.secret);
        if (!active) return;
        if (res.verified || res.expired) {
          active = false;
          if (res.verified) handlers.current.onVerified(res);
          else handlers.current.onExpired();
          return;
        }
      } catch (err) {
        if (!active) return;
        if (err?.code === "ACCOUNT_BANNED") {
          active = false;
          handlers.current.onExpired(err.message);
          return;
        }
        status = err?.status;
      } finally {
        inFlight = false;
      }
      timer = setTimeout(check, getPollDelay({ waitedMs: Date.now() - startedAt, hidden: document.hidden, status }));
    };

    const checkOnReturn = () => {
      if (!document.hidden) check();
    };
    checkNowRef.current = check;
    timer = setTimeout(check, POLL_FIRST_DELAY_MS);
    window.addEventListener("focus", checkOnReturn);
    document.addEventListener("visibilitychange", checkOnReturn);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("focus", checkOnReturn);
      document.removeEventListener("visibilitychange", checkOnReturn);
    };
  }, [waiting]);

  return useCallback(() => checkNowRef.current(), []);
}

function MethodChoice({ expired, busy, onTelegram, onGoogleToken }) {
  const { isDark } = useTheme();
  return (
    <div className="login-action">
      <div className="login-header">
        <div className="login-logo-img">
          <img src={isDark ? logoLight : logoDark} alt="Hatify" draggable="false" />
        </div>
        <h2>{expired ? "Vaqt tugadi" : "Xush kelibsiz!"}</h2>
        <p>
          {expired
            ? "Yozganlaringiz saqlandi. Xuddi shu hisob bilan qayta kiring va davom eting."
            : (
              <>
                Telegram yoki Google orqali davom eting.
                <br />
                O'zingiz uchun qulay usulni tanlang.
              </>
            )}
        </p>
      </div>

      <button type="button" onClick={onTelegram} className="btn-telegram" disabled={Boolean(busy)}>
        {busy === "telegram" ? <span className="ui-spinner" aria-hidden="true" /> : <FaTelegram />}
        {busy === "telegram" ? "Yuklanmoqda..." : "Telegram orqali kirish"}
      </button>
      <GoogleSignInButton onAccessToken={onGoogleToken} disabled={Boolean(busy)} loading={busy === "google"} />
      {isInstalledApp() && (
        <Link to="/live" className="ui-btn ui-btn--ghost">
          Hisobsiz, PIN bilan o'ynash
        </Link>
      )}
    </div>
  );
}

function TelegramWaiting({ botUrl, onOpenBot, onBack }) {
  return (
    <div className="telegram-login">
      <img src={telegramImg} alt="" />
      <h2>Telegram orqali kirish</h2>
      <ol className="login-tg-steps">
        <li>Pastdagi tugma orqali Telegram botni oching.</li>
        <li>
          Botda <b>Start</b> tugmasini bosing.
        </li>
        <li>
          Bot yuborgan xabarda <b>“✅ Ha, bu men”</b> tugmasini bosing.
        </li>
        <li>Shu sahifaga qayting, kirish o'zi davom etadi.</li>
      </ol>
      <a href={botUrl} target="_blank" rel="noopener noreferrer" className="login-tg-btn" onClick={onOpenBot}>
        <FaTelegram />
        Telegram botga o'tish
      </a>
      <button type="button" className="back-login-btn" onClick={onBack}>
        <IoIosArrowBack aria-hidden="true" />
        Orqaga
      </button>
    </div>
  );
}

function Login() {
  const location = useLocation();
  // Saqlangan holatdan davom etadi: Mini App tasdiqlagan yangi foydalanuvchi, yangilangan sahifa
  // yoki Telegram'dan qaytganda qayta yuklangan tab
  const [registration, setRegistration] = useState(
    () => readRegistration() || location.state?.telegramRegistration || null,
  );
  const [waiting, setWaiting] = useState(() => (registration ? null : readWaiting()));
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(""); // "telegram" | "google" | ""

  const beginRegistration = (provider, session) => {
    setWaiting(null);
    setExpired(false);
    setRegistration(startRegistration(provider, session));
  };

  const stopWaiting = () => {
    saveWaiting(null);
    setWaiting(null);
  };

  const checkNow = useTelegramConfirmation(waiting, {
    onVerified: (res) => {
      if (res.isNewUser) beginRegistration("telegram", { ...waiting, person: res.telegramData });
      else welcomeBack(res);
    },
    onExpired: (message) => {
      stopWaiting();
      toast.info(message || "Kirish havolasining muddati tugadi. Qaytadan urinib ko'ring.");
    },
  });

  /** Kirish so'rovini yuboradi: tugma band bo'ladi, xato bo'lsa xabar chiqadi. */
  const attempt = async (provider, action) => {
    if (busy) return;
    setBusy(provider);
    try {
      await action();
    } catch (err) {
      toast.error(err?.message || "Server bilan bog'lanishda xatolik yuz berdi.");
    } finally {
      setBusy("");
    }
  };

  const handleTelegram = () =>
    attempt("telegram", async () => {
      // Telegram Mini App ichida botga yubormasdan, Telegram imzolagan initData bilan kiriladi
      const webApp = getTelegramWebApp();
      if (webApp) {
        const res = await loginWithTelegramWebApp(webApp.initData);
        if (res.isNewUser) beginRegistration("telegram", { ...res, person: res.telegramData });
        else welcomeBack(res);
        return;
      }
      const { token, secret, botUrl } = await initTelegramSession();
      const next = { token, secret, botUrl };
      saveWaiting(next);
      setWaiting(next);
    });

  const handleGoogleToken = (accessToken) =>
    attempt("google", async () => {
      const res = await loginWithGoogle(accessToken);
      if (res.isNewUser) beginRegistration("google", { ...res, person: res.googleData });
      else welcomeBack(res);
    });

  return (
    <div className="login-card">
      {registration ? (
        <RegistrationSteps
          key={registration.token}
          registration={registration}
          onDone={(res) => finishLogin(res, "Ro'yxatdan o'tdingiz! 🎉")}
          onExpired={() => {
            expireRegistration();
            setRegistration(null);
            setExpired(true);
          }}
          onCancel={() => {
            clearPendingLogin();
            setRegistration(null);
          }}
        />
      ) : waiting ? (
        <TelegramWaiting
          botUrl={waiting.botUrl}
          onOpenBot={() => setTimeout(checkNow, POLL_AFTER_BOT_OPEN_MS)}
          onBack={stopWaiting}
        />
      ) : (
        <MethodChoice expired={expired} busy={busy} onTelegram={handleTelegram} onGoogleToken={handleGoogleToken} />
      )}
    </div>
  );
}

export default Login;
