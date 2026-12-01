import { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { io } from "socket.io-client";
import Router from "./router/router.jsx";
import Navbar from "./pages/navbar/navbar.jsx";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { getMe } from "./api/authApi.js";
import {
  getAuthToken,
  setAuthSession,
  subscribeAuthToken,
} from "./utils/authSession.js";
import { getVisitorId } from "./utils/visitorId.js";
import { getSocketUrl } from "./config/env.js";
import "./App.css";
const NO_NAVBAR_PAGES = ["/login"];

function App() {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const location = useLocation();
  const pathnameRef = useRef(location.pathname);
  const presenceSocketRef = useRef(null);

  useEffect(() => {
    pathnameRef.current = location.pathname;
    const sock = presenceSocketRef.current;
    if (sock?.connected) {
      sock.emit("presence:update", {
        path: location.pathname,
        visitorId: getVisitorId(),
      });
    }
  }, [location.pathname]);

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

  useEffect(() => {
    const socketUrl = getSocketUrl();
    const visitorId = getVisitorId();

    const socket = io(socketUrl, {
      auth: (cb) =>
        cb({
          token: getAuthToken() || "",
          visitorId,
          path: pathnameRef.current || "/",
          clientType: "presence",
        }),
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 10000,
      timeout: 20000,
    });

    presenceSocketRef.current = socket;

    const syncPresence = (overrideToken) => {
      if (!socket.connected) return;
      socket.emit("presence:update", {
        path: pathnameRef.current || "/",
        visitorId,
        token:
          overrideToken !== undefined
            ? overrideToken || ""
            : getAuthToken() || "",
      });
    };

    socket.on("connect", () => {
      syncPresence();
    });

    const unsubscribeToken = subscribeAuthToken((nextToken) => {
      if (socket.connected) {
        syncPresence(nextToken || "");
      } else {
        socket.connect();
      }
    });

    const heartbeatTimer = setInterval(() => {
      if (socket.connected && document.visibilityState !== "hidden") {
        socket.emit("presence:heartbeat", {
          path: pathnameRef.current || "/",
        });
      }
    }, 25000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (socket.connected) {
          socket.emit("presence:heartbeat", {
            path: pathnameRef.current || "/",
          });
        } else {
          socket.connect();
        }
      }
    };

    const handlePageHide = (event) => {
      if (!event.persisted && socket.connected) {
        socket.disconnect();
      }
    };

    const handlePageShow = (event) => {
      if (event.persisted && !socket.connected) {
        socket.connect();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);

    return () => {
      clearInterval(heartbeatTimer);
      unsubscribeToken();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
      presenceSocketRef.current = null;
      socket.disconnect();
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
