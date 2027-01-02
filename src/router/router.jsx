import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation, useParams } from "react-router-dom";
import ProtectedRoute from "../components/ProtectedRoute/ProtectedRoute.jsx";
import ErrorBoundary from "../components/ErrorBoundary/ErrorBoundary.jsx";
import PageLoader, { getLoaderVariant } from "../components/PageLoader/PageLoader.jsx";
import { useAuthToken } from "../hooks/useAuth.js";
import { usePageMeta } from "../hooks/usePageMeta.js";
import { isInstalledApp } from "../app/installedApp.js";
import { useTelegramAuthPending } from "../hooks/useTelegramWebApp.js";

// Har bir sahifa alohida chunk sifatida yuklanadi — dastlabki JS hajmi keskin kamayadi
const Login = lazy(() => import("../pages/login/login.jsx"));
const Home = lazy(() => import("../pages/home/home.jsx"));
const Landing = lazy(() => import("../pages/landing/landing.jsx"));
const Imkoniyatlar = lazy(() => import("../pages/landing/pages/Imkoniyatlar.jsx"));
const Oqituvchilar = lazy(() => import("../pages/landing/pages/Oqituvchilar.jsx"));
const Oquvchilar = lazy(() => import("../pages/landing/pages/Oquvchilar.jsx"));
const NegaHatify = lazy(() => import("../pages/landing/pages/NegaHatify.jsx"));
const Profil = lazy(() => import("../pages/profil/profil.jsx"));
const Reytinglar = lazy(() => import("../pages/reytinglar/reytinglar.jsx"));
const QuizBuilder = lazy(() => import("../pages/quiz/QuizBuilder.jsx"));
const LiveHost = lazy(() => import("../pages/quiz/LiveHost.jsx"));
const LivePlayer = lazy(() => import("../pages/quiz/LivePlayer.jsx"));
const Oyinlar = lazy(() => import("../pages/oyinlar/oyinlar.jsx"));
const BarabanCreate = lazy(() =>
  import("../pages/oyinlar/baraban/BarabanCreate.jsx"),
);
const BarabanPlay = lazy(() =>
  import("../pages/oyinlar/baraban/BarabanPlay.jsx"),
);
const AiTutorHub = lazy(() => import("../pages/oyinlar/aiTutor/AiTutorHub.jsx"));
const AiTutorSession = lazy(() => import("../pages/oyinlar/aiTutor/AiTutorSession.jsx"));
const SlaydYaratish = lazy(() => import("../pages/slayd/slaydyaratish.jsx"));
const GameReport = lazy(() => import("../pages/natijalar/GameReport.jsx"));
const Pro = lazy(() => import("../pages/pro/Pro.jsx"));
const Ommaviy = lazy(() => import("../pages/ommaviy/Ommaviy.jsx"));

// Sayt haqidagi ochiq sahifalar (tizimga kirgan-kirmaganlar uchun bir xil)
const INFO_ROUTES = [
  ["/imkoniyatlar", Imkoniyatlar],
  ["/oqituvchilar", Oqituvchilar],
  ["/oquvchilar", Oquvchilar],
  ["/nega-hatify", NegaHatify],
];

// Faqat avtorizatsiyadan o'tganlar uchun sahifalar (path → komponent)
const PROTECTED_ROUTES = [
  ["/profil", Profil],
  ["/profil/:username", Profil],
  ["/oyinlar", Oyinlar],
  ["/oyinlar/ai-tutor", AiTutorHub],
  ["/oyinlar/ai-tutor/:sessionId", AiTutorSession],
  ["/slayd", SlaydYaratish],
  ["/pro", Pro],
  ["/natijalar/:id", GameReport],
  ["/oyinlar/baraban/create", BarabanCreate],
  ["/oyinlar/baraban/play", BarabanPlay],
  ["/oyinlar/baraban/play/:id", BarabanPlay],
  ["/quiz/builder", QuizBuilder],
  ["/quiz/builder/:id", QuizBuilder],
  ["/quiz/host/:sessionId", LiveHost],
];

// Username formati (server/utils/username.js dagi USERNAME_REGEX), oldida ixtiyoriy "@"
const USERNAME_SEGMENT_RE = /^@?[a-z0-9_]{3,30}$/i;

/**
 * /username yoki /@username — foydalanuvchi profili. Username bo'la olmaydigan manzil
 * (masalan, /eski-sahifa) profil sahifasini ochmasdan, odatdagi "topilmadi" yo'liga o'tadi.
 */
function UsernameRoute() {
  const { username = "" } = useParams();
  const token = useAuthToken();
  if (!USERNAME_SEGMENT_RE.test(username)) {
    return <Navigate to={token ? "/" : "/login"} replace />;
  }
  return (
    <ProtectedRoute>
      <Profil />
    </ProtectedRoute>
  );
}

/** Havola ko'rinishini tayyorlaydigan serverdan qaytish manzili (server/routes/liveShareRoute.js). */
function SharedLiveRoute() {
  const { pin = "" } = useParams();
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: `/live/${encodeURIComponent(pin)}`, search, hash }} replace />;
}

function LoginRoute() {
  const token = useAuthToken();
  const location = useLocation();
  const telegramAuthPending = useTelegramAuthPending();
  if (token) {
    return <Navigate to={location.state?.from || "/"} replace />;
  }
  // Telegram Mini App'da avtomatik kirish tugashini kutamiz: kirish usullari bir lahza
  // ko'rinib, keyin akkaunt yoki ro'yxatdan o'tish bosqichiga sakramasin
  if (telegramAuthPending && !location.state?.telegramRegistration) {
    return <PageLoader variant="login" />;
  }
  // key: login ochiq turganda Telegram ma'lumoti kelsa (navigate state bilan) sahifa yangilansin
  return <Login key={location.key} />;
}

function Router() {
  const token = useAuthToken();
  const location = useLocation();
  const telegramAuthPending = useTelegramAuthPending();
  usePageMeta(location.pathname);
  const loaderVariant = getLoaderVariant(location.pathname, token);

  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={loaderVariant ? <PageLoader variant={loaderVariant} /> : null}>
        <Routes>
          <Route path="/login" element={<LoginRoute />} />
          <Route
            path="/"
            element={
              token ? (
                <Home />
              ) : telegramAuthPending ? (
                // Mini App'da avtomatik kirish kutilmoqda — landing o'rniga bosh sahifa skeleti
                <PageLoader variant="home" />
              ) : isInstalledApp() ? (
                // Ilovada sayt reklamasi o'rniga darhol kirish sahifasi
                <Navigate to="/login" replace />
              ) : (
                <Landing />
              )
            }
          />
          {INFO_ROUTES.map(([path, Page]) => (
            <Route key={path} path={path} element={<Page />} />
          ))}
          <Route path="/ommaviy" element={<Ommaviy />} />
          <Route path="/reytinglar" element={<Reytinglar />} />
          <Route path="/live" element={<LivePlayer />} />
          <Route path="/live/:pin" element={<LivePlayer />} />
          <Route path="/oyin/:pin" element={<SharedLiveRoute />} />

          {PROTECTED_ROUTES.map(([path, Page]) => (
            <Route
              key={path}
              path={path}
              element={
                <ProtectedRoute>
                  <Page />
                </ProtectedRoute>
              }
            />
          ))}

          {/* oxirida bo'lishi shart: aniq yo'llardan keyin tekshiriladi */}
          <Route path="/:username" element={<UsernameRoute />} />

          <Route
            path="*"
            element={<Navigate to={token ? "/" : "/login"} replace />}
          />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

export default Router;
