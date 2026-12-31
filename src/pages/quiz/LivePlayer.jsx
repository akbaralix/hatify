import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import NextGameOffer from "./NextGameOffer.jsx";
import { AnimatePresence, motion } from "framer-motion";
import {
  FaCheckCircle,
  FaTimesCircle,
  FaArrowLeft,
  FaClock,
  FaBookOpen,
  FaListOl,
  FaPen,
  FaBolt,
  FaShieldAlt,
} from "react-icons/fa";

import {
  getAuthToken,
  getStoredAuthUser,
} from "../../utils/authSession.js";
import {
  LIVE_PLAYER_STORAGE_KEY,
  clearResumableLivePlayer,
  readResumableLivePlayer,
  saveResumableLivePlayer,
} from "./livePlayerResume.js";

import hatifyLogo from "../../assets/images/logo/hatify_white_logo.png";
import {
  DEFAULT_AVATAR,
  avatarImageSrc,
  parseAvatar,
  randomHeroAvatar,
} from "./hatifyAvatar.js";
import AvatarStudio from "./AvatarStudio.jsx";
import PageLoader from "../../components/PageLoader/PageLoader.jsx";


import { joinByPin } from "../../api/quizApi.js";
import { usePageTitle } from "../../hooks/usePageMeta.js";
import { sfx } from "../../utils/soundEffects.js";
import { toast } from "../../components/Toast/toast.js";
import LiveCountdown from "./countdown.jsx";
import { useTelegramBackGuard } from "../../hooks/useTelegramBackGuard.js";
import LiveReactions from "./LiveReactions.jsx";
import StreakBadge from "./StreakBadge.jsx";
import EndShowcase from "./EndShowcase.jsx";
import {
  DEFAULT_COUNTDOWN_MS,
  COUNTDOWN_RESYNC_DELAY_MS,
  RANK_MEDALS,
  RESUMED_COUNTDOWN_FALLBACK_MS,
  URGENT_SECONDS,
  createLiveSocket,
  getOptionPalette,
  isTrueFalseQuestion,
  reconnectNow,
  useLiveCountdownState,
  useServerSyncedTimer,
} from "./liveGameShared.js";
import "./LivePlayer.css";

const LEADERBOARD_PREVIEW_SIZE = 5;
const PODIUM_SIZE = 3;
// Server xato kodlari (gameSocket.js dagi JOIN_ERROR / ANSWER_ERROR). Matn emas, kod
// solishtiriladi — xabar matni o'zgarsa ham mantiq buzilmaydi.
// Bunday xatoda saqlangan o'yinchi sessiyasi yaroqsiz — qayta qo'shilish kerak
const STALE_SESSION_ERROR_CODES = new Set([
  "SESSION_NOT_FOUND",
  "GAME_ENDED",
  "ROOM_LOCKED",
]);
/** Boshlovchi o'yinchini lobbidan chiqargan: eski joyi yaroqsiz, ismini yozib qaytadan kiradi. */
const REMOVED_ERROR_CODE = "REMOVED_BY_HOST";
/** Savol yopilgan: javobni qayta yuborib bo'lmaydi, tanlov ekranga qaytarilmaydi. */
const QUESTION_CLOSED_ERROR_CODE = "QUESTION_CLOSED";
/** Socket qayta ulanib, hali o'yinga qayta qo'shilmagan: javob qo'shilgach qayta yuboriladi. */
const NOT_JOINED_ERROR_CODE = "NOT_JOINED";
/** Server javobni tasdiqlamasa, shuncha vaqtdan keyin qayta yuboriladi (server takror hisoblamaydi). */
const ANSWER_RETRY_MS = 2500;

function readSavedLivePlayer() {
  try {
    const raw = sessionStorage.getItem(LIVE_PLAYER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSavedLivePlayer(data) {
  try {
    sessionStorage.setItem(LIVE_PLAYER_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // sessionStorage yopiq bo'lsa qayta ulanishda sessiya tiklanmaydi
  }
  // Telegram yoki tab yopilsa ham "Davom etish" uchun nusxa
  saveResumableLivePlayer(data);
}

/** Saqlangan o'yinchi ma'lumotining bir qismini yangilaydi (masalan, ism yoki avatar). */
function updateSavedLivePlayer(patch) {
  const saved = readSavedLivePlayer();
  if (saved) {
    writeSavedLivePlayer({ ...saved, ...patch });
  }
}

function clearSavedLivePlayer() {
  try {
    sessionStorage.removeItem(LIVE_PLAYER_STORAGE_KEY);
  } catch {
    // storage yopiq bo'lsa tozalash shart emas
  }
  clearResumableLivePlayer();
}

/**
 * /live/:pin ochilganda shu o'yin uchun saqlangan o'yinchi sessiyasi (bo'lmasa null).
 * Avval shu tabdagi nusxa, u bo'lmasa (Telegram/tab yopilgan bo'lsa) localStorage'dagisi.
 */
function findRestorableSession(urlPin) {
  const isSameGame = (data) =>
    Boolean(
      data &&
        data.sessionId &&
        data.playerId &&
        data.playerToken &&
        data.pin &&
        urlPin &&
        urlPin.trim() === data.pin,
    );
  const tabSaved = readSavedLivePlayer();
  const saved = isSameGame(tabSaved) ? tabSaved : readResumableLivePlayer();
  return isSameGame(saved) ? saved : null;
}

/** Natijalar jadvalida o'yinchining o'rni: avval ID bo'yicha, ID bo'lmasa ism bo'yicha. */
function findMyLeaderboardIndex(leaderboard, myPlayerId, myName) {
  if (!Array.isArray(leaderboard)) return -1;
  if (myPlayerId) {
    return leaderboard.findIndex((p) => p.id && String(p.id) === String(myPlayerId));
  }
  const normalizedName = (myName || "").trim().toLowerCase();
  return leaderboard.findIndex(
    (p) => normalizedName && p.name?.trim().toLowerCase() === normalizedName,
  );
}

/** Javob natijasi ekranidagi joriy o'rin bloki. */
function FeedbackRankBox({ rank, totalPlayers, label }) {
  return (
    <div className={`feedback-rank-box rank-${rank <= PODIUM_SIZE ? rank : "other"}`}>
      {label && <span className="feedback-rank-sublabel">{label}</span>}
      <div className="feedback-rank-main">
        {rank === 1 && "🥇 1-o'rin 🔥"}
        {rank === 2 && "🥈 2-o'rin"}
        {rank === 3 && "🥉 3-o'rin"}
        {rank > 3 && `🏅 #${rank}-o'rin`}
      </div>
      {totalPlayers > 0 && (
        <span className="feedback-rank-count">
          Jami {totalPlayers} ishtirokchi orasida
        </span>
      )}
    </div>
  );
}

export default function LivePlayer() {
  const { pin: urlPin } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Join form state
  const [pin, setPin] = useState(() => {
    if (urlPin) return urlPin;
    const saved = readSavedLivePlayer();
    if (saved && saved.pin) return saved.pin;
    return "";
  });
  const [name, setName] = useState(() => {
    const saved = readSavedLivePlayer();
    if (saved && saved.name) return saved.name;
    const token = getAuthToken();
    if (token) {
      const u = getStoredAuthUser(null);
      if (u && (u.firstName || u.lastName)) {
        return `${u.firstName || ""}`.trim();
      }
      if (u && u.name) return u.name;
    }
    return "";
  });

  const [profilePic, setProfilePic] = useState(() => {
    // Ro'yxatdan o'tganlar ham akkaunt rasmi bilan emas, boshqalar kabi Hatify qahramoni
    // bilan qo'shiladi. Saqlangan avatar faqat qahramon bo'lsa qabul qilinadi.
    const saved = readSavedLivePlayer();
    if (saved?.profilePic && parseAvatar(saved.profilePic)) return saved.profilePic;
    // Avatar tanlanmagan bo'lsa — tasodifiy qahramon (keyin o'zi o'zgartirishi mumkin)
    return randomHeroAvatar();
  });

  const [socket, setSocket] = useState(null);
  const [sessionId, setSessionId] = useState(() => {
    const saved = readSavedLivePlayer();
    return saved && saved.sessionId ? saved.sessionId : null;
  });
  const [playerId, setPlayerId] = useState(() => {
    const saved = readSavedLivePlayer();
    return saved && saved.playerId ? saved.playerId : null;
  });
  const [quizTitle, setQuizTitle] = useState("");
  usePageTitle(quizTitle);

  const getLoggedInUser = useCallback(() => {
    const token = getAuthToken();
    if (!token) return null;
    const u = getStoredAuthUser(null);
    if (u && (u.firstName || u.name)) return u;
    return null;
  }, []);

  // 'pin' | 'name'
  const [joinStep, setJoinStep] = useState(() => (urlPin ? "name" : "pin"));
  // Oldin chiqib ketilgan, hali tugamagan o'yin ("Davom etish" kartochkasi)
  const [resumeOffer, setResumeOffer] = useState(() =>
    urlPin ? null : readResumableLivePlayer(),
  );
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);
  // Sahifa yangilanganda / qayta kirilganda saqlangan sessiya bilan qayta ulanish:
  // shu vaqtda ism formasi emas, "O'yinga qaytilmoqda" ekrani ko'rsatiladi
  const [isRestoring, setIsRestoring] = useState(() =>
    Boolean(findRestorableSession(urlPin)),
  );

  // Lobby ism tahrirlash
  const [isEditingName, setIsEditingName] = useState(false);
  const [isStudioOpen, setIsStudioOpen] = useState(false);
  // O'yin boshlangandan keyin qo'shilayotgan o'yinchi: lobbi bo'lmaydi, shuning uchun
  // avatar ulanishdan oldin tanlanadi. Qiymati — qo'shiladigan sessiya ID si.
  const [lateJoinSessionId, setLateJoinSessionId] = useState(null);
  const closeStudio = useCallback(() => setIsStudioOpen(false), []);
  const [editingNameVal, setEditingNameVal] = useState("");
  const nameInputRef = useRef(null);

  // States: 'join' | 'lobby' | 'question' | 'answered' | 'answer_result' | 'ended'
  const [playerState, setPlayerState] = useState("join");
  const [errorMsg, setErrorMsg] = useState("");
  const [isJoining, setIsJoining] = useState(false);

  // Question state
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [selectedOption, setSelectedOption] = useState(null);

  // Answer result state
  const [answerFeedback, setAnswerFeedback] = useState(null);
  const [totalScore, setTotalScore] = useState(0);
  const [currentRank, setCurrentRank] = useState(null);
  const [totalPlayersCount, setTotalPlayersCount] = useState(0);

  const {
    timeLeft,
    serverOffsetMs,
    syncServerClock,
    clearQuestionTimer,
    startSyncedTimer,
  } = useServerSyncedTimer({ silent: true });

  // Hatify Live Countdown state
  const {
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
  } = useLiveCountdownState();
  const pendingAnswerFeedbackRef = useRef(null);
  const currentQuestionRef = useRef(null);
  // Yuborilgan, lekin server hali tasdiqlamagan javob: { questionIndex, chosenIndex }.
  // Telefonda aloqa "yarim uzilgan" bo'lsa paket jimgina yo'qolishi mumkin edi.
  const unconfirmedAnswerRef = useRef(null);
  const answerRetryTimerRef = useRef(null);

  // Final Ended state & Review
  const [finalLeaderboard, setFinalLeaderboard] = useState([]);
  const [questionsReview, setQuestionsReview] = useState([]);
  const [myRank, setMyRank] = useState(null);
  const [endViewTab, setEndViewTab] = useState("leaderboard");
  const [myAnswerHistory, setMyAnswerHistory] = useState([]);
  const [reactionsEnabled, setReactionsEnabled] = useState(true);
  // Host yoqsa: savol va variant matnlari yashiriladi, faqat rangli shakllar qoladi
  const [hideTexts, setHideTexts] = useState(false);
  const [xpReward, setXpReward] = useState(null);
  // Host tugagan o'yindan keyin boshlagan yangi o'yin: { sessionId, pin, quizTitle }
  const [nextGameOffer, setNextGameOffer] = useState(null);
  const [isNextGameDismissed, setIsNextGameDismissed] = useState(false);
  const hasAwardedXpRef = useRef(false);

  const socketRef = useRef(null);
  // Server oxirgi marta tasdiqlagan ism (rad etilsa shunga qaytariladi)
  const nameConfirmedRef = useRef("");
  const sessionInfoRef = useRef({
    pin: "",
    sessionId: "",
    playerId: null,
    playerToken: null,
    name: "",
    profilePic: "",
  });

  const clearUnconfirmedAnswer = useCallback(() => {
    unconfirmedAnswerRef.current = null;
    if (answerRetryTimerRef.current) {
      clearTimeout(answerRetryTimerRef.current);
      answerRetryTimerRef.current = null;
    }
  }, []);

  /**
   * Javobni yuboradi va server tasdiqlamaguncha (player:answer:ok) qayta yuborib turadi.
   * Server bir savolga javobni bir marta hisoblaydi, takroriy yuborish xavfsiz.
   */
  const sendAnswer = useCallback((questionIndex, chosenIndex) => {
    unconfirmedAnswerRef.current = { questionIndex, chosenIndex };
    if (answerRetryTimerRef.current) clearTimeout(answerRetryTimerRef.current);
    const attempt = () => {
      answerRetryTimerRef.current = null;
      const pending = unconfirmedAnswerRef.current;
      if (!pending || pending.questionIndex !== questionIndex) return;
      const s = sessionInfoRef.current;
      const activeSocket = socketRef.current;
      if (activeSocket?.connected && s.sessionId) {
        activeSocket.emit("player:answer", {
          sessionId: s.sessionId,
          playerId: s.playerId,
          questionIndex,
          chosenIndex,
        });
      }
      answerRetryTimerRef.current = setTimeout(attempt, ANSWER_RETRY_MS);
    };
    attempt();
  }, []);

  useEffect(() => clearUnconfirmedAnswer, [clearUnconfirmedAnswer]);

  /** Yangi savolni ekranga chiqaradi va avvalgi javob holatini tozalaydi. */
  const showQuestion = useCallback(
    (qData) => {
      clearUnconfirmedAnswer();
      currentQuestionRef.current = qData;
      sfx.playStart();
      setPlayerState("question");
      setCurrentQuestion(qData);
      setSelectedOption(null);
      setAnswerFeedback(null);
      pendingAnswerFeedbackRef.current = null;
      startSyncedTimer(qData.questionEndsAt, qData.timeLimit);
    },
    [startSyncedTimer, clearUnconfirmedAnswer],
  );

  /** PIN bo'yicha topilgan sessiya ma'lumotini holatga yozadi. */
  const applyPinLookup = useCallback((res) => {
    setSessionId(res.sessionId);
    if (res.quizTitle || res.title) setQuizTitle(res.quizTitle || res.title);
    if (typeof res.reactionsEnabled === "boolean") {
      setReactionsEnabled(res.reactionsEnabled);
    }
  }, []);

  const handleCountdownComplete = useCallback(() => {
    if (pendingQuestionRef.current) {
      const qData = pendingQuestionRef.current;
      resetCountdown();
      showQuestion(qData);
    } else if (currentQuestionRef.current) {
      countdownFinishedRef.current = false;
      stopCountdown();
      const qData = currentQuestionRef.current;
      sfx.playStart();
      setPlayerState("question");
      startSyncedTimer(qData.questionEndsAt, qData.timeLimit);
    } else {
      // Savol hali yetib kelmagan bo'lsa, lobby'ga qaytmasdan kutamiz va kerak bo'lsa qayta sinxronlaymiz
      countdownFinishedRef.current = true;
      if (countdownFallbackTimerRef.current) {
        clearTimeout(countdownFallbackTimerRef.current);
      }
      countdownFallbackTimerRef.current = setTimeout(() => {
        if (countdownFinishedRef.current) {
          const s = sessionInfoRef.current;
          if (socketRef.current?.connected && s.sessionId) {
            socketRef.current.emit("player:join", {
              sessionId: s.sessionId,
              playerId: s.playerId,
              playerToken: s.playerToken,
              name: s.name,
              profilePic: s.profilePic,
            });
          }
        }
      }, COUNTDOWN_RESYNC_DELAY_MS);
    }
  }, [
    startSyncedTimer,
    showQuestion,
    resetCountdown,
    stopCountdown,
    pendingQuestionRef,
    countdownFinishedRef,
    countdownFallbackTimerRef,
  ]);

  // Internet uzilib qayta ulanganda yoki tab qayta ochilganda sinxronizatsiya
  useEffect(() => {
    const syncPlayerSession = () => {
      const currentSocket = socketRef.current;
      if (!currentSocket) return;
      const s = sessionInfoRef.current;
      if (!s.sessionId) return;

      if (!currentSocket.connected) {
        reconnectNow(currentSocket);
      } else {
        // Saqlangan nusxa faqat shu o'yinniki bo'lsa ishlatiladi — boshqa o'yindagi
        // playerId/token bu o'yinda yaroqsiz va server yangi o'yinchi yaratib yuborardi
        const savedLocal = readSavedLivePlayer() || {};
        const sameGame = savedLocal.sessionId === s.sessionId;
        currentSocket.emit("player:join", {
          sessionId: s.sessionId,
          playerId: s.playerId || (sameGame ? savedLocal.playerId : null),
          playerToken:
            s.playerToken || (sameGame ? savedLocal.playerToken : "") || "",
          name: s.name || savedLocal.name,
          profilePic: s.profilePic || savedLocal.profilePic,
        });
      }
    };

    const handleOnline = () => {
      toast.info("Internet aloqasi tiklandi. O'yin yangilanmoqda...", {
        autoClose: 2000,
      });
      syncPlayerSession();
    };

    const handleOffline = () => {
      toast.warning("Internet uzildi! Aloqa qayta tiklanishi kutilmoqda...", {
        autoClose: 3500,
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncPlayerSession();
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const connectToGame = useCallback(
    ({
      pinToUse,
      sessionIdToUse,
      playerIdToUse,
      playerTokenToUse,
      nameToUse,
      profilePicToUse,
      carryFromToUse = null,
    }) => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }

      const activePic = profilePicToUse || DEFAULT_AVATAR;
      clearUnconfirmedAnswer();

      sessionInfoRef.current = {
        pin: pinToUse,
        sessionId: sessionIdToUse,
        playerId: playerIdToUse || null,
        playerToken: playerTokenToUse || null,
        name: nameToUse,
        profilePic: activePic,
        // Oldingi o'yindan o'tayotganda: { sessionId, playerId, playerToken }
        carryFrom: carryFromToUse,
      };

      const newSocket = createLiveSocket();

      socketRef.current = newSocket;
      setSocket(newSocket);

      newSocket.on("connect", () => {
        const savedLocal = readSavedLivePlayer() || {};

        const s = sessionInfoRef.current;
        const currentSid =
          s.sessionId || savedLocal.sessionId || sessionIdToUse;
        const currentPid =
          s.playerId ||
          (savedLocal.sessionId === currentSid ? savedLocal.playerId : null);
        const currentToken =
          s.playerToken ||
          (savedLocal.sessionId === currentSid &&
          savedLocal.playerId === currentPid
            ? savedLocal.playerToken
            : "");
        const currentName = s.name || savedLocal.name || nameToUse;
        const currentPic = s.profilePic || savedLocal.profilePic || activePic;

        const loggedUser = getLoggedInUser();
        const curUid = loggedUser?._id || loggedUser?.id || null;

        newSocket.emit("player:join", {
          sessionId: currentSid,
          playerId: currentPid,
          playerToken: currentToken || "",
          name: currentName,
          profilePic: currentPic,
          userId: curUid,
          ...(s.carryFrom && !currentPid ? { carryFrom: s.carryFrom } : {}),
        });
      });

      newSocket.on("player:joined", (data) => {
        syncServerClock(data.serverTime);
        sessionInfoRef.current.carryFrom = null;
        setPlayerId(data.playerId);
        sessionInfoRef.current.playerId = data.playerId;
        if (data.playerToken) {
          sessionInfoRef.current.playerToken = data.playerToken;
        }

        if (data.name) {
          setName(data.name);
          sessionInfoRef.current.name = data.name;
          nameConfirmedRef.current = data.name;
        }
        if (data.profilePic) {
          setProfilePic(data.profilePic);
          sessionInfoRef.current.profilePic = data.profilePic;
        }
        if (data.quizTitle) {
          setQuizTitle(data.quizTitle);
        }
        if (typeof data.reactionsEnabled === "boolean") {
          setReactionsEnabled(data.reactionsEnabled);
        }
        if (typeof data.hideTextOnPlayers === "boolean") {
          setHideTexts(data.hideTextOnPlayers);
        }
        if (Array.isArray(data.myAnswerHistory)) {
          setMyAnswerHistory(data.myAnswerHistory);
        }

        writeSavedLivePlayer({
          pin: sessionInfoRef.current.pin || pinToUse,
          sessionId: sessionInfoRef.current.sessionId || sessionIdToUse,
          playerId: data.playerId,
          playerToken:
            data.playerToken || sessionInfoRef.current.playerToken || "",
          name: data.name || sessionInfoRef.current.name || nameToUse,
          profilePic:
            data.profilePic || sessionInfoRef.current.profilePic || activePic,
        });

        setIsJoining(false);
        setIsRestoring(false);
        setErrorMsg("");

        if (data.status === "active") {
          clearQuestionTimer();
          clearCountdownFallback();
          countdownFinishedRef.current = false;
          beginCountdown(data.startsAt || Date.now() + RESUMED_COUNTDOWN_FALLBACK_MS);
          setPlayerState("lobby");
          if (data.score !== undefined) setTotalScore(data.score);
        } else if (data.status === "question" && data.currentQuestion) {
          resetCountdown();
          currentQuestionRef.current = data.currentQuestion;
          setCurrentQuestion(data.currentQuestion);
          setAnswerFeedback(null);
          startSyncedTimer(
            data.questionEndsAt || data.currentQuestion.questionEndsAt,
            data.timeLeft ?? data.currentQuestion.timeLimit,
          );
          if (data.score !== undefined) {
            setTotalScore(data.score);
          }
          const unconfirmed = unconfirmedAnswerRef.current;
          if (data.hasAnswered) {
            clearUnconfirmedAnswer();
            setSelectedOption(data.chosenIndex);
            setPlayerState("answered");
            if (data.myAnswer) {
              pendingAnswerFeedbackRef.current = {
                ...data.myAnswer,
                questionIndex: data.currentQuestion.questionIndex,
              };
            }
          } else if (
            unconfirmed &&
            unconfirmed.questionIndex === data.currentQuestion.questionIndex
          ) {
            // Uzilish paytida yuborilgan javob serverga yetmagan — qayta qo'shilgach yuboriladi
            pendingAnswerFeedbackRef.current = null;
            setSelectedOption(unconfirmed.chosenIndex);
            setPlayerState("answered");
            sendAnswer(unconfirmed.questionIndex, unconfirmed.chosenIndex);
          } else {
            clearUnconfirmedAnswer();
            pendingAnswerFeedbackRef.current = null;
            setSelectedOption(null);
            setPlayerState("question");
          }
        } else if (data.status === "answer" && data.currentQuestion) {
          clearUnconfirmedAnswer();
          stopCountdown();
          clearQuestionTimer();
          currentQuestionRef.current = data.currentQuestion;
          setCurrentQuestion(data.currentQuestion);
          setAnswerFeedback(data.myAnswer);
          setPlayerState("answer_result");
          if (data.score !== undefined) setTotalScore(data.score);
          if (data.myRank) setCurrentRank(data.myRank);
          if (data.totalPlayers) setTotalPlayersCount(data.totalPlayers);
        } else if (data.status === "ended") {
          clearUnconfirmedAnswer();
          clearResumableLivePlayer(); // tugagan o'yinga "Davom etish" kerak emas
          stopCountdown();
          clearQuestionTimer();
          setPlayerState("ended");
          if (data.score !== undefined) setTotalScore(data.score);
          if (data.leaderboard) setFinalLeaderboard(data.leaderboard);
          if (data.questionsReview) setQuestionsReview(data.questionsReview);
          if (data.myRank) setMyRank(data.myRank);
          if (data.totalPlayers) setTotalPlayersCount(data.totalPlayers);
          if (data.nextSession?.sessionId) setNextGameOffer(data.nextSession);
        } else {
          stopCountdown();
          clearQuestionTimer();
          if (data.score !== undefined) setTotalScore(data.score);
          setPlayerState("lobby");
        }
      });

      newSocket.on("player:avatar:updated", (data) => {
        const currentPid = sessionInfoRef.current.playerId;
        if (data.playerId === currentPid) {
          setProfilePic(data.profilePic);
          sessionInfoRef.current.profilePic = data.profilePic;
        }
      });

      newSocket.on("player:name:updated", (data) => {
        const currentPid = sessionInfoRef.current.playerId;
        if (data.playerId === currentPid) {
          const changed = data.name !== nameConfirmedRef.current;
          nameConfirmedRef.current = data.name;
          setName(data.name);
          sessionInfoRef.current.name = data.name;
          updateSavedLivePlayer({ name: data.name });
          if (changed) toast.success("Ismingiz yangilandi! ✨");
        }
      });

      newSocket.on("player:name:error", (data) => {
        if (data?.msg) toast.warning(data.msg);
        // Server rad etdi — oxirgi tasdiqlangan ism qaytariladi
        const confirmed = nameConfirmedRef.current;
        if (confirmed) {
          setName(confirmed);
          sessionInfoRef.current.name = confirmed;
          updateSavedLivePlayer({ name: confirmed });
        }
      });

      /** Bu sahifa endi o'yinchini boshqarmaydi: ulanish yopiladi, kirish ekraniga qaytiladi. */
      const returnToJoin = (step) => {
        clearUnconfirmedAnswer();
        clearQuestionTimer();
        stopCountdown();
        sessionInfoRef.current.sessionId = "";
        sessionInfoRef.current.playerId = null;
        sessionInfoRef.current.playerToken = null;
        newSocket.disconnect();
        if (socketRef.current === newSocket) socketRef.current = null;
        setSocket(null);
        setPlayerState("join");
        setJoinStep(step);
      };

      // Shu o'yinchi boshqa qurilma/tabdan kirdi. Saqlangan ma'lumot o'chirilmaydi: shu brauzerning
      // boshqa tabi uni hozirgina yozgan bo'lishi mumkin
      newSocket.on("player:moved", (data) => {
        returnToJoin("pin");
        toast.info(data?.msg || "Siz bu o'yinga boshqa qurilmadan kirdingiz.");
      });

      // Boshlovchi lobbidan chiqardi. Ism bo'shatiladi: qaytmoqchi bo'lsa, yangidan yozadi
      const handleRemovedByHost = (data) => {
        clearSavedLivePlayer();
        returnToJoin("name");
        setPlayerId(null);
        setName("");
        setResumeOffer(null);
        setIsStudioOpen(false);
        setIsEditingName(false);
        setIsJoining(false);
        setIsRestoring(false);
        setErrorMsg(data?.msg || "Boshlovchi sizni o'yindan chiqardi.");
      };
      newSocket.on("player:removed", handleRemovedByHost);

      newSocket.on("session:hide-texts-toggled", (data) => {
        setHideTexts(Boolean(data?.hideTextOnPlayers));
      });

      newSocket.on("session:reactions-toggled", (data) => {
        setReactionsEnabled(data?.reactionsEnabled !== false);
      });

      newSocket.on("player:join:error", (data) => {
        if (data?.code === REMOVED_ERROR_CODE) {
          handleRemovedByHost(data);
          return;
        }
        const msg = data?.msg || "O'yinga qo'shilishda xatolik";
        setErrorMsg(msg);
        toast.error(msg);
        setIsJoining(false);
        setIsRestoring(false);
        if (sessionInfoRef.current.carryFrom) {
          // Yangi o'yinga avtomatik o'tib bo'lmadi — ism kiritib odatdagidek qo'shilsin
          sessionInfoRef.current.carryFrom = null;
          setPlayerState("join");
          setJoinStep("name");
          return;
        }
        if (STALE_SESSION_ERROR_CODES.has(data?.code)) {
          clearSavedLivePlayer();
          sessionInfoRef.current.playerId = null;
          sessionInfoRef.current.playerToken = null;
          setPlayerState("join");
          setJoinStep("name");
        }
      });

      newSocket.on("game:started", (data) => {
        syncServerClock(data?.serverTime);
        clearCountdownFallback();
        countdownFinishedRef.current = false;
        pendingQuestionRef.current = null;
        beginCountdown(data?.startsAt || Date.now() + DEFAULT_COUNTDOWN_MS);
      });

      newSocket.on("question:start", (data) => {
        syncServerClock(data?.serverTime);
        if (isCountingDownRef.current && !countdownFinishedRef.current) {
          // Countdown animatsiyasi tugagach ko'rsatiladi
          pendingQuestionRef.current = data;
        } else {
          resetCountdown();
          showQuestion(data);
        }
      });

      newSocket.on("player:answer:ok", (data) => {
        if (unconfirmedAnswerRef.current?.questionIndex === data?.questionIndex) {
          clearUnconfirmedAnswer();
        }
        pendingAnswerFeedbackRef.current = data;
      });

      newSocket.on("player:answer:error", (data) => {
        const activeQIdx = currentQuestionRef.current?.questionIndex;
        if (
          data?.questionIndex !== undefined &&
          data.questionIndex !== activeQIdx
        ) {
          return;
        }
        // Qayta ulanib, hali qayta qo'shilmagan: javob saqlanadi va qo'shilgach yuboriladi
        if (data?.code === NOT_JOINED_ERROR_CODE && unconfirmedAnswerRef.current) {
          return;
        }
        clearUnconfirmedAnswer();
        if (data?.msg) {
          toast.warning(data.msg);
        }
        if (data?.code !== QUESTION_CLOSED_ERROR_CODE) {
          setSelectedOption(null);
          setPlayerState("question");
        }
      });

      newSocket.on("question:ended", (data) => {
        syncServerClock(data?.serverTime);
        clearUnconfirmedAnswer();
        clearQuestionTimer();
        resetCountdown();

        const rawFeedback = pendingAnswerFeedbackRef.current;
        const feedback =
          rawFeedback &&
          (rawFeedback.questionIndex === undefined ||
            rawFeedback.questionIndex === data.questionIndex)
            ? rawFeedback
            : null;
        pendingAnswerFeedbackRef.current = null;

        // Server har bir o'yinchiga o'z natijasini (me) yuboradi; katta o'yinda to'liq
        // ro'yxat (allLeaderboard) kelmaydi. Eski server bilan moslik uchun ro'yxatdan ham qidiriladi.
        const lb = data.allLeaderboard || data.leaderboard || [];
        const lbIdx = data.me
          ? -1
          : findMyLeaderboardIndex(
              lb,
              sessionInfoRef.current.playerId,
              sessionInfoRef.current.name,
            );
        const lbPlayer = data.me || (lbIdx !== -1 ? lb[lbIdx] : null);
        const myRankNow = data.me?.rank || (lbIdx !== -1 ? lbIdx + 1 : 0);

        if (feedback) {
          setAnswerFeedback(feedback);
          if (feedback.isCorrect) {
            sfx.playCorrect();
          } else {
            sfx.playWrong();
          }
          if (lbPlayer && typeof lbPlayer.score === "number") {
            setTotalScore(lbPlayer.score);
          } else if (typeof feedback.score === "number") {
            setTotalScore(feedback.score);
          }
          if (feedback.totalPlayers) {
            setTotalPlayersCount(feedback.totalPlayers);
          }
        } else {
          sfx.playWrong();
          setAnswerFeedback({
            isCorrect: false,
            pointsEarned: 0,
            noAnswer: true,
          });
          if (lbPlayer && typeof lbPlayer.score === "number") {
            setTotalScore(lbPlayer.score);
          }
        }

        if (myRankNow > 0) {
          setCurrentRank(myRankNow);
          setTotalPlayersCount(data.totalPlayers || lb.length);
        } else if (feedback?.rank) {
          setCurrentRank(feedback.rank);
        }

        setPlayerState("answer_result");
      });

      newSocket.on("game:next", (data) => {
        if (data?.sessionId && data?.pin) {
          setNextGameOffer(data);
          setIsNextGameDismissed(false);
        }
      });

      newSocket.on("game:ended", (data) => {
        syncServerClock(data?.serverTime);
        clearUnconfirmedAnswer();
        clearQuestionTimer();
        resetCountdown();
        pendingAnswerFeedbackRef.current = null;
        clearResumableLivePlayer(); // tugagan o'yinga "Davom etish" kerak emas
        setPlayerState("ended");
        setFinalLeaderboard(data.leaderboard || []);
        // Katta o'yinda ro'yxat qisqa (top-5) — umumiy son serverdan olinadi
        setTotalPlayersCount(data.totalPlayers || data.leaderboard?.length || 0);
        if (data.questionsReview) {
          setQuestionsReview(data.questionsReview);
        }

        // Katta o'yinda server faqat top-5 ni va o'yinchining o'z yozuvini (me, myRank) yuboradi
        const found =
          data.me && data.myRank > 0
            ? data.myRank - 1
            : findMyLeaderboardIndex(
                data.leaderboard,
                sessionInfoRef.current.playerId,
                sessionInfoRef.current.name || nameToUse,
              );
        if (found !== -1) {
          const me = data.me || data.leaderboard[found];
          // Teng ball olganlar bir xil o'rinda (server rank'i), bo'lmasa ro'yxatdagi tartib
          const rank = me?.rank || found + 1;
          setMyRank(rank);
          const finalScore = typeof me?.score === "number" ? me.score : 0;
          setTotalScore(finalScore);
          if (Array.isArray(me?.answers)) {
            setMyAnswerHistory(me.answers);
          }
          // Taqdirlash ovozi faqat boshlovchi ekranida chalinadi; konfetti — natija sahnasida
          // (EndShowcase), medal lentaga tushgan paytda

          // ===== XP =====
          // XP ni faqat server hisoblaydi va beradi (anti-farm ham serverda). Mehmon o'yinchiga
          // (guest) XP yozilmaydi — unga XP kartochkasi ko'rsatilmaydi.
          const xpData = me?.xpEarned;
          if (xpData && !xpData.guest && !xpData.noAnswers) {
            setXpReward(xpData);
            if (!xpData.duplicate && xpData.total > 0 && !hasAwardedXpRef.current) {
              hasAwardedXpRef.current = true;
              // Profildagi XP va reyting serverdan qayta yuklansin
              queryClient.invalidateQueries({ queryKey: ["userProfile"] });
              queryClient.invalidateQueries({ queryKey: ["ratings"] });
            }
          } else {
            setXpReward(null);
          }
        }
      });
    },
    [
      syncServerClock,
      clearQuestionTimer,
      startSyncedTimer,
      getLoggedInUser,
      queryClient,
      showQuestion,
      resetCountdown,
      stopCountdown,
      clearCountdownFallback,
      beginCountdown,
      isCountingDownRef,
      countdownFinishedRef,
      pendingQuestionRef,
      clearUnconfirmedAnswer,
      sendAnswer,
    ],
  );

  // Bosqich 1: O'yin kodini tekshirish
  const handlePinSubmit = async (e) => {
    if (e && typeof e.preventDefault === "function") {
      e.preventDefault();
    }
    setErrorMsg("");

    const cleanPin = pin.trim();
    if (!cleanPin) {
      setErrorMsg("Iltimos, o'yin kodini kiriting!");
      return;
    }

    setIsVerifyingPin(true);
    try {
      const res = await joinByPin(cleanPin);
      if (!res || !res.sessionId) {
        setErrorMsg("Bunday kodli faol o'yin topilmadi!");
        setIsVerifyingPin(false);
        return;
      }

      applyPinLookup(res);
      setIsVerifyingPin(false);
      // Shu akkaunt bu o'yinda allaqachon bor (masalan, boshqa qurilmada) — ism so'ralmaydi,
      // o'yinchi to'xtagan joyidan davom etadi
      if (res.alreadyJoined) {
        rejoinAsAccount(cleanPin, res.sessionId);
        return;
      }
      setJoinStep("name");
    } catch (err) {
      setErrorMsg(err.message || "Bunday kodli faol o'yin topilmadi!");
      setIsVerifyingPin(false);
    }
  };

  /** Akkaunt shu o'yinda allaqachon o'yinchi: server uni userId bo'yicha topib joyiga qaytaradi. */
  const rejoinAsAccount = (cleanPin, targetSessionId) => {
    const loggedUser = getLoggedInUser();
    const accountName =
      `${loggedUser?.firstName || ""}`.trim() || loggedUser?.name || name.trim();
    setIsJoining(true);
    connectToGame({
      pinToUse: cleanPin,
      sessionIdToUse: targetSessionId,
      playerIdToUse: null,
      playerTokenToUse: null,
      nameToUse: accountName,
      profilePicToUse: profilePic,
    });
  };

  // Ism bosqichidan PIN bosqichiga qaytish (kod noto'g'ri bo'lsa yoki boshqa o'yinga kirish uchun)
  const handleChangePin = () => {
    setErrorMsg("");
    setSessionId(null);
    setQuizTitle("");
    setIsJoining(false);
    setJoinStep("pin");
    if (urlPin) navigate("/live", { replace: true });
  };

  // Bosqich 2: Ism kiritilgandan so'ng o'yinga ulanish
  const handleNameSubmit = async (e) => {
    if (e && typeof e.preventDefault === "function") {
      e.preventDefault();
    }
    setErrorMsg("");

    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg("Iltimos, ismingizni kiriting!");
      return;
    }

    setIsJoining(true);
    try {
      // Holat har safar yangidan so'raladi: o'yinchi ism yozayotganda o'yin boshlanib qolishi mumkin
      let targetSessionId = sessionId;
      let lookup = null;
      try {
        lookup = await joinByPin(pin.trim());
      } catch (lookupErr) {
        if (!targetSessionId) throw lookupErr;
      }
      if (lookup?.sessionId) {
        targetSessionId = lookup.sessionId;
        applyPinLookup(lookup);
      }
      if (!targetSessionId) {
        setErrorMsg("Bunday o'yin topilmadi!");
        setIsJoining(false);
        return;
      }

      // O'yin boshlangan — lobbi bo'lmaydi, avval avatar tanlansin
      if (lookup?.status && lookup.status !== "waiting") {
        setIsJoining(false);
        setLateJoinSessionId(targetSessionId);
        return;
      }

      connectToGame({
        pinToUse: pin.trim(),
        sessionIdToUse: targetSessionId,
        playerIdToUse: null,
        playerTokenToUse: null,
        nameToUse: cleanName,
        profilePicToUse: profilePic,
      });
    } catch (err) {
      setErrorMsg(err.message || "Ulanishda xatolik yuz berdi");
      setIsJoining(false);
    }
  };

  // Kech qo'shilish: avatar tanlangach (yoki oyna yopilgach joriy avatar bilan) ulanadi
  const finishLateJoin = (avatarSrc) => {
    const targetSessionId = lateJoinSessionId;
    setLateJoinSessionId(null);
    if (!targetSessionId) return;
    const pic = avatarSrc || profilePic;
    if (avatarSrc) setProfilePic(avatarSrc);
    setIsJoining(true);
    connectToGame({
      pinToUse: pin.trim(),
      sessionIdToUse: targetSessionId,
      playerIdToUse: null,
      playerTokenToUse: null,
      nameToUse: name.trim(),
      profilePicToUse: pic,
    });
  };

  // Lobbyda ismni ruchka orqali tahrirlash
  const handleSaveName = () => {
    const trimmed = (editingNameVal || "").trim();
    if (!trimmed) {
      toast.warning("Ism bo'sh bo'lishi mumkin emas!");
      setIsEditingName(false);
      return;
    }
    if (trimmed !== name) {
      setName(trimmed);
      sessionInfoRef.current.name = trimmed;
      updateSavedLivePlayer({ name: trimmed });

      const activeSocket = socketRef.current || socket;
      // Muvaffaqiyat xabari server tasdiqlagach (player:name:updated) chiqadi
      if (activeSocket && sessionId && playerId) {
        activeSocket.emit("player:update-name", {
          sessionId,
          playerId,
          name: trimmed,
        });
      }
    }
    setIsEditingName(false);
  };

  // URL orqali kirilganda va sessiyani qayta tiklash
  useEffect(() => {
    let cancelled = false;
    const saved = findRestorableSession(urlPin);

    if (saved) {
      setIsRestoring(true);
      setPin(saved.pin);
      if (saved.name) setName(saved.name);
      // Faqat Hatify qahramoni qabul qilinadi (boshlang'ich holatdagi kabi)
      if (saved.profilePic && parseAvatar(saved.profilePic)) {
        setProfilePic(saved.profilePic);
      }
      setSessionId(saved.sessionId);
      setPlayerId(saved.playerId);
      setIsJoining(true);

      connectToGame({
        pinToUse: saved.pin,
        sessionIdToUse: saved.sessionId,
        playerIdToUse: saved.playerId,
        playerTokenToUse: saved.playerToken,
        nameToUse: saved.name,
        profilePicToUse: parseAvatar(saved.profilePic) ? saved.profilePic : undefined,
      });

      return () => {
        clearQuestionTimer();
        clearCountdownFallback();
        if (socketRef.current) {
          socketRef.current.disconnect();
          socketRef.current = null;
        }
      };
    }

    setIsRestoring(false);
    if (urlPin) {
      const cleanPin = urlPin.trim();
      setPin(cleanPin);

      const loggedUser = getLoggedInUser();
      const accountName = loggedUser?.firstName
        ? `${loggedUser.firstName || ""}`.trim()
        : loggedUser?.name || "";

      // Ro'yxatdan o'tgan bo'lsa ham avtomatik kirib ketmaydi: ism oldindan yoziladi,
      // o'yinchi uni o'zgartirishi va o'zi "Qo'shilish"ni bosishi mumkin
      if (loggedUser && accountName) {
        setName(accountName);
      }
      setJoinStep("name");
      joinByPin(cleanPin)
        .then((res) => {
          if (cancelled) return;
          if (res && res.sessionId) {
            applyPinLookup(res);
            if (res.alreadyJoined) {
              const loggedUser = getLoggedInUser();
              setIsJoining(true);
              connectToGame({
                pinToUse: cleanPin,
                sessionIdToUse: res.sessionId,
                playerIdToUse: null,
                playerTokenToUse: null,
                nameToUse:
                  `${loggedUser?.firstName || ""}`.trim() ||
                  loggedUser?.name ||
                  "",
              });
            }
          } else {
            setErrorMsg("Bunday kodli faol o'yin topilmadi!");
            setJoinStep("pin");
          }
        })
        .catch((err) => {
          if (cancelled) return;
          setErrorMsg(err.message || "Bunday kodli faol o'yin topilmadi!");
          setJoinStep("pin");
        });
    } else {
      setJoinStep("pin");
    }

    return () => {
      cancelled = true;
      clearQuestionTimer();
      clearCountdownFallback();
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };
  }, [
    urlPin,
    connectToGame,
    clearQuestionTimer,
    clearCountdownFallback,
    getLoggedInUser,
    applyPinLookup,
  ]);

  const handleSelectAvatar = (avatarSrc) => {
    setProfilePic(avatarSrc);
    sessionInfoRef.current.profilePic = avatarSrc;
    updateSavedLivePlayer({ profilePic: avatarSrc });

    const activeSocket = socketRef.current || socket;
    if (activeSocket && sessionId && playerId) {
      activeSocket.emit("player:update-avatar", {
        sessionId,
        playerId,
        profilePic: avatarSrc,
      });
    }
  };

  const handleSelectOption = (index) => {
    if (selectedOption !== null || timeLeft <= 0 || !currentQuestion) return;

    if (!sessionId || !playerId) return;

    // Aloqa uzilgan bo'lsa ham tanlov saqlanadi: sendAnswer uni eslab qoladi va qayta
    // ulanib o'yinga qo'shilgach (player:joined) o'zi yuboradi. Avval bu yerda tanlov
    // tashlab yuborilardi — o'yinchi "javob berdim" deb o'ylab, javobi yo'qolardi.
    const activeSocket = socketRef.current || socket;
    if (!activeSocket?.connected) {
      toast.info("Javobingiz saqlandi — aloqa tiklanishi bilan yuboriladi");
      reconnectNow(activeSocket);
    }

    setSelectedOption(index);
    setPlayerState("answered");

    const qIdx = currentQuestion.questionIndex;
    setMyAnswerHistory((prev) => {
      const filtered = prev.filter((item) => item.questionIndex !== qIdx);
      return [...filtered, { questionIndex: qIdx, chosenIndex: index }];
    });

    sendAnswer(qIdx, index);
  };

  // Host boshlagan keyingi o'yinga o'tish: PIN va ism so'ralmaydi, eski o'yindagi
  // playerId + playerToken server uchun "shu o'yinda bo'lgan" isboti bo'ladi
  const handleJoinNextGame = () => {
    const offer = nextGameOffer;
    if (!offer?.sessionId || !offer?.pin) return;
    const s = sessionInfoRef.current;
    const carryFrom =
      s.sessionId && s.playerId && s.playerToken
        ? { sessionId: s.sessionId, playerId: s.playerId, playerToken: s.playerToken }
        : null;

    setNextGameOffer(null);
    setIsNextGameDismissed(false);
    hasAwardedXpRef.current = false;
    setXpReward(null);
    setFinalLeaderboard([]);
    setQuestionsReview([]);
    setMyRank(null);
    setEndViewTab("leaderboard");
    setMyAnswerHistory([]);
    setTotalScore(0);
    setCurrentRank(null);
    setCurrentQuestion(null);
    currentQuestionRef.current = null;
    setSelectedOption(null);
    setAnswerFeedback(null);
    pendingAnswerFeedbackRef.current = null;
    setQuizTitle(offer.quizTitle || "");
    setPin(offer.pin);
    setSessionId(offer.sessionId);
    setPlayerId(null);
    setErrorMsg("");
    setIsJoining(true);
    setPlayerState("lobby");

    connectToGame({
      pinToUse: offer.pin,
      sessionIdToUse: offer.sessionId,
      playerIdToUse: null,
      playerTokenToUse: null,
      nameToUse: s.name || name,
      profilePicToUse: s.profilePic || profilePic,
      carryFromToUse: carryFrom,
    });
    // Manzil yangi PIN'ga almashadi (sahifa yangilansa shu o'yinga qaytadi),
    // routerni qayta ishga tushirmaslik uchun history orqali
    window.history.replaceState(window.history.state, "", `/live/${offer.pin}`);
  };

  // keepResume: o'yin o'rtasida chiqilganda keyin "Davom etish" mumkin bo'lsin
  const handleExitGame = (options) => {
    if (!options?.keepResume) clearSavedLivePlayer();
    hasAwardedXpRef.current = false;
    setXpReward(null);
    clearQuestionTimer();
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    navigate("/");
  };

  // Telegram'da o'yin davomida orqaga bosilsa — avval tasdiqlash so'raladi
  useTelegramBackGuard(
    ["lobby", "question", "answered", "answer_result"].includes(playerState),
    {
      message:
        "O'yindan chiqmoqchimisiz? Keyinroq qaytib, joyingizdan davom etishingiz mumkin.",
      onConfirm: () => handleExitGame({ keepResume: true }),
    },
  );

  const handleResumeGame = () => {
    if (!resumeOffer) return;
    // /live/:pin sahifasi saqlangan sessiya bilan avtomatik qayta ulanadi
    navigate(`/live/${resumeOffer.pin}`, { replace: true });
  };

  const handleDismissResume = () => {
    clearSavedLivePlayer();
    setResumeOffer(null);
  };


  return (
    <div className="live-player-layout theme-light">
      {/* ==================== HATIFY LIVE COUNTDOWN OVERLAY ==================== */}
      {isCountingDown && (
        <LiveCountdown
          quizTitle={quizTitle || "Hatify Quiz"}
          startsAt={countdownStartsAt}
          serverOffsetMs={serverOffsetMs}
          onComplete={handleCountdownComplete}
          quiet
        />
      )}

      {/* Top mini header (o'yin tugaganda ism, o'rin va ball natija sahnasida katta ko'rsatiladi) */}
      {name && playerState !== "join" && playerState !== "ended" && (
        <header className="player-top-header">
          <div className="player-name-badge">
            <span className="player-badge-avatar-wrap">
              {profilePic ? (
                <img
                  src={avatarImageSrc(profilePic, { portrait: true })}
                  alt={name}
                  className="player-badge-avatar"
                />
              ) : (
                <span className="player-badge-avatar-fallback">👤</span>
              )}
            </span>
            <span className="player-badge-name">{name}</span>
            {currentRank &&
              playerState !== "question" &&
              playerState !== "answered" && (
                <span className="player-badge-rank">
                  {RANK_MEDALS[currentRank - 1] || "🏅"} #{currentRank}-o'rin
                </span>
              )}
            <span className="player-badge-score">⭐ {totalScore} ball</span>
          </div>
        </header>
      )}

      {/* ==================== 0. QAYTA ULANISH ==================== */}
      {playerState === "join" && isRestoring && <PageLoader variant="live" />}

      {/* ==================== 1. JOIN SCREEN ==================== */}
      {playerState === "join" && !isRestoring && (
        <div className="player-join-container">
          <div className="player-join-card" key={joinStep}>
            <img src={hatifyLogo} alt="Hatify" />
            {joinStep === "pin" && resumeOffer && (
              <div className="join-resume-card" role="region" aria-label="Tugallanmagan o'yin">
                <p className="join-resume-text">
                  Siz <strong>{resumeOffer.name || "o'yinchi"}</strong> sifatida o'yinda
                  qatnashayotgan edingiz
                  <span className="join-pin-chip">
                    PIN: {resumeOffer.pin.replace(/(\d{3})(?=\d)/g, "$1 ")}
                  </span>
                </p>
                <button
                  type="button"
                  className="player-enter-btn"
                  onClick={handleResumeGame}
                >
                  Davom etish
                </button>
                <button
                  type="button"
                  className="join-secondary-btn no-glass"
                  onClick={handleDismissResume}
                >
                  Yangi o'yinga kirish
                </button>
              </div>
            )}
            {joinStep === "pin" ? (
              <form
                onSubmit={handlePinSubmit}
                className="player-join-form"
                noValidate
              >
                <div className="join-input-group">
                  <label htmlFor="join-pin-input">O'YIN KODI (PIN)</label>
                  <input
                    id="join-pin-input"
                    className={`join-pin-input ${errorMsg ? "has-error" : ""}`}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="Kodni kiritish"
                    value={pin}
                    onChange={(e) => {
                      setPin(e.target.value.replace(/\D/g, ""));
                      if (errorMsg) setErrorMsg("");
                    }}
                    maxLength={10}
                    disabled={isVerifyingPin}
                    aria-invalid={Boolean(errorMsg)}
                    aria-describedby={errorMsg ? "join-error" : undefined}
                    autoFocus
                  />
                  {errorMsg && (
                    <p id="join-error" className="join-error-text" role="alert">
                      <FaTimesCircle aria-hidden="true" />
                      {errorMsg}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  className="player-enter-btn"
                  disabled={isVerifyingPin}
                  aria-busy={isVerifyingPin}
                >
                  {isVerifyingPin ? (
                    <>
                      <span className="join-btn-spinner" aria-hidden="true" />
                      Tekshirilmoqda
                    </>
                  ) : (
                    "Qo'shilish"
                  )}
                </button>

                <Link to="/" className="join-secondary-btn no-glass">
                  <FaArrowLeft aria-hidden="true" />
                  Bosh sahifaga qaytish
                </Link>
              </form>
            ) : (
              <form
                onSubmit={handleNameSubmit}
                className="player-join-form"
                noValidate
              >
                <div className="join-game-info">
                  <span className="join-pin-chip">
                    PIN: {pin.replace(/(\d{3})(?=\d)/g, "$1 ")}
                  </span>
                </div>

                <div className="join-input-group">
                  <label htmlFor="join-name-input">SIZNING ISMINGIZ</label>
                  <input
                    id="join-name-input"
                    className={errorMsg ? "has-error" : ""}
                    type="text"
                    autoComplete="nickname"
                    placeholder="Ismingiz yoki taxallusingiz"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (errorMsg) setErrorMsg("");
                    }}
                    maxLength={30}
                    disabled={isJoining}
                    aria-invalid={Boolean(errorMsg)}
                    aria-describedby={errorMsg ? "join-error" : undefined}
                    autoFocus
                  />
                  {errorMsg && (
                    <p id="join-error" className="join-error-text" role="alert">
                      <FaTimesCircle aria-hidden="true" />
                      {errorMsg}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  className="player-enter-btn"
                  disabled={isJoining}
                  aria-busy={isJoining}
                >
                  {isJoining ? (
                    <>
                      <span className="join-btn-spinner" aria-hidden="true" />
                      Ulanmoqda
                    </>
                  ) : (
                    "Qo'shilish"
                  )}
                </button>

                <button
                  type="button"
                  className="join-secondary-btn no-glass"
                  onClick={handleChangePin}
                  disabled={isJoining}
                >
                  <FaArrowLeft aria-hidden="true" />
                  Kodni o'zgartirish
                </button>
              </form>
            )}

            {lateJoinSessionId && (
              <AvatarStudio
                value={profilePic || DEFAULT_AVATAR}
                title="O'yin boshlangan — avatar tanlang"
                saveLabel="Tayyor, o'yinga kirish"
                onClose={() => finishLateJoin(null)}
                onSave={(avatarSrc) => finishLateJoin(avatarSrc)}
              />
            )}
          </div>
        </div>
      )}

      {/* ==================== 2. LOBBY WAITING ==================== */}
      {playerState === "lobby" && (
        <div className="player-lobby-waiting">
          <motion.div
            className="lobby-waiting-card"
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
          >
            <button
              type="button"
              className="pulse-avatar-circle"
              onClick={() => setIsStudioOpen(true)}
              aria-label="Avatarni o'zgartirish"
            >
              {profilePic ? (
                <img src={avatarImageSrc(profilePic)} alt={name} className="pulse-avatar-img" />
              ) : (
                name.charAt(0).toUpperCase()
              )}
            </button>

            <h2>
              Siz o'yindasiz,{" "}
              {isEditingName ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveName();
                  }}
                  className="lobby-name-inline-form"
                >
                  <input
                    ref={nameInputRef}
                    type="text"
                    className="lobby-name-inline-input"
                    value={editingNameVal}
                    onChange={(e) => setEditingNameVal(e.target.value)}
                    onBlur={handleSaveName}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSaveName();
                      } else if (e.key === "Escape") {
                        setIsEditingName(false);
                      }
                    }}
                    maxLength={25}
                    autoFocus
                  />
                </form>
              ) : (
                <span className="lobby-name-inline-wrap">
                  <span
                    className="lobby-name-highlight"
                    onClick={() => {
                      setEditingNameVal(name);
                      setIsEditingName(true);
                    }}
                    title="Ismni tahrirlash uchun bosing"
                  >
                    {name}
                  </span>
                  <button
                    type="button"
                    className="lobby-name-edit-btn"
                    onClick={() => {
                      setEditingNameVal(name);
                      setIsEditingName(true);
                    }}
                    title="Ismni tahrirlash"
                  >
                    <FaPen className="lobby-pen-icon" />
                  </button>
                </span>
              )}
            </h2>
            <p className="lobby-wait-text">
              Boshlovchi o'yinni boshlashini kuting...
            </p>
            <button
              type="button"
              className="open-studio-btn"
              onClick={() => setIsStudioOpen(true)}
            >
              🎨 Avatarni o'zgartirish
            </button>
          </motion.div>

          {isStudioOpen && (
            <AvatarStudio
              value={profilePic || DEFAULT_AVATAR}
              onClose={closeStudio}
              onSave={(avatarSrc) => {
                handleSelectAvatar(avatarSrc);
                setIsStudioOpen(false);
              }}
            />
          )}
        </div>
      )}

      {/* ==================== 3. QUESTION SCREEN ==================== */}
      {(playerState === "question" || playerState === "answered") &&
        currentQuestion &&
        (() => {
          const isTrueFalseQ = isTrueFalseQuestion(currentQuestion);
          const palette = getOptionPalette(isTrueFalseQ);
          return (
            <div className="player-question-view">
              <div className="player-q-topbar">
                <span className="player-q-num">
                  Savol {currentQuestion.questionIndex + 1} /{" "}
                  {currentQuestion.totalQuestions}
                </span>
                <div
                  className={`player-timer-chip ${timeLeft <= URGENT_SECONDS ? "urgent" : ""}`}
                >
                  <FaClock /> {timeLeft}s
                </div>
              </div>

              <div
                className={`player-q-text-card ${hideTexts ? "is-text-hidden" : ""}`}
              >
                {isTrueFalseQ && (
                  <span className="player-tf-badge">To'g'ri / Noto'g'ri</span>
                )}
                {hideTexts ? (
                  <p className="player-q-hidden-hint">
                    Savol va javoblarni katta ekrandan o'qing 👀
                  </p>
                ) : (
                  <>
                    {currentQuestion.image && (
                      <img className="player-q-image" src={currentQuestion.image} alt="Savol rasmi" draggable={false} />
                    )}
                    <h3>{currentQuestion.text}</h3>
                  </>
                )}
              </div>

              {playerState === "answered" && (
                <div className="player-answered-notice">
                  <div className="answered-pulse-loader" />
                  <span className="player-answered-title">
                    Javobingiz qabul qilindi!
                  </span>
                  <span className="player-answered-sub">
                    Boshqa ishtirokchilar javobi kutilmoqda... ⏳
                  </span>
                </div>
              )}

              <div
                className={`player-options-grid ${isTrueFalseQ ? "true-false-grid" : ""} ${hideTexts ? "icons-only" : ""}`}
              >
                {currentQuestion.options.map((opt, idx) => {
                  const color = palette[idx % palette.length];
                  const isSelected = selectedOption === idx;

                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`player-option-btn ${
                        isTrueFalseQ ? "true-false-btn" : ""
                      } ${isSelected ? "selected" : ""}`}
                      style={{ backgroundColor: color.bg }}
                      disabled={selectedOption !== null || timeLeft <= 0}
                      onClick={() => handleSelectOption(idx)}
                      aria-label={hideTexts ? `${idx + 1}-variant (${color.name})` : undefined}
                    >
                      <span className="btn-shape-icon">{color.shape}</span>
                      {!hideTexts && <span className="btn-option-text">{opt}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

      {/* ==================== 4. ANSWER FEEDBACK RESULT ==================== */}
      {playerState === "answer_result" && (
        <div className="player-feedback-view">
          {answerFeedback?.isCorrect ? (
            <motion.div
              className="feedback-card"
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
            >
              <FaCheckCircle className="feedback-icon correct" />
              <h2>To'g'ri javob! 🎉</h2>
              <p className="points-won">+{answerFeedback.pointsEarned} ball</p>
              <span className="total-score-text">
                Umumiy ball: <strong>{totalScore}</strong>
              </span>

              {currentRank && (
                <FeedbackRankBox rank={currentRank} totalPlayers={totalPlayersCount} />
              )}
            </motion.div>
          ) : (
            <motion.div
              className="feedback-card"
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
            >
              <FaTimesCircle className="feedback-icon wrong" />
              <h2>
                {answerFeedback?.noAnswer
                  ? "Savol yakunlandi! Javob belgilanmadi"
                  : "Afsus, noto'g'ri! ❌"}
              </h2>

              <span className="total-score-text">
                Umumiy ball: <strong>{totalScore}</strong>
              </span>

              {currentRank && (
                <FeedbackRankBox
                  rank={currentRank}
                  totalPlayers={totalPlayersCount}
                  label="Sizning joriy o'rningiz:"
                />
              )}
            </motion.div>
          )}
        </div>
      )}

      {/* ==================== 5. GAME ENDED PODIUM & REVIEW ==================== */}
      {playerState === "ended" && (() => {
        // Har bir savol bo'yicha o'yinchining javobi (tahlil va hisob uchun)
        const reviewItems = questionsReview.map((q, idx) => {
          const qIdx = q.questionIndex ?? idx;
          const myAns = myAnswerHistory.find((a) => a.questionIndex === qIdx);
          const chosen = Number.isInteger(myAns?.chosenIndex) ? myAns.chosenIndex : null;
          return {
            ...q,
            key: qIdx,
            num: idx + 1,
            chosen,
            isCorrect: chosen !== null && chosen === q.correctIndex,
          };
        });
        const correctCount = reviewItems.filter((q) => q.isCorrect).length;
        const totalPlayers = Math.max(totalPlayersCount, finalLeaderboard.length);
        const myIndex = findMyLeaderboardIndex(finalLeaderboard, playerId, name);
        const previewRows = finalLeaderboard.slice(0, LEADERBOARD_PREVIEW_SIZE);
        // O'yinchi top ro'yxatda bo'lmasa, uning qatori pastda alohida ko'rsatiladi
        const myExtraRow =
          myIndex >= LEADERBOARD_PREVIEW_SIZE ? finalLeaderboard[myIndex] : null;

        const renderRow = (p, idx, isCurrent) => {
          const rank = p.rank || idx + 1;
          const pAvatar = isCurrent ? profilePic || p.profilePic : p.profilePic;
          return (
            <li
              key={p.id || `${idx}-${p.name}`}
              className={`ended-row ${rank === 1 ? "is-first" : ""} ${
                isCurrent ? "is-me" : ""
              }`}
            >
              <span className="ended-row-rank">
                {RANK_MEDALS[rank - 1] || rank}
              </span>
              {pAvatar ? (
                <img
                  src={avatarImageSrc(pAvatar, { portrait: true })}
                  alt=""
                  className="ended-row-avatar"
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <span className="ended-row-avatar is-fallback" aria-hidden="true">
                  {p.name?.charAt(0).toUpperCase()}
                </span>
              )}
              <span className="ended-row-name">
                <span className="ended-row-name-text">{p.name}</span>
                {isCurrent && <span className="ended-me-tag">Siz</span>}
                <StreakBadge streak={p.streak} />
              </span>
              <span className="ended-row-score">
                <strong>{p.score}</strong>
                {p.xpEarned?.total > 0 && (
                  <span className="ended-row-xp">
                    <FaBolt aria-hidden="true" /> +{p.xpEarned.total} XP
                  </span>
                )}
              </span>
            </li>
          );
        };

        return (
          <div className="player-ended-view">
            <EndShowcase
              name={name}
              profilePic={profilePic}
              rank={myRank}
              totalPlayers={totalPlayers}
              score={totalScore}
            />
            <motion.div
              className="ended-card"
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.35, ease: "easeOut", delay: 0.9 }}
            >
              <dl className="ended-stats">
                <div className="ended-stat">
                  <dt>Ball</dt>
                  <dd>{totalScore}</dd>
                </div>
                {reviewItems.length > 0 && (
                  <div className="ended-stat">
                    <dt>To'g'ri</dt>
                    <dd>
                      {correctCount}
                      <small>/{reviewItems.length}</small>
                    </dd>
                  </div>
                )}
                {xpReward && (
                  <div className="ended-stat is-xp">
                    <dt>XP</dt>
                    <dd>+{xpReward.duplicate ? 0 : xpReward.total}</dd>
                  </div>
                )}
              </dl>

              {xpReward &&
                (xpReward.duplicate ? (
                  <p className="ended-xp-note">
                    <FaShieldAlt aria-hidden="true" />
                    Bu o'yin uchun XP avval berilgan — qayta o'ynaganda XP qo'shilmaydi.
                  </p>
                ) : (
                  <ul className="ended-xp-breakdown" aria-label="XP tarkibi">
                    <li>
                      <span>Ishtirok uchun</span>
                      <strong>+{xpReward.participation}</strong>
                    </li>
                    <li>
                      <span>Ballning 3% ulushi</span>
                      <strong>+{xpReward.scoreXp}</strong>
                    </li>
                    {xpReward.rankBonus > 0 && (
                      <li>
                        <span>{myRank === 1 ? "1-o'rin bonusi" : "2-o'rin bonusi"}</span>
                        <strong>+{xpReward.rankBonus}</strong>
                      </li>
                    )}
                  </ul>
                ))}

              <div className="ended-subtabs" role="tablist" aria-label="Natijalar">
                <button
                  type="button"
                  role="tab"
                  aria-selected={endViewTab === "leaderboard"}
                  className={`ended-tab-btn ${endViewTab === "leaderboard" ? "active" : ""}`}
                  onClick={() => setEndViewTab("leaderboard")}
                >
                  <FaListOl aria-hidden="true" /> Reyting
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={endViewTab === "review"}
                  className={`ended-tab-btn ${endViewTab === "review" ? "active" : ""}`}
                  onClick={() => setEndViewTab("review")}
                >
                  <FaBookOpen aria-hidden="true" /> Javoblar tahlili
                  {reviewItems.length - correctCount > 0 && (
                    <span className="ended-tab-count">
                      {reviewItems.length - correctCount}
                    </span>
                  )}
                </button>
              </div>

              {endViewTab === "leaderboard" && (
                <div role="tabpanel" className="ended-panel">
                  <ol className="ended-rows">
                    {previewRows.map((p, idx) => renderRow(p, idx, idx === myIndex))}
                  </ol>
                  {myExtraRow && (
                    <>
                      <div className="ended-rows-gap" aria-hidden="true">
                        •••
                      </div>
                      <ol className="ended-rows">
                        {renderRow(myExtraRow, myIndex, true)}
                      </ol>
                    </>
                  )}
                </div>
              )}

              {endViewTab === "review" && (
                <div role="tabpanel" className="ended-panel">
                  {reviewItems.length > 0 ? (
                    <ol className="ended-review-list">
                      {reviewItems.map((q) => (
                        <li
                          key={q.key}
                          className={`ended-review-item ${q.isCorrect ? "is-correct" : "is-wrong"}`}
                        >
                          <div className="ended-review-head">
                            <span className="ended-review-num">{q.num}</span>
                            {q.image && <img className="ended-review-image" src={q.image} alt="Savol rasmi" loading="lazy" />}
                            <p className="ended-review-question">{q.text}</p>
                            {q.isCorrect ? (
                              <FaCheckCircle
                                className="ended-review-icon"
                                aria-label="To'g'ri"
                              />
                            ) : (
                              <FaTimesCircle
                                className="ended-review-icon"
                                aria-label="Noto'g'ri"
                              />
                            )}
                          </div>
                          <dl className="ended-review-answers">
                            <div className={q.isCorrect ? "is-correct" : "is-wrong"}>
                              <dt>Sizning javobingiz</dt>
                              <dd>
                                {q.chosen !== null
                                  ? q.options?.[q.chosen] ?? "—"
                                  : "Javob berilmagan"}
                              </dd>
                            </div>
                            {!q.isCorrect && q.options?.[q.correctIndex] !== undefined && (
                              <div className="is-correct">
                                <dt>To'g'ri javob</dt>
                                <dd>{q.options[q.correctIndex]}</dd>
                              </div>
                            )}
                          </dl>
                          {q.explanation && (
                            <p className="ended-review-explanation">{q.explanation}</p>
                          )}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="no-review-text">Tahlil ma'lumotlari mavjud emas.</p>
                  )}
                </div>
              )}

              <div className="ended-actions">
                {nextGameOffer && isNextGameDismissed && (
                  <button
                    type="button"
                    className="exit-game-btn next-game-rejoin-btn"
                    onClick={handleJoinNextGame}
                  >
                    🎮 Yangi o'yinga qo'shilish
                  </button>
                )}
                <button
                  type="button"
                  className={`exit-game-btn ${
                    nextGameOffer && isNextGameDismissed ? "is-secondary" : ""
                  }`}
                  onClick={handleExitGame}
                >
                  <FaArrowLeft aria-hidden="true" /> Asosiy sahifaga qaytish
                </button>
              </div>
            </motion.div>
          </div>
        );
      })()}

      <AnimatePresence>
        {playerState === "ended" && nextGameOffer && !isNextGameDismissed && (
          <NextGameOffer
            key={nextGameOffer.sessionId}
            offer={nextGameOffer}
            onJoin={handleJoinNextGame}
            onDismiss={() => setIsNextGameDismissed(true)}
          />
        )}
      </AnimatePresence>

      {playerState !== "join" && sessionId && socket && (
        <LiveReactions
          socket={socket}
          sessionId={sessionId}
          senderName={name || "O'yinchi"}
          // Studiya ochiq bo'lsa tugma "Tayyor" ustiga chiqib qolmasin
          showTrigger={reactionsEnabled && !isStudioOpen}
          enabled={reactionsEnabled}
        />
      )}
    </div>
  );
}
