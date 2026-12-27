import { TbBackpack, TbChalkboard, TbSchool } from "react-icons/tb";
import { useState, useEffect, useRef } from "react";
import { useNavigate, Navigate, useLocation } from "react-router-dom";
import { FaTelegram, FaSpinner } from "react-icons/fa";
import { MdAddAPhoto } from "react-icons/md";
import { IoIosArrowBack } from "react-icons/io";
import { toast } from "../../components/Toast/toast.js";
import {
  initTelegramSession,
  checkTelegramSession,
  loginWithTelegramWebApp,
  registerTelegramUser,
  loginWithGoogle,
  registerGoogleUser,
} from "../../api/authApi.js";
import GoogleSignInButton from "./GoogleSignInButton.jsx";
import logoDark from "../../assets/images/logo/hatify_black_logo.png";
import logoLight from "../../assets/images/logo/hatify_white_logo.png";
import { SantaHat } from "../../components/NewYear/NewYearDecor.jsx";
import { useTheme } from "../../theme/theme.js";
import telegramImg from "../../assets/images/icons/telegram.png";
import "./login.css";
import ModalOverlay from "../../components/ModalOverlay/ModalOverlay.jsx";
import { getAuthToken, setAuthSession } from "../../utils/authSession.js";
import {
  clearPendingTelegramRegistration,
  readPendingTelegramRegistration,
  savePendingTelegramRegistration,
} from "../../telegram/pendingRegistration.js";
import { getTelegramWebApp } from "../../telegram/telegramWebApp.js";
import {
  DEFAULT_AVATAR_IMAGES,
  DEFAULT_USER_AVATAR as defaultUserPic,
} from "../../utils/defaultAvatars.js";
import AvatarPicker from "./AvatarPicker.jsx";
import { getPollDelay } from "./pollDelay.js";

// Ro'yxatdan o'tishda boshlang'ich rasm — neytral siluet; karuselda birinchi turadi
const AVATAR_CHOICES = [defaultUserPic, ...DEFAULT_AVATAR_IMAGES];


const POLL_FIRST_DELAY_MS = 1500;
/** Botga o'tish havolasi bosilgach, foydalanuvchi qaytishini kutmasdan tekshirish. */
const POLL_AFTER_BOT_OPEN_MS = 1200;
const REDIRECT_DELAY_MS = 600;
const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 30;

const STUDY_OPTIONS = [
  {
    value: "institut",
    tile: "violet",
    Icon: TbSchool,
    title: "Institut / Universitet",
    description: "Oliy ta'lim talabalari uchun",
  },
  {
    value: "maktab",
    tile: "blue",
    Icon: TbBackpack,
    title: "O'quvchi",
    description: "Umumta'lim maktabi o'quvchilari uchun",
  },
  {
    value: "ustoz",
    tile: "orange",
    Icon: TbChalkboard,
    title: "Ustoz",
    description: "O'qituvchi va murabbiylar uchun",
  },
];

// Ustozlar uchun kurs/sinf so'ralmaydi
const COURSE_OPTIONS = {
  institut: {
    title: "Nechinchi kursda o‘qiysiz?",
    courses: ["1-kurs", "2-kurs", "3-kurs", "4-kurs", "5-kurs", "6-kurs"],
  },
  maktab: {
    title: "Nechinchi sinfda o‘qiysiz?",
    courses: ["9-sinf", "10-sinf", "11-sinf"],
  },
};

/** Telegram'dagi "chiroyli" matematik shriftli harflarni oddiy lotin harflariga qaytaradi. */
const normalizeTelegramText = (text) => {
  if (!text) return "";
  return text
    .normalize("NFKC")
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, (char) => {
      const codePoint = char.codePointAt(0);
      if (codePoint >= 0x1d400 && codePoint <= 0x1d7ca) {
        const offset = (codePoint - 0x1d400) % 52;
        if (offset < 26) return String.fromCharCode(65 + offset);
        return String.fromCharCode(97 + offset - 26);
      }
      return char;
    })
    .trim();
};

function Login() {
  const { isDark } = useTheme();
  const logo = isDark ? logoLight : logoDark;
  const navigate = useNavigate();
  const token = getAuthToken();

  // Telegram Mini App'dan kelgan, Telegram tasdiqlagan yangi foydalanuvchi
  // (useTelegramWebApp): darhol ism-familiya bosqichidan boshlanadi
  const location = useLocation();
  const [webAppRegistration] = useState(
    () =>
      location.state?.telegramRegistration || readPendingTelegramRegistration(),
  );

  // Step holatlari: 0 = tanlov, 1 = ism/familiya, 2 = maktab/institut, 3 = kurs/sinf
  const [stepTelegram, setStepTelegram] = useState(false);
  const [loginStep, setLoginStep] = useState(() => (webAppRegistration ? 1 : 0));

  // Sessiya va Telegram ma'lumotlari
  const [sessionToken, setSessionToken] = useState(
    () => webAppRegistration?.token || "",
  );
  // Login sessiyasining maxfiy kaliti: faqat shu brauzerda, xotirada saqlanadi
  const [sessionSecret, setSessionSecret] = useState(
    () => webAppRegistration?.secret || "",
  );
  // Yangi foydalanuvchi qaysi usul bilan keldi: bosqichlar oxirida shu endpointga yuboriladi
  const [authProvider, setAuthProvider] = useState("telegram");
  const [botUrl, setBotUrl] = useState("");
  const [isWaitingTg, setIsWaitingTg] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [telegramInfo, setTelegramInfo] = useState(() => ({
    telegramId: webAppRegistration?.telegramData?.telegramId || "",
    username: webAppRegistration?.telegramData?.username || "",
  }));

  const [userData, setUserData] = useState(() => ({
    firstName: normalizeTelegramText(
      webAppRegistration?.telegramData?.firstName || "",
    ),
    lastName: normalizeTelegramText(
      webAppRegistration?.telegramData?.lastName || "",
    ),
    profilePic: defaultUserPic,
    studyPlace: "", // "institut" | "maktab" | "ustoz"
    course: "", // "1-kurs", "9-sinf" va h.k.
  }));

  const pollingRef = useRef(null);
  const navTimerRef = useRef(null);
  const activeTokenRef = useRef("");
  const inFlightRef = useRef(false);
  const pollNowRef = useRef(null);

  // Pollingni tozalash
  const stopPolling = () => {
    activeTokenRef.current = "";
    inFlightRef.current = false;
    pollNowRef.current = null;
    if (pollingRef.current) {
      clearTimeout(pollingRef.current);
      pollingRef.current = null;
    }
    setIsWaitingTg(false);
  };

  useEffect(() => {
    return () => {
      stopPolling();
      if (navTimerRef.current) {
        clearTimeout(navTimerRef.current);
        navTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!stepTelegram || !isWaitingTg) return;

    const handleResumeCheck = () => {
      if (
        document.visibilityState === "visible" &&
        activeTokenRef.current &&
        typeof pollNowRef.current === "function"
      ) {
        pollNowRef.current();
      }
    };

    window.addEventListener("focus", handleResumeCheck);
    document.addEventListener("visibilitychange", handleResumeCheck);

    return () => {
      window.removeEventListener("focus", handleResumeCheck);
      document.removeEventListener("visibilitychange", handleResumeCheck);
    };
  }, [stepTelegram, isWaitingTg]);

  // Telegram Mini App ichida: botga yubormasdan, Telegram imzolagan initData bilan kirish.
  // Avtomatik kirish o'tmay qolgan bo'lsa (tarmoq, eskirgan sessiya) ham shu yo'l ishlaydi.
  const handleTelegramWebAppAuth = async (webApp) => {
    setLoading(true);
    try {
      const res = await loginWithTelegramWebApp(webApp.initData);
      if (!res?.success) {
        toast.error(res?.message || "Telegram orqali kirib bo'lmadi.");
        return;
      }
      if (!res.isNewUser && res.token) {
        clearPendingTelegramRegistration();
        setAuthSession(res.token, res.user);
        toast.success(`Xush kelibsiz! ${res.user?.firstName || "Foydalanuvchi"} 🎉`);
        navigate("/", { replace: true });
        return;
      }
      if (res.isNewUser && res.token && res.secret && res.telegramData) {
        savePendingTelegramRegistration({
          token: res.token,
          secret: res.secret,
          telegramData: res.telegramData,
        });
        setSessionToken(res.token);
        setSessionSecret(res.secret);
        setTelegramInfo({
          telegramId: res.telegramData.telegramId,
          username: res.telegramData.username || "",
        });
        setUserData((prev) => ({
          ...prev,
          firstName: normalizeTelegramText(res.telegramData.firstName || ""),
          lastName: normalizeTelegramText(res.telegramData.lastName || ""),
        }));
        setLoginStep(1);
      }
    } catch (err) {
      toast.error(err.message || "Telegram orqali kirishda xatolik yuz berdi.");
    } finally {
      setLoading(false);
    }
  };

  // Telegram login jarayonini boshlash
  const handleStartTelegramAuth = async () => {
    if (loading) return;
    setAuthProvider("telegram");
    const webApp = getTelegramWebApp();
    if (webApp) {
      stopPolling();
      await handleTelegramWebAppAuth(webApp);
      return;
    }
    stopPolling();
    setSessionToken("");
    setSessionSecret("");
    setBotUrl("");
    setLoading(true);

    try {
      const res = await initTelegramSession();
      if (res?.success && res?.token && res?.secret && res?.botUrl) {
        setSessionToken(res.token);
        setSessionSecret(res.secret);
        setBotUrl(res.botUrl);
        setStepTelegram(true);
        startPolling(res.token, res.secret);
      } else {
        toast.error(res?.message || "Telegram sessiyasini boshlab bo'lmadi.");
      }
    } catch (err) {
      toast.error(
        err.message || "Server bilan bog'lanishda xatolik yuz berdi.",
      );
    } finally {
      setLoading(false);
    }
  };

  // Backenddan Telegram tasdiqlanganini navbatma-navbat tekshirib turish
  const startPolling = (currentToken, currentSecret) => {
    stopPolling();
    activeTokenRef.current = currentToken;
    setIsWaitingTg(true);
    const startedAt = Date.now();

    const scheduleNext = (delayMs) => {
      if (activeTokenRef.current !== currentToken) return;
      if (pollingRef.current) {
        clearTimeout(pollingRef.current);
      }
      pollingRef.current = setTimeout(() => {
        runCheck();
      }, delayMs);
    };

    const runCheck = async () => {
      if (activeTokenRef.current !== currentToken || inFlightRef.current) {
        return;
      }

      if (pollingRef.current) {
        clearTimeout(pollingRef.current);
        pollingRef.current = null;
      }

      inFlightRef.current = true;
      let errorStatus = 0;
      let shouldContinue = true;

      try {
        const res = await checkTelegramSession(currentToken, currentSecret);
        if (activeTokenRef.current !== currentToken) return;

        if (res.expired || res.notFound) {
          shouldContinue = false;
          stopPolling();
          setStepTelegram(false);
          toast.info(
            res.notFound
              ? "Login sessiyasi eskirgan. Iltimos, qaytadan urinib ko'ring."
              : "Login havolasining muddati tugadi. Iltimos, qaytadan urinib ko'ring.",
          );
          return;
        }

        if (res.verified) {
          shouldContinue = false;
          stopPolling();

          if (!res.isNewUser && res.token) {
            // 1. Foydalanuvchi allaqachon ro'yxatdan o'tgan -> To'g'ridan-to'g'ri tizimga kiradi
            setAuthSession(res.token, res.user);
            toast.success(
              `Xush kelibsiz! ${res.user?.firstName || "Foydalanuvchi"} 🎉`,
            );
            navTimerRef.current = setTimeout(() => {
              navigate("/");
            }, REDIRECT_DELAY_MS);
          } else if (res.isNewUser && res.telegramData) {
            // 2. Foydalanuvchi yangi -> Bosqichlarga (step) o'tadi
            setTelegramInfo({
              telegramId: res.telegramData.telegramId,
              username: res.telegramData.username || "",
            });
            setUserData((prev) => ({
              ...prev,
              firstName: normalizeTelegramText(
                res.telegramData.firstName || "",
              ),
              lastName: normalizeTelegramText(res.telegramData.lastName || ""),
              profilePic:
                res.telegramData.profilePic ||
                prev.profilePic ||
                defaultUserPic,
            }));
            setStepTelegram(false);
            setLoginStep(1); // Ism-familiya to'ldirish bosqichiga o'tish
          }
          return;
        }
      } catch (error) {
        if (activeTokenRef.current !== currentToken) return;
        if (
          error?.status === 404 ||
          error?.status === 410 ||
          error?.message?.includes("topilmadi")
        ) {
          shouldContinue = false;
          stopPolling();
          setStepTelegram(false);
          toast.info(
            "Login sessiyasi eskirgan. Qaytadan kirish tugmasini bosing.",
          );
          return;
        }
        errorStatus = error?.status;
      } finally {
        inFlightRef.current = false;
        if (shouldContinue && activeTokenRef.current === currentToken) {
          scheduleNext(
            getPollDelay({
              waitedMs: Date.now() - startedAt,
              hidden: document.hidden,
              status: errorStatus,
            }),
          );
        }
      }
    };

    pollNowRef.current = runCheck;
    scheduleNext(POLL_FIRST_DELAY_MS);
  };

  // Google orqali kirish: Google oynasi bergan access token serverda tekshiriladi
  const handleGoogleAccessToken = async (accessToken) => {
    if (loading) return;
    setAuthProvider("google");
    stopPolling();
    setStepTelegram(false);
    setLoading(true);
    try {
      const res = await loginWithGoogle(accessToken);
      if (res?.success && !res.isNewUser && res.token) {
        setAuthSession(res.token, res.user);
        toast.success(`Xush kelibsiz! ${res.user?.firstName || "Foydalanuvchi"} 🎉`);
        navTimerRef.current = setTimeout(() => {
          navigate("/");
        }, REDIRECT_DELAY_MS);
      } else if (res?.success && res.isNewUser && res.token && res.secret) {
        // Yangi foydalanuvchi: Telegram'dagi kabi bosqichlardan o'tadi
        setSessionToken(res.token);
        setSessionSecret(res.secret);
        setUserData((prev) => ({
          ...prev,
          firstName: normalizeTelegramText(res.googleData?.firstName || ""),
          lastName: normalizeTelegramText(res.googleData?.lastName || ""),
        }));
        setLoginStep(1);
      } else {
        toast.error(res?.message || "Google orqali kirib bo'lmadi.");
      }
    } catch (err) {
      toast.error(err.message || "Google orqali kirishda xatolik yuz berdi.");
    } finally {
      setLoading(false);
    }
  };

  // Step 1: Ism va Familiyani tasdiqlash
  const handleStep1Next = (e) => {
    e.preventDefault();

    const firstName = userData.firstName.trim();
    const lastName = userData.lastName.trim();

    // Familiya ixtiyoriy, ism majburiy
    if (!firstName) {
      toast.warning("Iltimos, ismingizni kiriting.");
      return;
    }

    if (firstName.length > NAME_MAX_LENGTH || lastName.length > NAME_MAX_LENGTH) {
      toast.warning(`Ism yoki familiya ${NAME_MAX_LENGTH} ta belgidan oshmasligi kerak.`);
      return;
    }

    if (firstName.length < NAME_MIN_LENGTH || (lastName && lastName.length < NAME_MIN_LENGTH)) {
      toast.warning(`Ism va familiya ${NAME_MIN_LENGTH} ta belgidan kam bo'lmasligi kerak.`);
      return;
    }

    setLoginStep(2);
  };

  // Step 2: Maktab / Institut tanlash
  const handleStep2Next = () => {
    if (!userData.studyPlace) {
      toast.warning("Iltimos, ta'lim maskanini tanlang.");
      return;
    }
    if (userData.studyPlace === "ustoz") {
      handleCompleteRegistration("ustoz");
      return;
    }

    setLoginStep(3);
  };

  // Step 3: Yakuniy ro'yxatdan o'tish
  const handleCompleteRegistration = async (selectedCourse) => {
    if (loading) return;
    const finalCourse = selectedCourse || userData.course;
    if (!finalCourse) {
      toast.warning("Iltimos, o'quv bosqichingizni tanlang.");
      return;
    }

    setLoading(true);

    try {
      const profile = {
        token: sessionToken,
        secret: sessionSecret,
        firstName: userData.firstName,
        lastName: userData.lastName,
        profilePic: userData.profilePic,
        studyPlace: userData.studyPlace,
        course: finalCourse,
      };
      const res =
        authProvider === "google"
          ? await registerGoogleUser(profile)
          : await registerTelegramUser({
              ...profile,
              telegramId: telegramInfo.telegramId,
            });

      if (res.success && res.token) {
        clearPendingTelegramRegistration();
        setAuthSession(
          res.token,
          res.user
            ? {
                ...res.user,
                profilePic: res.user.profilePic || userData.profilePic,
              }
            : null,
        );
        toast.success("Ro'yxatdan o'tish muvaffaqiyatli yakunlandi! 🎉");
        navTimerRef.current = setTimeout(() => {
          navigate("/");
        }, REDIRECT_DELAY_MS);
      }
    } catch (err) {
      toast.error(err.message || "Ro'yxatdan o'tishda xatolik yuz berdi.");
    } finally {
      setLoading(false);
    }
  };

  // Agar allaqachon login qilingan bo'lsa, home sahifasiga o'tkazish
  if (token) {
    return <Navigate to="/" replace />;
  }

  // "Yuklanmoqda" faqat foydalanuvchi tanlagan usul tugmasida ko'rinadi
  const isTelegramLoading = loading && authProvider === "telegram";

  return (
    <div className="login-card">
      {/* DASTLABKI EKRAN (Kirish usuli tanlovi) */}
      {!stepTelegram && loginStep === 0 && (
        <div className="login-action">
          <div className="login-header">
            <div className="login-logo-img">
              <img src={logo} alt="Logo" draggable="false" />
              <SantaHat variant="wordmark" />
            </div>
            <h2>Xush kelibsiz!</h2>
            <p>Davom etish uchun kirish usulini tanlang.</p>
          </div>

          <button
            type="button"
            onClick={handleStartTelegramAuth}
            className="btn-telegram"
            disabled={loading}
          >
            {isTelegramLoading ? <span className="ui-spinner" aria-hidden="true" /> : <FaTelegram />}
            {isTelegramLoading ? "Yuklanmoqda..." : "Telegram orqali kirish"}
          </button>

          <GoogleSignInButton
            onAccessToken={handleGoogleAccessToken}
            disabled={loading}
            loading={loading && authProvider === "google"}
          />
        </div>
      )}

      {/* TELEGRAM BILAN KIRISH OYNASI (BOT LINK + KUTILMOQDA) */}
      {stepTelegram && loginStep === 0 && (
        <div className="telegram-login">
          <img src={telegramImg} alt="Telegram" />

          <h2>Telegram orqali kirish</h2>

          <p>
            Quyidagi tugmani bosing, Telegram botimizda <b>Start</b> ni, so'ng
            <b>“✅ Ha, bu men”</b> tugmasini bosing. Shunda akkauntingiz tizimga
            ulanadi.
          </p>

          <a
            href={botUrl || "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="login-tg-btn"
            aria-disabled={!botUrl || loading}
            onClick={(e) => {
              if (!botUrl || loading) {
                e.preventDefault();
                return;
              }
              setTimeout(() => {
                pollNowRef.current?.();
              }, POLL_AFTER_BOT_OPEN_MS);
            }}
          >
            <FaTelegram />
            Telegram botga o'tish
          </a>

          {isWaitingTg && (
            <div className="waiting-status-box">
              <FaSpinner className="spinner-icon" />
              <span>Botda kirishni tasdiqlashingiz kutilmoqda...</span>
            </div>
          )}

          <button
            type="button"
            className="back-login-btn"
            onClick={() => {
              stopPolling();
              setStepTelegram(false);
            }}
          >
            <IoIosArrowBack />
            Orqaga
          </button>
        </div>
      )}

      {/* STEP 1: ISM VA FAMILIYA (Yangi foydalanuvchilar uchun) */}
      {loginStep === 1 && (
        <form className="user-login-info" onSubmit={handleStep1Next}>
          <div className="step-badge">1 / 3 - Bosqich</div>
          <h2>Ma'lumotlaringizni kiriting</h2>
          <p className="step-subtitle">
            Platformada sizni qanday atashimizni xohlaysiz?
          </p>

          <div className="profil-set-img">
            {userData.profilePic ? (
              <img src={userData.profilePic} alt="Profil rasmi" />
            ) : null}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                setShowSuccessModal(true);
              }}
            >
              <MdAddAPhoto />
            </button>
          </div>

          <div className="login-form">
            <input
              value={userData.firstName}
              onChange={(e) =>
                setUserData({
                  ...userData,
                  firstName: e.target.value,
                })
              }
              type="text"
              placeholder=" "
              required
            />
            <label>Ismingiz</label>
          </div>

          <div className="login-form">
            <input
              value={userData.lastName}
              onChange={(e) =>
                setUserData({
                  ...userData,
                  lastName: e.target.value,
                })
              }
              type="text"
              placeholder=" "
            />
            <label>Familiyangiz (ixtiyoriy)</label>
          </div>

          <button type="submit" className="next-stemp-btn">
            Davom etish
          </button>
        </form>
      )}

      {/* STEP 2: MAKTAB YOKI INSTITUT */}
      {loginStep === 2 && (
        <div className="user-study">
          <div className="step-badge">2 / 3 - Bosqich</div>
          <h2>Hozir qayerda o‘qimoqdasiz?</h2>
          <p className="step-subtitle">
            O'zingizga mos darslik va viktorinalarni saralash uchun kerak.
          </p>

          {STUDY_OPTIONS.map(({ Icon, tile, ...option }) => (
            <div
              key={option.value}
              onClick={() =>
                setUserData({
                  ...userData,
                  studyPlace: option.value,
                  course: "",
                })
              }
              className={`study-option ${
                userData.studyPlace === option.value ? "active-study" : ""
              }`}
            >
              <span className={`ui-tile ui-tile--${tile}`} aria-hidden="true">
                <Icon />
              </span>
              <div className="study-info">
                <h4>{option.title}</h4>
                <p>{option.description}</p>
              </div>
            </div>
          ))}

          <button
            type="button"
            className="next-stemp-btn"
            disabled={!userData.studyPlace}
            onClick={handleStep2Next}
          >
            Davom etish
          </button>

          <button
            type="button"
            className="back-login-btn"
            onClick={() => setLoginStep(1)}
          >
            <IoIosArrowBack />
            Orqaga
          </button>
        </div>
      )}

      {/* STEP 3: KURS YOKI SINF */}
      {loginStep === 3 && (
        <div className="study-curses">
          <div className="step-badge">3 / 3 - Bosqich</div>

          {COURSE_OPTIONS[userData.studyPlace] && (
            <div className="study-curses-grid">
              <h3>{COURSE_OPTIONS[userData.studyPlace].title}</h3>
              {COURSE_OPTIONS[userData.studyPlace].courses.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={userData.course === c ? "active-course" : ""}
                  onClick={() => {
                    setUserData({ ...userData, course: c });
                    handleCompleteRegistration(c);
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
          )}

          {loading && (
            <div className="waiting-status-box">
              <FaSpinner className="spinner-icon" />
              <span>Ro'yxatdan o'tilmoqda...</span>
            </div>
          )}

          <button
            type="button"
            className="back-login-btn"
            disabled={loading}
            onClick={() => setLoginStep(2)}
          >
            <IoIosArrowBack />
            Orqaga
          </button>
        </div>
      )}

      <ModalOverlay
        isOpen={showSuccessModal}
        onClose={() => setShowSuccessModal(false)}
      >
        {showSuccessModal && (
          <AvatarPicker
            images={AVATAR_CHOICES}
            value={userData.profilePic}
            onSelect={(image) => {
              setUserData((prev) => ({ ...prev, profilePic: image }));
              setShowSuccessModal(false);
            }}
            onClose={() => setShowSuccessModal(false)}
          />
        )}
      </ModalOverlay>
    </div>
  );
}

export default Login;
