import { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import Router from "./router/router.jsx";
import Navbar from "./pages/navbar/navbar.jsx";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { getMe } from "./api/authApi.js";
import { getAuthToken, setAuthSession } from "./utils/authSession.js";
import "./App.css";
const NO_NAVBAR_PAGES = ["/login"];

function App() {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const location = useLocation();

  useEffect(() => {
    let active = true;
    const currentToken = getAuthToken();

    getMe()
      .then((res) => {
        if (!active || !res?.success || !res?.user) return;
        const resolvedToken = res.token || currentToken;
        if (resolvedToken) {
          setAuthSession(resolvedToken, res.user);
        }
      })
      .catch(() => {
        // Ignore unauthenticated or transient errors on boot
      });

    return () => {
      active = false;
    };
  }, []);

  const isQuizFullScreen =
    location.pathname.startsWith("/quiz/host") ||
    location.pathname.startsWith("/live") ||
    location.pathname.startsWith("/quiz/live") ||
    location.pathname.startsWith("/quiz/builder") ||
    location.pathname.startsWith("/oktagon/battle");

  const showNavbar =
    !NO_NAVBAR_PAGES.includes(location.pathname) && !isQuizFullScreen;

  return (
    <div className="app-layout">
      <ToastContainer
        position="top-right"
        autoClose={3000}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
        theme="colored"
        style={{ zIndex: 999999 }}
      />
      {showNavbar && (
        <Navbar
          isCollapsed={isCollapsed}
          onToggle={() => setIsCollapsed((prev) => !prev)}
        />
      )}
      <main className={`app-content ${!showNavbar ? "no-navbar" : ""}`}>
        <Router />
      </main>
    </div>
  );
}

export default App;
