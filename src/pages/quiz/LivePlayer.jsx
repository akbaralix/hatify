import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import confetti from "canvas-confetti";
import { getFestiveConfettiOptions } from "../../season/newYear.js";
import { motion } from "framer-motion";
import {
  FaCheckCircle,
  FaTimesCircle,
  FaArrowLeft,
  FaClock,
  FaBookOpen,
  FaListOl,
  FaDice,
  FaCheck,
  FaPen,
  FaBolt,
  FaShieldAlt,
} from "react-icons/fa";

import {
  getAuthToken,
  getStoredAuthUser,
  updateStoredAuthUserFields,
} from "../../utils/authSession.js";
import {
  parseStoredJson,
  removeStorageKeys,
} from "../../utils/storageMigration.js";

import quizAvatar1 from "../../assets/quiz-avatar/quiz-avatar1.jpg";
import quizAvatar2 from "../../assets/quiz-avatar/quiz-avatar2.jpg";
import quizAvatar3 from "../../assets/quiz-avatar/quiz-avatar3.jpg";
import quizAvatar4 from "../../assets/quiz-avatar/quiz-avatar4.jpg";
import quizAvatar5 from "../../assets/quiz-avatar/quiz-avatar5.jpg";
import quizAvatar6 from "../../assets/quiz-avatar/quiz-avatar6.jpg";
import quizAvatar7 from "../../assets/quiz-avatar/quiz-avatar7.jpg";
import quizAvatar8 from "../../assets/quiz-avatar/quiz-avatar8.jpg";
import quizAvatar9 from "../../assets/quiz-avatar/quiz-avatar9.jpg";
import quizAvatar10 from "../../assets/quiz-avatar/quiz-avatar10.png";
import quizAvatar11 from "../../assets/quiz-avatar/quiz-avatar11.png";
import quizAvatar12 from "../../assets/quiz-avatar/quiz-avatar12.jpg";

import hatifyLogo from "../../assets/hatify_white_logo.png";

const QUIZ_AVATARS = [
  { id: 1, src: quizAvatar1, name: "Qahramon 1" },
  { id: 2, src: quizAvatar2, name: "Qahramon 2" },
  { id: 3, src: quizAvatar3, name: "Qahramon 3" },
  { id: 4, src: quizAvatar4, name: "Qahramon 4" },
  { id: 5, src: quizAvatar5, name: "Qahramon 5" },
  { id: 6, src: quizAvatar6, name: "Qahramon 6" },
  { id: 7, src: quizAvatar7, name: "Qahramon 7" },
  { id: 8, src: quizAvatar8, name: "Qahramon 8" },
  { id: 9, src: quizAvatar9, name: "Qahramon 9" },
  { id: 10, src: quizAvatar10, name: "Qahramon 10" },
  { id: 11, src: quizAvatar11, name: "Qahramon 11" },
  { id: 12, src: quizAvatar12, name: "Qahramon 12" },
];

import { joinByPin } from "../../api/quizApi.js";
import { sfx } from "../../utils/soundEffects.js";
import { toast } from "../../components/Toast/toast.js";
import LiveCountdown from "./countdown.jsx";
import LiveReactions from "./LiveReactions.jsx";
import StreakBadge from "./StreakBadge.jsx";
import {
  DEFAULT_COUNTDOWN_MS,
  COUNTDOWN_RESYNC_DELAY_MS,
  RANK_MEDALS,
  RESUMED_COUNTDOWN_FALLBACK_MS,
  URGENT_SECONDS,
  createLiveSocket,
  getOptionPalette,
  isTrueFalseQuestion,
  useLiveCountdownState,
  useServerSyncedTimer,
} from "./liveGameShared.js";
import "./LivePlayer.css";

// Serverdagi XP formulasi bilan bir xil — server xpEarned yubormaganda zaxira sifatida hisoblanadi
const XP_CONFIG = {
  PARTICIPATION_XP: 10,
  SCORE_XP_PERCENT: 0.03,
  RANK_BONUS: { 1: 20, 2: 10 },
  MAX_XP_PER_GAME: 200,
};

function calculateQuizXp(score = 0, rank = null) {
  const numScore = Math.max(0, Number(score) || 0);
  const scoreXp = Math.floor(numScore * XP_CONFIG.SCORE_XP_PERCENT);
  const rankBonus = XP_CONFIG.RANK_BONUS[rank] || 0;
  const rawTotal = XP_CONFIG.PARTICIPATION_XP + scoreXp + rankBonus;
  const total = Math.min(rawTotal, XP_CONFIG.MAX_XP_PER_GAME);

  return {
    participation: XP_CONFIG.PARTICIPATION_XP,
    scoreXp,
    rankBonus,
    total,
  };
}

const LIVE_PLAYER_STORAGE_KEY = "hatify_live_player";
const AWARDED_SESSIONS_KEY = "hatify_awarded_quiz_sessions";
const MAX_AWARDED_SESSIONS = 50;
const LEADERBOARD_PREVIEW_SIZE = 5;
const PODIUM_SIZE = 3;
// Bunday xatoda saqlangan o'yinchi sessiyasi yaroqsiz — qayta qo'shilish kerak
const STALE_SESSION_ERROR_MARKERS = [
  "topilmadi",
  "yakunlangan",
  "boshlangan",
  "qulflangan",
  "allaqachon band",
];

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
    // Eski versiyalar localStorage'da saqlagan
    removeStorageKeys([LIVE_PLAYER_STORAGE_KEY]);
  } catch {
    // storage yopiq bo'lsa tozalash shart emas
  }
}

function readAwardedSessions() {
  const parsed = parseStoredJson(localStorage.getItem(AWARDED_SESSIONS_KEY), []);
  return Array.isArray(parsed) ? parsed : [];
}

/** Anti-farm: XP berilgan sessiyalar ro'yxatiga qo'shadi (eng yangisi boshida). */
function markSessionAwarded(sid) {
  const updated = [sid, ...readAwardedSessions().filter((s) => s !== sid)].slice(
    0,
    MAX_AWARDED_SESSIONS,
  );
  localStorage.setItem(AWARDED_SESSIONS_KEY, JSON.stringify(updated));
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

function formatPlaceLabel(rank) {
  return RANK_MEDALS[rank - 1] ? `${RANK_MEDALS[rank - 1]} ${rank}-o'rin` : `#${rank}-o'rin`;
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
    const saved = readSavedLivePlayer();
    if (saved && saved.profilePic) return saved.profilePic;
    const u = getStoredAuthUser(null);
    if (u && u.profilePic) return u.profilePic;
    return quizAvatar1;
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

  const getLoggedInUser = useCallback(() => {
    const token = getAuthToken();
    if (!token) return null;
    const u = getStoredAuthUser(null);
    if (u && (u.firstName || u.name)) return u;
    return null;
  }, []);

  // 'pin' | 'name'
  const [joinStep, setJoinStep] = useState(() => (urlPin ? "name" : "pin"));
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);

  // Lobby ism tahrirlash
  const [isEditingName, setIsEditingName] = useState(false);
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
  } = useServerSyncedTimer({ urgentOnly: true });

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
  const hasAwardedXpRef = useRef(false);

  const socketRef = useRef(null);
  const hasAutoJoinedUrlPinRef = useRef(false);
  const sessionInfoRef = useRef({
    pin: "",
    sessionId: "",
    playerId: null,
    playerToken: null,
    name: "",
    profilePic: "",
  });

  /** Yangi savolni ekranga chiqaradi va avvalgi javob holatini tozalaydi. */
  const showQuestion = useCallback(
    (qData) => {
      currentQuestionRef.current = qData;
      sfx.playStart();
      setPlayerState("question");
      setCurrentQuestion(qData);
      setSelectedOption(null);
      setAnswerFeedback(null);
      pendingAnswerFeedbackRef.current = null;
      startSyncedTimer(qData.questionEndsAt, qData.timeLimit);
    },
    [startSyncedTimer],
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
        currentSocket.connect();
      } else {
        const savedLocal = readSavedLivePlayer() || {};
        currentSocket.emit("player:join", {
          sessionId: s.sessionId || savedLocal.sessionId,
          playerId: s.playerId || savedLocal.playerId,
          playerToken: s.playerToken || savedLocal.playerToken || "",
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
    }) => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }

      const activePic = profilePicToUse || quizAvatar1;

      sessionInfoRef.current = {
        pin: pinToUse,
        sessionId: sessionIdToUse,
        playerId: playerIdToUse || null,
        playerToken: playerTokenToUse || null,
        name: nameToUse,
        profilePic: activePic,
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
        });
      });

      newSocket.on("player:joined", (data) => {
        syncServerClock(data.serverTime);
        setPlayerId(data.playerId);
        sessionInfoRef.current.playerId = data.playerId;
        if (data.playerToken) {
          sessionInfoRef.current.playerToken = data.playerToken;
        }

        if (data.name) {
          setName(data.name);
          sessionInfoRef.current.name = data.name;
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
          if (data.hasAnswered) {
            setSelectedOption(data.chosenIndex);
            setPlayerState("answered");
            if (data.myAnswer) {
              pendingAnswerFeedbackRef.current = {
                ...data.myAnswer,
                questionIndex: data.currentQuestion.questionIndex,
              };
            }
          } else {
            pendingAnswerFeedbackRef.current = null;
            setSelectedOption(null);
            setPlayerState("question");
          }
        } else if (data.status === "answer" && data.currentQuestion) {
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
          stopCountdown();
          clearQuestionTimer();
          setPlayerState("ended");
          if (data.score !== undefined) setTotalScore(data.score);
          if (data.leaderboard) setFinalLeaderboard(data.leaderboard);
          if (data.questionsReview) setQuestionsReview(data.questionsReview);
          if (data.myRank) setMyRank(data.myRank);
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
          setName(data.name);
          sessionInfoRef.current.name = data.name;
          updateSavedLivePlayer({ name: data.name });
        }
      });

      newSocket.on("player:name:error", (data) => {
        if (data?.msg) toast.warning(data.msg);
      });

      newSocket.on("session:hide-texts-toggled", (data) => {
        setHideTexts(Boolean(data?.hideTextOnPlayers));
      });

      newSocket.on("session:reactions-toggled", (data) => {
        setReactionsEnabled(data?.reactionsEnabled !== false);
      });

      newSocket.on("player:join:error", (data) => {
        const msg = data?.msg || "O'yinga qo'shilishda xatolik";
        setErrorMsg(msg);
        toast.error(msg);
        setIsJoining(false);
        if (STALE_SESSION_ERROR_MARKERS.some((marker) => msg.includes(marker))) {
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
        if (data?.msg) {
          toast.warning(data.msg);
        }
        if (!data?.msg?.includes("tugagan") && !data?.msg?.includes("Vaqt")) {
          setSelectedOption(null);
          setPlayerState("question");
        }
      });

      newSocket.on("question:ended", (data) => {
        syncServerClock(data?.serverTime);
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

        const lb = data.allLeaderboard || data.leaderboard || [];
        const foundIdx = findMyLeaderboardIndex(
          lb,
          sessionInfoRef.current.playerId,
          sessionInfoRef.current.name,
        );
        const lbPlayer = foundIdx !== -1 ? lb[foundIdx] : null;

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

        if (foundIdx !== -1) {
          setCurrentRank(foundIdx + 1);
          setTotalPlayersCount(data.totalPlayers || lb.length);
        } else if (feedback?.rank) {
          setCurrentRank(feedback.rank);
        }

        setPlayerState("answer_result");
      });

      newSocket.on("game:ended", (data) => {
        syncServerClock(data?.serverTime);
        clearQuestionTimer();
        resetCountdown();
        pendingAnswerFeedbackRef.current = null;
        setPlayerState("ended");
        setFinalLeaderboard(data.leaderboard || []);
        if (data.questionsReview) {
          setQuestionsReview(data.questionsReview);
        }

        const found = findMyLeaderboardIndex(
          data.leaderboard,
          sessionInfoRef.current.playerId,
          sessionInfoRef.current.name || nameToUse,
        );
        if (found !== -1) {
          const me = data.leaderboard[found];
          const rank = found + 1;
          setMyRank(rank);
          const finalScore = typeof me?.score === "number" ? me.score : 0;
          setTotalScore(finalScore);
          if (Array.isArray(me?.answers)) {
            setMyAnswerHistory(me.answers);
          }
          if (found < PODIUM_SIZE) {
            sfx.playFanfare();
            confetti({
              particleCount: 100,
              spread: 70,
              origin: { y: 0.6 },
              ...getFestiveConfettiOptions(confetti),
            });
          }

          // ===== XP TIZIMI & ANTI-FARM =====
          // XP faqat yakunlangan o'yin uchun beriladi
          const sid = String(
            sessionInfoRef.current?.sessionId || sessionIdToUse || "",
          );

          // Anti-farm: sessiya ID bo'yicha takroriy XP olishdan himoyalash
          let isAlreadyClaimed = false;
          try {
            isAlreadyClaimed = Boolean(sid) && readAwardedSessions().includes(sid);
          } catch {
            isAlreadyClaimed = false;
          }

          // Serverdan kelgan xpEarned ma'lumotini tekshirish
          let xpData = me?.xpEarned;
          if (xpData?.duplicate) {
            isAlreadyClaimed = true;
          }

          if (!xpData || isAlreadyClaimed) {
            const calculated = calculateQuizXp(finalScore, rank);
            xpData = {
              ...calculated,
              total: isAlreadyClaimed ? 0 : calculated.total,
              duplicate: isAlreadyClaimed,
            };
          }

          setXpReward(xpData);

          // Agar bu sessiyada hali XP berilmagan bo'lsa va takroriy bo'lmasa:
          if (
            !isAlreadyClaimed &&
            !hasAwardedXpRef.current &&
            xpData.total > 0
          ) {
            hasAwardedXpRef.current = true;
            try {
              // 1. Sessiyani saqlab qo'yish (Anti-farm ro'yxati)
              if (sid) {
                markSessionAwarded(sid);
              }

              // 2. Foydalanuvchi profiliga XP qo'shish
              updateStoredAuthUserFields((parsedUser) => ({
                ...parsedUser,
                xp: (Number(parsedUser.xp) || 0) + xpData.total,
                solvedQuizzes: (Number(parsedUser.solvedQuizzes) || 0) + 1,
              }));
            } catch (err) {
              console.error("Foydalanuvchiga XP yozishda xatolik:", err);
            }
          }
        }
      });
    },
    [
      syncServerClock,
      clearQuestionTimer,
      startSyncedTimer,
      getLoggedInUser,
      showQuestion,
      resetCountdown,
      stopCountdown,
      clearCountdownFallback,
      beginCountdown,
      isCountingDownRef,
      countdownFinishedRef,
      pendingQuestionRef,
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
      setJoinStep("name");
      setIsVerifyingPin(false);
    } catch (err) {
      setErrorMsg(err.message || "Bunday kodli faol o'yin topilmadi!");
      setIsVerifyingPin(false);
    }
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
      let targetSessionId = sessionId;
      if (!targetSessionId) {
        const res = await joinByPin(pin.trim());
        if (!res || !res.sessionId) {
          setErrorMsg("Bunday o'yin topilmadi!");
          setIsJoining(false);
          return;
        }
        targetSessionId = res.sessionId;
        applyPinLookup(res);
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
      if (activeSocket && sessionId && playerId) {
        activeSocket.emit("player:update-name", {
          sessionId,
          playerId,
          name: trimmed,
        });
      }
      toast.success("Ismingiz yangilandi! ✨");
    }
    setIsEditingName(false);
  };

  // URL orqali kirilganda va sessiyani qayta tiklash
  useEffect(() => {
    let cancelled = false;
    const saved = readSavedLivePlayer();

    if (
      saved &&
      saved.sessionId &&
      saved.playerId &&
      saved.playerToken &&
      saved.pin &&
      urlPin &&
      urlPin.trim() === saved.pin
    ) {
      setPin(saved.pin);
      if (saved.name) setName(saved.name);
      if (saved.profilePic) setProfilePic(saved.profilePic);
      setSessionId(saved.sessionId);
      setPlayerId(saved.playerId);
      setIsJoining(true);

      connectToGame({
        pinToUse: saved.pin,
        sessionIdToUse: saved.sessionId,
        playerIdToUse: saved.playerId,
        playerTokenToUse: saved.playerToken,
        nameToUse: saved.name,
        profilePicToUse: saved.profilePic,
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

    if (urlPin) {
      const cleanPin = urlPin.trim();
      setPin(cleanPin);

      const loggedUser = getLoggedInUser();
      const accountName = loggedUser?.firstName
        ? `${loggedUser.firstName || ""}`.trim()
        : loggedUser?.name || "";

      if (loggedUser && accountName && !hasAutoJoinedUrlPinRef.current) {
        hasAutoJoinedUrlPinRef.current = true;
        setName(accountName);
        setIsJoining(true);

        joinByPin(cleanPin)
          .then((res) => {
            if (res && res.sessionId) {
              applyPinLookup(res);
              connectToGame({
                pinToUse: cleanPin,
                sessionIdToUse: res.sessionId,
                playerIdToUse: null,
                nameToUse: accountName,
                profilePicToUse: loggedUser.profilePic || quizAvatar1,
              });
            } else {
              setErrorMsg("Bunday o'yin topilmadi!");
              setIsJoining(false);
              setJoinStep("name");
            }
          })
          .catch((err) => {
            setErrorMsg(err.message || "Ulanishda xatolik yuz berdi");
            setIsJoining(false);
            setJoinStep("name");
          });
      } else {
        setJoinStep("name");
        joinByPin(cleanPin)
          .then((res) => {
            if (cancelled) return;
            if (res && res.sessionId) {
              applyPinLookup(res);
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
      }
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

  const handleRandomAvatar = () => {
    const available = QUIZ_AVATARS.filter((a) => a.src !== profilePic);
    const pick =
      available[Math.floor(Math.random() * available.length)] ||
      QUIZ_AVATARS[0];
    handleSelectAvatar(pick.src);
  };

  const handleSelectOption = (index) => {
    if (selectedOption !== null || timeLeft <= 0 || !currentQuestion) return;

    const activeSocket = socketRef.current || socket;
    if (!activeSocket || !activeSocket.connected) {
      toast.warning("Server bilan aloqa uzilgan, qayta ulanilmoqda...");
      activeSocket?.connect();
      return;
    }

    if (!sessionId || !playerId) return;

    setSelectedOption(index);
    setPlayerState("answered");

    const qIdx = currentQuestion.questionIndex;
    setMyAnswerHistory((prev) => {
      const filtered = prev.filter((item) => item.questionIndex !== qIdx);
      return [...filtered, { questionIndex: qIdx, chosenIndex: index }];
    });

    activeSocket.emit("player:answer", {
      sessionId,
      playerId,
      questionIndex: qIdx,
      chosenIndex: index,
    });
  };

  const handleExitGame = () => {
    clearSavedLivePlayer();
    hasAwardedXpRef.current = false;
    setXpReward(null);
    clearQuestionTimer();
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    navigate("/");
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
        />
      )}

      {/* Top mini header */}
      {name && playerState !== "join" && (
        <header className="player-top-header">
          <div className="player-name-badge">
            <span className="player-badge-avatar-wrap">
              {profilePic ? (
                <img
                  src={profilePic}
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

      {/* ==================== 1. JOIN SCREEN ==================== */}
      {playerState === "join" && (
        <div className="player-join-container">
          <div className="player-join-card" key={joinStep}>
            <img src={hatifyLogo} alt="Hatify" />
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
                  {quizTitle && <p className="join-quiz-title">{quizTitle}</p>}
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
            <div className="pulse-avatar-circle">
              {profilePic ? (
                <img src={profilePic} alt={name} className="pulse-avatar-img" />
              ) : (
                name.charAt(0).toUpperCase()
              )}
            </div>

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
            <div className="hatify-avatar-picker-box">
              <div className="picker-header">
                <span className="picker-title">🎭 Avataringizni tanlang</span>
                <button
                  type="button"
                  className="random-avatar-btn"
                  onClick={handleRandomAvatar}
                  title="Tasodifiy avatar"
                >
                  <FaDice /> Tasodifiy
                </button>
              </div>

              <div className="hatify-avatar-grid">
                {QUIZ_AVATARS.map((av) => {
                  const isSelected = profilePic === av.src;
                  return (
                    <motion.button
                      key={av.id}
                      type="button"
                      whileHover={{ scale: 1.1 }}
                      whileTap={{ scale: 0.95 }}
                      className={`hatify-avatar-item ${
                        isSelected ? "selected" : ""
                      }`}
                      onClick={() => handleSelectAvatar(av.src)}
                      title={av.name}
                    >
                      <img
                        src={av.src}
                        alt={av.name}
                        className="hatify-avatar-img"
                      />
                      {isSelected && (
                        <div className="avatar-check-badge">
                          <FaCheck />
                        </div>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </motion.div>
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
                  <h3>{currentQuestion.text}</h3>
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
                      style={{
                        backgroundColor: color.bg,
                        boxShadow: "rgba(0, 0, 0, 0.2) 0px -6px 0px 0px inset",
                      }}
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
                  ? "Vaqt tugadi! Javob belgilanmadi"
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
      {playerState === "ended" && (
        <div className="player-ended-view">
          <motion.div
            className="ended-card"
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
          >
            <div className="ended-trophy-icon">🏆</div>
            <h2>O'yin yakunlandi!</h2>
            <div className="my-rank-banner">
              <div className="my-rank-avatar-wrapper">
                <img
                  src={profilePic || quizAvatar1}
                  alt={name}
                  className="my-rank-avatar-img"
                />
                {myRank === 1 && <span className="my-rank-crown">👑</span>}
              </div>
              {myRank ? (
                <>
                  <span className="rank-highlight">{formatPlaceLabel(myRank)}</span>
                </>
              ) : (
                <span className="rank-title">Ishtirokingiz uchun rahmat!</span>
              )}
              <span className="final-points">
                To'plangan ball: {totalScore}
              </span>
            </div>

            {xpReward && (
              <div
                className={`player-xp-reward-card ${
                  xpReward.duplicate ? "is-duplicate" : ""
                }`}
              >
                <div className="xp-reward-badge-header">
                  <div className="xp-bubble-pill">
                    <FaBolt className="xp-lightning-icon" />
                    <span className="xp-bubble-amount">
                      {xpReward.duplicate ? "+0 XP" : `+${xpReward.total} XP`}
                    </span>
                  </div>
                  <div className="xp-badge-info">
                    <span className="xp-badge-title">
                      {xpReward.duplicate
                        ? "Takroriy o'yin (XP berilmaydi)"
                        : "O'yindan yutilgan XP"}
                    </span>
                  </div>
                </div>

                {xpReward.duplicate ? (
                  <div className="xp-duplicate-notice">
                    <FaShieldAlt className="xp-shield-icon" />
                    <span>
                      Ushbu o'yin uchun XP avval hisoblangan. Qayta o'ynash
                      orqali XP farm qilishdan himoyalangan.
                    </span>
                  </div>
                ) : (
                  <div className="xp-breakdown-details">
                    <div className="xp-breakdown-row">
                      <span className="xp-breakdown-name">
                        🎮 Ishtirok uchun:
                      </span>
                      <span className="xp-breakdown-value">
                        +{xpReward.participation} XP
                      </span>
                    </div>
                    <div className="xp-breakdown-row">
                      <span className="xp-breakdown-name">
                        🎯 Ballning 3% ulushi:
                      </span>
                      <span className="xp-breakdown-value">
                        +{xpReward.scoreXp} XP
                      </span>
                    </div>
                    {xpReward.rankBonus > 0 && (
                      <div className="xp-breakdown-row rank-bonus-row">
                        <span className="xp-breakdown-name">
                          {myRank === 1
                            ? "🥇 1-o'rin bonusi:"
                            : "🥈 2-o'rin bonusi:"}
                        </span>
                        <span className="xp-breakdown-value bonus-val">
                          +{xpReward.rankBonus} XP
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="ended-subtabs">
              <button
                type="button"
                className={`ended-tab-btn ${
                  endViewTab === "leaderboard" ? "active" : ""
                }`}
                onClick={() => setEndViewTab("leaderboard")}
              >
                <FaListOl /> Top ishtirokchilar
              </button>
              <button
                type="button"
                className={`ended-tab-btn ${
                  endViewTab === "review" ? "active" : ""
                }`}
                onClick={() => setEndViewTab("review")}
              >
                <FaBookOpen /> Xatolar ustida ishlash
              </button>
            </div>

            {endViewTab === "leaderboard" && (
              <div className="player-top3-list">
                <h4>Top ishtirokchilar reytingi:</h4>
                {finalLeaderboard.slice(0, LEADERBOARD_PREVIEW_SIZE).map((p, idx) => {
                  const isCurrent = playerId
                    ? Boolean(p.id && String(p.id) === String(playerId))
                    : Boolean(
                        name &&
                        p.name?.trim().toLowerCase() ===
                          name?.trim().toLowerCase(),
                      );
                  const pAvatar = isCurrent
                    ? profilePic || p.profilePic
                    : p.profilePic;

                  return (
                    <div
                      key={p.id || idx}
                      className={`top3-item ${
                        idx === 0 ? "first" : ""
                      } ${isCurrent ? "me-highlight" : ""}`}
                    >
                      <div className="top3-item-left">
                        <span className="top3-rank-icon">
                          {RANK_MEDALS[idx] || `${idx + 1}.`}
                        </span>
                        {pAvatar ? (
                          <img
                            src={pAvatar}
                            alt={p.name}
                            className="top3-player-avatar"
                          />
                        ) : (
                          <span className="top3-player-avatar-fallback">
                            {p.name?.charAt(0).toUpperCase()}
                          </span>
                        )}
                        <span className="top3-player-name">
                          <StreakBadge streak={p.streak} />
                          {p.name}{" "}
                          {isCurrent && <span className="me-label">(Siz)</span>}
                        </span>
                      </div>
                      <div className="top3-item-right">
                        <strong>{p.score} ball</strong>
                        {p.xpEarned?.total > 0 && (
                          <span className="top3-xp-pill">
                            <FaBolt className="top3-xp-icon" /> +
                            {p.xpEarned.total} XP
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {endViewTab === "review" && (
              <div className="player-review-list">
                <h4>Savollar va tahlil:</h4>
                {questionsReview.length > 0 ? (
                  questionsReview.map((q, idx) => {
                    const myAns = myAnswerHistory.find(
                      (a) => a.questionIndex === idx,
                    );
                    const isMyCorrect = myAns?.chosenIndex === q.correctIndex;

                    return (
                      <div
                        key={idx}
                        className={`review-question-card ${
                          isMyCorrect ? "correct-border" : "wrong-border"
                        }`}
                      >
                        <div className="review-q-header">
                          <span className="review-q-num">#{idx + 1}</span>
                          <span className="review-q-title">{q.text}</span>
                          <span className="review-status-icon">
                            {isMyCorrect ? (
                              <FaCheckCircle style={{ color: "var(--color-success)" }} />
                            ) : (
                              <FaTimesCircle style={{ color: "var(--color-danger)" }} />
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="no-review-text">
                    Tahlil ma'lumotlari mavjud emas.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              className="exit-game-btn"
              onClick={handleExitGame}
            >
              <FaArrowLeft /> Asosiy sahifaga qaytish
            </button>
          </motion.div>
        </div>
      )}

      {playerState !== "join" && sessionId && socket && (
        <LiveReactions
          socket={socket}
          sessionId={sessionId}
          senderName={name || "O'yinchi"}
          showTrigger={reactionsEnabled}
          enabled={reactionsEnabled}
        />
      )}
    </div>
  );
}
