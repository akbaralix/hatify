import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import ProtectedRoute from "../components/ProtectedRoute/ProtectedRoute.jsx";
import ErrorBoundary from "../components/ErrorBoundary/ErrorBoundary.jsx";
import PageLoader from "../components/PageLoader/PageLoader.jsx";
import { useAuthToken } from "../hooks/useAuth.js";
import { usePageMeta } from "../hooks/usePageMeta.js";
import { isFullscreenRoute, isLandingRoute } from "./routeConfig.js";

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
const SlaydYaratish = lazy(() => import("../pages/slayd/slaydyaratish.jsx"));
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
  ["/slayd", SlaydYaratish],
  ["/oyinlar/baraban/create", BarabanCreate],
  ["/oyinlar/baraban/play", BarabanPlay],
  ["/oyinlar/baraban/play/:id", BarabanPlay],
  ["/quiz/builder", QuizBuilder],
  ["/quiz/builder/:id", QuizBuilder],
  ["/quiz/host/:sessionId", LiveHost],
  // /username yoki /@username orqali foydalanuvchi profiliga o'tish (oxirida bo'lishi shart)
  ["/:username", Profil],
];

function LoginRoute() {
  const token = useAuthToken();
  const location = useLocation();
  if (token) {
    return <Navigate to={location.state?.from || "/"} replace />;
  }
  // key: login ochiq turganda Telegram ma'lumoti kelsa (navigate state bilan) sahifa yangilansin
  return <Login key={location.key} />;
}

function Router() {
  const token = useAuthToken();
  const location = useLocation();
  usePageMeta(location.pathname);
  const isFullScreen =
    isFullscreenRoute(location.pathname) ||
    isLandingRoute(location.pathname, token);

  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<PageLoader fullScreen={isFullScreen} />}>
        <Routes>
          <Route path="/login" element={<LoginRoute />} />
          <Route path="/" element={token ? <Home /> : <Landing />} />
          {INFO_ROUTES.map(([path, Page]) => (
            <Route key={path} path={path} element={<Page />} />
          ))}
          <Route path="/ommaviy" element={<Ommaviy />} />
          <Route path="/reytinglar" element={<Reytinglar />} />
          <Route path="/live" element={<LivePlayer />} />
          <Route path="/live/:pin" element={<LivePlayer />} />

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
