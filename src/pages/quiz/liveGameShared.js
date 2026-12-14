// Jonli o'yin sahifalari (LiveHost va LivePlayer) uchun umumiy socket, taymer va countdown mantiqi.
import { useCallback, useRef, useState } from "react";
import { io } from "socket.io-client";
import { SOCKET_TRANSPORT_OPTIONS, getSocketUrl } from "../../config/env.js";
import { getAuthToken } from "../../utils/authSession.js";
import { getVisitorId } from "../../utils/visitorId.js";
import { sfx } from "../../utils/soundEffects.js";
import { OPTION_COLORS, TRUE_FALSE_COLORS } from "./optionColors.jsx";

export const RANK_MEDALS = ["🥇", "🥈", "🥉"];
/** Shu va undan kam soniya qolganda taymer "shoshilinch" (qizil) ko'rinishga o'tadi. */
export const URGENT_SECONDS = 5;
/** Ketma-ket shuncha to'g'ri javobdan so'ng "olov" seriyasi ko'rsatiladi. */
export const STREAK_BADGE_MIN = 3;
/** Countdown tugab, savol kelmasa — shuncha kutib holatni serverdan qayta so'raymiz. */
export const COUNTDOWN_RESYNC_DELAY_MS = 2000;
/** Serverda countdown tugash vaqti bo'lmasa (eski sessiya) taxminiy davomiylik. */
export const RESUMED_COUNTDOWN_FALLBACK_MS = 2000;
export const DEFAULT_COUNTDOWN_MS = 4900;

const TIMER_REFRESH_MS = 200;

/** Avtorizatsiya, visitorId va avtomatik qayta ulanish bilan o'yin socketi. */
export function createLiveSocket() {
  return io(getSocketUrl(), {
    auth: (cb) =>
      cb({
        token: getAuthToken(),
        visitorId: getVisitorId(),
        path: window.location.pathname,
      }),
    withCredentials: true,
    ...SOCKET_TRANSPORT_OPTIONS,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 20000,
  });
}

/**
 * Uzilgan socketni darhol qayta ulaydi. socket.io qayta ulanish oralig'ida (backoff, 5 s gacha)
 * oddiy `connect()` hech narsa qilmaydi — internet qaytgach yoki ilova oldinga chiqqach
 * o'yinchi bir necha soniya bekorga kutib qolardi. disconnect()+connect() kutishni bekor qiladi.
 */
export function reconnectNow(socket) {
  if (!socket || socket.connected) return;
  if (socket.io?._reconnecting) {
    socket.disconnect();
  }
  socket.connect();
}

/** Eski savollarda `type` bo'lmasligi mumkin — 2 ta variant bo'lsa True/False deb hisoblanadi. */
export function isTrueFalseQuestion(question) {
  return (
    question.type === "true_false" ||
    (question.options?.length === 2 && !question.type)
  );
}

export function getOptionPalette(isTrueFalse) {
  return isTrueFalse ? TRUE_FALSE_COLORS : OPTION_COLORS;
}

/** Ro'yxatdagi o'yinchi identifikatori (server `id` yoki `_id` yuborishi mumkin). */
export const getPlayerKey = (player) => player.id || player._id;

/**
 * Server vaqti bilan sinxronlangan savol taymeri.
 * `silent` — chertish ovozi chalinmaydi (o'yinchi ekrani uchun; ovoz faqat host ekranida).
 */
export function useServerSyncedTimer({ silent = false } = {}) {
  const [timeLeft, setTimeLeft] = useState(0);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const serverOffsetRef = useRef(0);
  const timerRef = useRef(null);
  const lastTickSecRef = useRef(null);

  const syncServerClock = useCallback((serverTime) => {
    if (typeof serverTime === "number" && Number.isFinite(serverTime)) {
      const offset = serverTime - Date.now();
      serverOffsetRef.current = offset;
      setServerOffsetMs(offset);
    }
  }, []);

  const clearQuestionTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    lastTickSecRef.current = null;
  }, []);

  const startSyncedTimer = useCallback(
    (questionEndsAt, fallbackSeconds) => {
      clearQuestionTimer();

      const now = Date.now();
      const targetLocalEnd =
        typeof questionEndsAt === "number" && Number.isFinite(questionEndsAt)
          ? questionEndsAt - serverOffsetRef.current
          : now + Math.max(0, Number(fallbackSeconds) || 0) * 1000;

      const updateRemaining = () => {
        const remainingSec = Math.max(
          0,
          Math.ceil((targetLocalEnd - Date.now()) / 1000),
        );
        setTimeLeft(remainingSec);

        const isUrgent = remainingSec <= URGENT_SECONDS;
        if (
          remainingSec > 0 &&
          !silent &&
          lastTickSecRef.current !== remainingSec
        ) {
          lastTickSecRef.current = remainingSec;
          sfx.playTick(isUrgent);
        }

        if (remainingSec <= 0) {
          clearQuestionTimer();
        }
      };

      updateRemaining();
      if (targetLocalEnd > Date.now()) {
        timerRef.current = setInterval(updateRemaining, TIMER_REFRESH_MS);
      }
    },
    [clearQuestionTimer, silent],
  );

  return {
    timeLeft,
    serverOffsetMs,
    syncServerClock,
    clearQuestionTimer,
    startSyncedTimer,
  };
}

/**
 * "3-2-1" countdown holati. Countdown davomida kelgan savol `pendingQuestionRef` da
 * saqlanadi va animatsiya tugagach ko'rsatiladi.
 */
export function useLiveCountdownState() {
  const [isCountingDown, setIsCountingDown] = useState(false);
  const [countdownStartsAt, setCountdownStartsAt] = useState(null);
  const isCountingDownRef = useRef(false);
  const countdownFinishedRef = useRef(false);
  const countdownFallbackTimerRef = useRef(null);
  const pendingQuestionRef = useRef(null);

  const clearCountdownFallback = useCallback(() => {
    if (countdownFallbackTimerRef.current) {
      clearTimeout(countdownFallbackTimerRef.current);
      countdownFallbackTimerRef.current = null;
    }
  }, []);

  /** Countdown'ni yashiradi va kutilayotgan savolni bekor qiladi. */
  const stopCountdown = useCallback(() => {
    setIsCountingDown(false);
    isCountingDownRef.current = false;
    pendingQuestionRef.current = null;
  }, []);

  /** Countdown bilan bog'liq barcha holat va taymerlarni boshlang'ich holatga qaytaradi. */
  const resetCountdown = useCallback(() => {
    clearCountdownFallback();
    countdownFinishedRef.current = false;
    stopCountdown();
  }, [clearCountdownFallback, stopCountdown]);

  const beginCountdown = useCallback((startsAt) => {
    setCountdownStartsAt(startsAt);
    setIsCountingDown(true);
    isCountingDownRef.current = true;
  }, []);

  return {
    isCountingDown,
    countdownStartsAt,
    isCountingDownRef,
    countdownFinishedRef,
    countdownFallbackTimerRef,
    pendingQuestionRef,
    clearCountdownFallback,
    stopCountdown,
    resetCountdown,
    beginCountdown,
  };
}
