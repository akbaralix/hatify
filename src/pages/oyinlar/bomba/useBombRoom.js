import { useCallback, useEffect, useRef, useState } from "react";
import { createLiveSocket, reconnectNow } from "../../quiz/liveGameShared.js";
import { TICK_MS, bombSounds } from "./bombSounds.js";

const ACK_TIMEOUT_MS = 8000;

/** Hodisaning tovushi. `quiet` — telefonda faqat portlash va g'alaba (sinfda 30 telefon birdan chalinmasin). */
function playEventSound(event, quiet) {
  if (event.type === "explode") bombSounds.explode();
  else if (event.type === "end") bombSounds.win();
  else if (!quiet && (event.type === "pass" || event.type === "spawn")) bombSounds.pass();
  else if (!quiet && event.type === "saved") bombSounds.correct();
  else if (!quiet && event.type === "out") bombSounds.wrong();
}

/**
 * Bomba xonasi bilan aloqa (boshlovchi va o'yinchi uchun umumiy).
 * `enter(socket)` har ulanishda (qayta ulanishda ham) chaqiriladi va server javobini qaytaradi.
 */
export function useBombRoom({ enter, enabled = true, quiet = false, onQuestion, onEvents }) {
  const [state, setState] = useState(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState(null); // { code, message }
  const socketRef = useRef(null);
  const stageRef = useRef(null);
  const handlers = useRef({});
  useEffect(() => {
    handlers.current = { enter, onQuestion, onEvents, quiet };
  });

  const request = useCallback(async (event, payload = {}) => {
    const socket = socketRef.current;
    if (!socket?.connected) {
      reconnectNow(socket);
      return { ok: false, code: "OFFLINE", message: "Aloqa yo'q. Qayta ulanmoqda…" };
    }
    try {
      return await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(event, payload);
    } catch {
      return { ok: false, code: "TIMEOUT", message: "Server javob bermadi. Qayta urinib ko'ring." };
    }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    const socket = createLiveSocket();
    socketRef.current = socket;

    socket.on("connect", async () => {
      const res = await handlers.current.enter((event, payload) => request(event, payload));
      if (socketRef.current !== socket) return;
      if (res?.ok) {
        setError(null);
        setConnected(true);
        setState(res.state);
      } else if (res?.code === "TIMEOUT" || res?.code === "OFFLINE") {
        // Tarmoq xatosi: ulanishni yangidan boshlaymiz
        socket.disconnect();
        setTimeout(() => socketRef.current === socket && socket.connect(), 1500);
      } else {
        setError(res || { code: "SERVER_ERROR", message: "Serverda xatolik yuz berdi." });
      }
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("bomb:update", ({ events, state: next }) => {
      stageRef.current?.play(events);
      events.forEach((e) => playEventSound(e, handlers.current.quiet));
      // Ro'yxat o'zgarmagan bo'lsa server uni yubormaydi — avvalgisi qoladi
      setState((prev) => ({ ...prev, ...next }));
      handlers.current.onEvents?.(events, next);
    });
    socket.on("bomb:question", (q) => handlers.current.onQuestion?.(q));
    socket.on("bomb:closed", () => setError({ code: "CLOSED", message: "Boshlovchi o'yinni yopdi." }));
    socket.on("bomb:kicked", () => setError({ code: "KICKED", message: "Boshlovchi sizni o'yindan chiqardi." }));

    const onVisible = () => document.visibilityState === "visible" && reconnectNow(socket);
    const onOnline = () => reconnectNow(socket);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      socketRef.current = null;
      socket.disconnect();
    };
  }, [enabled, request]);

  return { state, connected, error, setError, request, stageRef };
}

const VERDICT_MS = 4000;

/** Oxirgi savol natijasi ("qoldi" / "chiqdi") — bir necha soniya ko'rinadi. `show(events)` hodisalardan oladi. */
export function useVerdict() {
  const [verdict, setVerdict] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = useCallback((events) => {
    const last = events.findLast((e) => e.type === "saved" || e.type === "out");
    if (!last) return;
    clearTimeout(timer.current);
    setVerdict(last);
    timer.current = setTimeout(() => setVerdict(null), VERDICT_MS);
  }, []);
  return [verdict, show];
}

/** Bomba tiqillashi: eng "qizigan" bombaning bosqichiga qarab tezlashadi. `stage` null — jim. */
export function useTicking(stage) {
  useEffect(() => {
    if (stage === null) return undefined;
    const timer = setInterval(() => bombSounds.tick(stage), TICK_MS[stage]);
    return () => clearInterval(timer);
  }, [stage]);
}

/** Boshlanishigacha qolgan soniya (3, 2, 1) yoki null. Server va qurilma soati farqi hisobga olinadi. */
export function useCountdown(state) {
  const active = state?.status === "countdown";
  const { now, countdownEndsAt } = state || {};
  const [left, setLeft] = useState(null);
  useEffect(() => {
    if (!active) return undefined;
    const end = Date.now() + (countdownEndsAt - now);
    let last = null;
    const update = () => {
      const sec = Math.min(3, Math.max(1, Math.ceil((end - Date.now()) / 1000)));
      if (sec === last) return;
      last = sec;
      setLeft(sec);
      bombSounds.countdown(sec === 1);
    };
    update();
    const timer = setInterval(update, 100);
    return () => {
      clearInterval(timer);
      setLeft(null);
    };
  }, [active, now, countdownEndsAt]);
  return active ? left : null;
}
