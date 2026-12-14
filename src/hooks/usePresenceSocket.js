import { useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { getAuthToken, subscribeAuthToken } from "../utils/authSession.js";
import { getVisitorId } from "../utils/visitorId.js";
import { SOCKET_TRANSPORT_OPTIONS, getSocketUrl } from "../config/env.js";

const HEARTBEAT_INTERVAL_MS = 25000;

/**
 * Onlayn foydalanuvchilarni kuzatish (analitika) uchun yengil socket ulanishi.
 * Joriy sahifa yo'li o'zgarganda serverga xabar beradi.
 *
 * enabled: false — jonli o'yin sahifalarida o'chiriladi: u yerda o'yin socketi o'zi
 * onlayn holatni (yo'l bilan) bildiradi. Aks holda har bir o'yinchi serverda ikkita
 * doimiy ulanish band qilardi (minglab o'yinchida bu ikki baravar xotira va CPU).
 */
export function usePresenceSocket(pathname, { enabled = true } = {}) {
  const pathnameRef = useRef(pathname);
  const socketRef = useRef(null);

  useEffect(() => {
    pathnameRef.current = pathname;
    const sock = socketRef.current;
    if (sock?.connected) {
      sock.emit("presence:update", { path: pathname, visitorId: getVisitorId() });
    }
  }, [pathname]);

  useEffect(() => {
    if (!enabled) return undefined;
    const visitorId = getVisitorId();
    const currentPath = () => pathnameRef.current || "/";

    const socket = io(getSocketUrl(), {
      auth: (cb) =>
        cb({
          token: getAuthToken() || "",
          visitorId,
          path: currentPath(),
          clientType: "presence",
        }),
      withCredentials: true,
      ...SOCKET_TRANSPORT_OPTIONS,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 10000,
      timeout: 20000,
    });
    socketRef.current = socket;

    const syncPresence = (overrideToken) => {
      if (!socket.connected) return;
      socket.emit("presence:update", {
        path: currentPath(),
        visitorId,
        token:
          overrideToken !== undefined ? overrideToken || "" : getAuthToken() || "",
      });
    };

    const sendHeartbeat = () => {
      socket.emit("presence:heartbeat", { path: currentPath() });
    };

    socket.on("connect", () => syncPresence());

    const unsubscribeToken = subscribeAuthToken((nextToken) => {
      if (socket.connected) syncPresence(nextToken || "");
      else socket.connect();
    });

    const heartbeatTimer = setInterval(() => {
      if (socket.connected && document.visibilityState !== "hidden") {
        sendHeartbeat();
      }
    }, HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      if (socket.connected) sendHeartbeat();
      else socket.connect();
    };

    const handlePageHide = (event) => {
      if (!event.persisted && socket.connected) socket.disconnect();
    };

    const handlePageShow = (event) => {
      if (event.persisted && !socket.connected) socket.connect();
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
      socketRef.current = null;
      socket.disconnect();
    };
  }, [enabled]);
}
