import { memo, useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import confetti from "canvas-confetti";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  ChartColumn,
  Check,
  Copy,
  Eye,
  EyeOff,
  ImageIcon,
  Link2,
  ListOrdered,
  Lock,
  LockOpen,
  Maximize,
  Menu,
  Minimize,
  Pause,
  Play,
  Power,
  Radio,
  SkipForward,
  Smile,
  TriangleAlert,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { toast } from "../../components/Toast/toast.js";
import { sfx } from "../../utils/soundEffects.js";
import { endSong } from "../../utils/endSongPlayer.js";
import {
  getAuthToken,
  getCurrentUserId,
  subscribeAuthToken,
} from "../../utils/authSession.js";
import { endGameSession } from "../../api/quizApi.js";
import LiveCountdown from "./countdown.jsx";
import { useTelegramBackGuard } from "../../hooks/useTelegramBackGuard.js";
import backgroundImage from "../../assets/images/game/live-game-bg.jpg";
import quizBgMath from "../../assets/images/quiz/quiz_bg_math_1795793371507.jpg";
import quizBgAstronomy from "../../assets/images/quiz/quiz_bg_astronomy_1795793371984.jpg";
import quizBgKnowledge from "../../assets/images/quiz/quiz_bg_knowledge_1795793372275.jpg";
import quizBgLogic from "../../assets/images/quiz/quiz_bg_logic_1795793372533.jpg";
import quizBgScience from "../../assets/images/quiz/quiz_bg_science_1795793372766.jpg";
import hostnavlogo from "../../assets/images/logo/hatify_white_logo.png";
import lobbyAudio from "../../assets/sounds/hatify-lobby-music.mp3";
import lobbyAudio1 from "../../assets/sounds/hatify-lobby-music1.mp3";
import lobbyAudio2 from "../../assets/sounds/hatify-lobby-music2.mp3";

import liveResponseWait from "../../assets/sounds/hatify-lobby-wait-music.mp3";

import lobbyStatsAudio from "../../assets/sounds/hatify-lobby-stats-music.m4a";

import LiveReactions from "./LiveReactions.jsx";
import StreakBadge from "./StreakBadge.jsx";
import RankChangeBadge from "./RankChangeBadge.jsx";
import NextGamePicker from "./NextGamePicker.jsx";
import { avatarImageSrc, buildAvatarId, parseAvatar } from "./hatifyAvatar.js";
import {
  forgetActiveHostSession,
  rememberActiveHostSession,
} from "./activeHostSession.js";
import {
  DEFAULT_COUNTDOWN_MS,
  COUNTDOWN_RESYNC_DELAY_MS,
  RANK_MEDALS,
  RESUMED_COUNTDOWN_FALLBACK_MS,
  URGENT_SECONDS,
  createLiveSocket,
  getOptionPalette,
  getPlayerKey,
  isTrueFalseQuestion,
  reconnectNow,
  useLiveCountdownState,
  useServerSyncedTimer,
} from "./liveGameShared.js";
import "./LiveHost.css";

const HOST_BG_STORAGE_KEY = "hatify_host_bg_theme";
const WAIT_MUSIC_TRACKS = 3;
// Tugmadagi sanoq va haqiqiy o'tish bitta qiymatdan olinadi — sanoq 0 ga yetganda o'tiladi
const AUTO_NEXT_COUNTDOWN_SEC = 4;
const AUTO_NEXT_DELAY_MS = AUTO_NEXT_COUNTDOWN_SEC * 1000;
const END_GAME_SOCKET_TIMEOUT_MS = 1800;
const LOCK_ACK_TIMEOUT_MS = 5000;
const REMOVE_ACK_TIMEOUT_MS = 5000;
/** Sensorli ekranda birinchi bosish chiziqni tortadi, shu vaqt ichida ikkinchisi chiqaradi. */
const REMOVE_ARMED_MS = 2500;
const CONFETTI_DURATION_MS = 3500;
const CONFETTI_COLORS = ["#6161ff", "#ffffff", "#fdab3d", "#ff7575", "#00c875"];
const LEADERBOARD_ROW_STAGGER_SEC = 0.1;

/** PIN uchtadan ajratib ko'rsatiladi: uzoqdan o'qish va terish oson (nusxalanganda bo'shliqsiz). */
function PinDigits({ pin }) {
  const digits = String(pin);
  const middle = Math.ceil(digits.length / 2);
  return (
    <>
      <span>{digits.slice(0, middle)}</span>
      <span>{digits.slice(middle)}</span>
    </>
  );
}

/** Qo'shilish panelidagi katak: nomi va qiymati. Bosilsa nusxalanadi. */
function LobbyCell({ label, copyTitle, onCopy, disabled, children }) {
  return (
    <button
      type="button"
      className="lobby-cell"
      onClick={onCopy}
      disabled={disabled}
      title={copyTitle}
    >
      <span className="lobby-cell__label">
        {label}
        <Copy size={15} strokeWidth={2.2} aria-hidden="true" />
      </span>
      {children}
    </button>
  );
}

/** PIN kelguncha: 6 ta nuqta birin-ketin tepadan tushib, joyiga qo'nadi. */
function PinLoadingDots() {
  return (
    <span
      className="pin-loading-dots"
      role="status"
      aria-label="PIN kod yuklanmoqda"
    >
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} style={{ "--dot-i": i }} aria-hidden="true">
          .
        </span>
      ))}
    </span>
  );
}

// Ro'yxatda hamma o'yinchi bor: faqat birinchi qatorlar navbatma-navbat chiqadi, qolganlari birga
const LEADERBOARD_STAGGER_MAX_ROWS = 10;
const rowDelay = (idx) =>
  Math.min(idx, LEADERBOARD_STAGGER_MAX_ROWS) * LEADERBOARD_ROW_STAGGER_SEC;

/** Podium tartibi: 2-o'rin chapda, 1-o'rin markazda, 3-o'rin o'ngda. */
const PODIUM_PILLARS = [
  { place: 2, tone: "silver", fallback: "🥈", blockDelay: 0.15 },
  { place: 1, tone: "gold", fallback: "👑", blockDelay: 0.3 },
  { place: 3, tone: "bronze", fallback: "🥉", blockDelay: 0 },
];

/*
 * G'oliblarni e'lon qilish ketma-ketligi: avval ustunlar ko'tariladi, so'ng 3-o'rin,
 * keyin 2-o'rin, baraban sadosidan keyin esa 1-o'rin nur ostida sakrab chiqadi.
 * podiumStage: 0 — hech kim ko'rinmaydi, 1 — 3-o'rin, 2 — 2-o'rin, 3 — 1-o'rin, 4 — hammasi tayyor.
 */
const PODIUM_DONE_STAGE = 4;
/** Ustunlar ko'tarilib bo'lgach birinchi o'rin shuncha vaqtdan keyin ochiladi. */
const PODIUM_FIRST_REVEAL_MS = 1300;
/** 1-o'rin navbati: nur va quyosh darhol chiqadi, g'olib shuncha kutishdan keyin ochiladi. */
const PODIUM_WINNER_SUSPENSE_MS = 4000;
const PODIUM_AFTER_WINNER_MS = 1800;
/**
 * "Game end song.mp3" dagi zarb nuqtalari (soniya): har bir o'rin musiqaning yangi bo'limi
 * boshlangan zarbda ochiladi — 4.27 s yangi qatlam, 8.27 s kuchliroq qatlam, 14.27 s asosiy "drop".
 */
const PODIUM_SONG_CUES = { 3: 4.27, 2: 8.27, 1: 14.27 };

/** O'rin shu bosqichda ochilganmi (3-o'rin 1-bosqichda, 1-o'rin 3-bosqichda). */
const isPlaceRevealed = (place, stage) => stage >= 4 - place;

function copyToClipboard(text, successMessage, errorMessage) {
  navigator.clipboard
    .writeText(text)
    .then(() => toast.success(successMessage))
    .catch(() => toast.error(errorMessage));
}

function readSavedBackgroundId(backgrounds) {
  try {
    const saved = localStorage.getItem(HOST_BG_STORAGE_KEY);
    if (saved && backgrounds.some((bg) => bg.id === saved)) {
      return saved;
    }
  } catch {
    // localStorage yopiq bo'lsa standart fon ishlatiladi
  }
  return "default";
}

/** Hatify qahramoni bo'lsa doiraga qirqilmaydi — personaj butunligicha ko'rinadi. */
const heroClass = (pic) => (parseAvatar(pic) ? "is-hero" : "");

/** Bo'sh kutish zalida ko'rinadigan qahramonlar (Jasur, markazda maskot Hatifyjon, Temur). */
const WAITING_HEROES = [3, 17, 1];
/** Ketma-ket qo'shilgan o'yinchilar uchun "qo'shildi" ovozi shundan tez-tez chalinmaydi. */
const JOIN_SOUND_MIN_GAP_MS = 180;

/**
 * Lobbidagi bitta o'yinchi. Kahoot'dagi kabi: ustiga borilsa ism ustidan chiziq tortiladi,
 * bosilsa o'yinchi chiqariladi. Sensorli ekranda "ustiga borish" yo'q — birinchi bosish faqat
 * chiziqni tortadi, ikkinchisi chiqaradi (bexos tegib ketish o'yinchini chiqarib yubormasin).
 * memo: yangi o'yinchi qo'shilganda faqat o'sha element chiziladi — aks holda yuzlab
 * o'yinchili lobbida har bir qo'shilish butun ro'yxatni qayta chizardi.
 */
const LobbyPlayerChip = memo(function LobbyPlayerChip({ player, onRemove }) {
  const [removal, setRemoval] = useState("idle"); // idle | armed | removing
  const isTouchRef = useRef(false);

  useEffect(() => {
    if (removal !== "armed") return undefined;
    const timer = setTimeout(() => setRemoval("idle"), REMOVE_ARMED_MS);
    return () => clearTimeout(timer);
  }, [removal]);

  const handleClick = async (event) => {
    // Ikki marta bosishning ikkinchisi: birinchisida o'yinchi ketadi va o'rniga qo'shnisi
    // suriladi — hisobga olinmasa, begunoh o'yinchi ham chiqib ketardi
    if (!isTouchRef.current && event.detail > 1) return;
    if (isTouchRef.current && removal !== "armed") {
      setRemoval("armed");
      toast.info("Chiqarish uchun yana bir marta bosing", {
        toastId: "remove-player-hint",
        autoClose: REMOVE_ARMED_MS,
      });
      return;
    }
    setRemoval("removing");
    const removed = await onRemove(getPlayerKey(player));
    if (!removed) setRemoval("idle");
  };

  return (
    <motion.button
      type="button"
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0, opacity: 0 }}
      className={`lobby-player-chip ${heroClass(player.profilePic)} ${player.connected === false ? "is-offline" : ""} ${removal === "idle" ? "" : `is-${removal}`}`}
      onPointerDown={(e) => {
        isTouchRef.current = e.pointerType !== "mouse";
      }}
      onClick={handleClick}
      disabled={removal === "removing"}
      aria-label={`${player.name} — o'yindan chiqarish`}
      title={player.connected === false ? "Aloqa uzilgan" : "O'yindan chiqarish"}
    >
      <span className="player-avatar-circle">
        {player.profilePic ? (
          <img
            src={avatarImageSrc(player.profilePic)}
            alt={player.name}
            className="player-avatar-img"
            loading="lazy"
            decoding="async"
          />
        ) : (
          player.name?.charAt(0).toUpperCase()
        )}
      </span>
      <span className="player-chip-name">{player.name}</span>
    </motion.button>
  );
});

/** G'oliblar podiumidagi bitta ustun: o'yinchi o'z navbati kelganda chiqadi. */
// Kirish animatsiyalari bir martalik va qisqa, shuning uchun "harakatni kamaytirish" rejimida ham
// ko'rsatiladi (aks holda Windows'da animatsiyalari o'chirilgan hostlar e'lonni ko'rmaydi).
// Cheksiz aylanadigan nur va pulsatsiyalar esa bu rejimda CSS orqali to'xtatiladi.
function PodiumPillar({ player, pillar, revealed, suspense = false }) {
  const { place, tone, fallback, blockDelay } = pillar;
  const isWinner = place === 1;
  // 1-o'rin navbati kelgan payt (hali ochilmagan) — nur va quyosh oldindan yonadi
  const isLit = isWinner && (revealed || suspense);
  return (
    <div
      className={`podium-pillar pillar-${place} ${revealed ? "is-revealed" : ""}`}
    >
      {/* 1-o'rin: tepadan tushadigan yorug'lik */}
      <AnimatePresence>
        {isLit && (
          <motion.span
            key="spotlight"
            className="podium-spotlight"
            aria-hidden="true"
            initial={{ opacity: 0, scaleX: 0.3 }}
            animate={{ opacity: 1, scaleX: 1 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
          />
        )}
      </AnimatePresence>

      <div className="pillar-player-slot">
        <AnimatePresence mode="wait">
          {revealed ? (
            <motion.div
              key="player"
              className="pillar-player-info"
              initial={
                isWinner
                  ? { y: 150, scale: 0.35, opacity: 0 }
                  : { y: 46, scale: 0.6, opacity: 0 }
              }
              animate={{ y: 0, scale: 1, opacity: 1 }}
              transition={
                isWinner
                  ? { type: "spring", stiffness: 160, damping: 10, mass: 1.1 }
                  : { type: "spring", stiffness: 260, damping: 17 }
              }
            >
              {isWinner && (
                <span className="podium-winner-rays" aria-hidden="true" />
              )}
              <div
                className={`pillar-avatar ${tone} ${heroClass(player.profilePic)}`}
              >
                {player.profilePic ? (
                  <img
                    src={avatarImageSrc(player.profilePic)}
                    alt={player.name}
                    className="pillar-avatar-img"
                  />
                ) : (
                  fallback
                )}
              </div>
              <span className="pillar-player-name">
                <span className="pillar-name-text">{player.name}</span>
                <StreakBadge streak={player.streak} />
              </span>
              <span className="pillar-score">{player.score} ball</span>
            </motion.div>
          ) : (
            <motion.span
              key="mystery"
              className="pillar-mystery-wrap"
              aria-label={`${place}-o'rin hali e'lon qilinmadi`}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.4, transition: { duration: 0.18 } }}
              transition={{ duration: 0.25, delay: blockDelay + 0.3 }}
            >
              {isLit && (
                <span
                  className="podium-winner-rays is-waiting"
                  aria-hidden="true"
                />
              )}
              <span className="pillar-mystery" aria-hidden="true">
                ?
              </span>
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <motion.div
        className={`pillar-block block-${place}`}
        initial={{ y: "100%", opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{
          delay: blockDelay,
          duration: 0.6,
          ease: [0.2, 0.8, 0.2, 1],
        }}
      >
        <span className="rank-num">{place}</span>
      </motion.div>
    </div>
  );
}

const TIMER_RADIUS = 31;
const TIMER_CIRCUMFERENCE = 2 * Math.PI * TIMER_RADIUS;

/** Savol taymeri: qolgan vaqt halqa ko'rinishida — proyektorda uzoqdan ham sezilarli. */
function QuestionTimer({ timeLeft, timeLimit }) {
  const progress = Math.min(
    1,
    Math.max(0, timeLeft / Math.max(1, Number(timeLimit) || 1)),
  );
  return (
    <div
      className={`countdown-circle-badge ${timeLeft <= URGENT_SECONDS ? "urgent" : ""}`}
      role="timer"
      aria-label={`${timeLeft} soniya qoldi`}
    >
      <svg viewBox="0 0 72 72" aria-hidden="true">
        <circle className="timer-track" cx="36" cy="36" r={TIMER_RADIUS} />
        <circle
          className="timer-progress"
          cx="36"
          cy="36"
          r={TIMER_RADIUS}
          strokeDasharray={TIMER_CIRCUMFERENCE}
          strokeDashoffset={TIMER_CIRCUMFERENCE * (1 - progress)}
        />
      </svg>
      <span className="timer-value">{timeLeft}</span>
    </div>
  );
}

/** Oq kartalar sarlavhasi: rangli ikon plitkasi + nom (saytdagi bo'lim sarlavhalari kabi). */
function HostCardHeader({ icon: Icon, tone, title }) {
  return (
    <div className="host-card-header">
      <span className={`host-section-tile tone-${tone}`} aria-hidden="true">
        <Icon size={18} strokeWidth={2.2} />
      </span>
      <h3>{title}</h3>
    </div>
  );
}

const QUIZ_BACKGROUNDS = [
  { id: "default", label: "Klassik arena", src: backgroundImage },
  { id: "math", label: "Matematika", src: quizBgMath },
  { id: "astronomy", label: "Kosmos", src: quizBgAstronomy },
  { id: "knowledge", label: "Kutubxona", src: quizBgKnowledge },
  { id: "logic", label: "Mantiq", src: quizBgLogic },
  { id: "science", label: "Fizika & Kimyo", src: quizBgScience },
];

/**
 * Keyingi o'yinga o'tilganda (/quiz/host/:sessionId o'zgaradi) sahifa holati
 * to'liq yangidan boshlanishi uchun har bir sessiya alohida komponent nusxasi.
 */
export default function LiveHost() {
  const { sessionId } = useParams();
  return <LiveHostScreen key={sessionId} />;
}

function LiveHostScreen() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [socket, setSocket] = useState(null);
  const [gameState, setGameState] = useState("lobby"); // 'lobby' | 'question' | 'answer' | 'ended'
  const [sessionError, setSessionError] = useState("");
  const [pin, setPin] = useState("");
  const [quizTitle, setQuizTitle] = useState("");
  const [quizId, setQuizId] = useState("");
  const [isNextGameOpen, setIsNextGameOpen] = useState(false);
  const [creatorId, setCreatorId] = useState(null);
  const [players, setPlayers] = useState([]);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [isQrZoomed, setIsQrZoomed] = useState(false);
  // sfx — umumiy obyekt: oldingi sahifada ovoz o'chirilgan bo'lsa UI ham shuni ko'rsatsin
  const [isMuted, setIsMuted] = useState(() => Boolean(sfx.isMuted));
  const [waitAudioIndex, setWaitAudioIndex] = useState(0);

  // Host drawer & session preferences
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [confirmEndStep, setConfirmEndStep] = useState(false);
  const [reactionsEnabled, setReactionsEnabled] = useState(true);
  const [isRoomLocked, setIsRoomLocked] = useState(false);
  // Kahoot uslubi: o'yinchilar telefonida matnlar yashirilib, faqat shakllar ko'rinadi
  const [hideTextOnPlayers, setHideTextOnPlayers] = useState(false);
  const [avtoNextResponse, setAvtoNextResponse] = useState(false);
  const [countdown, setCountdown] = useState(AUTO_NEXT_COUNTDOWN_SEC);
  const [isFullscreen, setIsFullscreen] = useState(() =>
    typeof document !== "undefined"
      ? Boolean(document.fullscreenElement)
      : false,
  );
  const [selectedBgId, setSelectedBgId] = useState(() =>
    readSavedBackgroundId(QUIZ_BACKGROUNDS),
  );

  // Action locks (ikki marta bosilishining oldini olish)
  const [isStarting, setIsStarting] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);
  /** Muddatidan oldin yopilayotgan savol raqami (tugma ikki marta bosilmasin). */
  const [skippingIndex, setSkippingIndex] = useState(null);
  const [isEnding, setIsEnding] = useState(false);
  const [isServerAuthorizedHost, setIsServerAuthorizedHost] = useState(false);

  // Question State
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [answeredCount, setAnsweredCount] = useState(0);

  // Answer / Leaderboard State
  const [correctIndex, setCorrectIndex] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  // G'oliblarni bosqichma-bosqich e'lon qilish (sahifa qayta yuklansa — darhol hammasi)
  const [podiumStage, setPodiumStage] = useState(PODIUM_DONE_STAGE);
  const [podiumRun, setPodiumRun] = useState(0);
  const [winnerSuspense, setWinnerSuspense] = useState(false);
  const podiumStartedRef = useRef(false);
  const podiumTimersRef = useRef([]);
  const winnerCelebratedRef = useRef(false);
  // Javob ochilganda har bir variantni nechta o'yinchi tanlagani
  const [optionCounts, setOptionCounts] = useState([]);

  // Final Ended State
  const [finalLeaderboard, setFinalLeaderboard] = useState([]);

  const {
    timeLeft,
    serverOffsetMs,
    syncServerClock,
    clearQuestionTimer,
    startSyncedTimer,
  } = useServerSyncedTimer();

  // Hatify Live Countdown State
  const {
    isCountingDown,
    countdownStartsAt,
    isCountingDownRef,
    countdownFinishedRef,
    countdownFallbackTimerRef,
    pendingQuestionRef,
    clearCountdownFallback,
    resetCountdown,
    beginCountdown,
  } = useLiveCountdownState();

  const socketRef = useRef(null);
  const lastJoinSoundAtRef = useRef(0);
  const confettiRafRef = useRef(null);
  const isMountedRef = useRef(true);

  const audioRef = useRef(null); // lobby join musiqasi (liveResponseWait)
  const waitAudios = useRef([]); // question musiqalari (lobbyAudio 0,1,2)
  const audioStatsRef = useRef(null);
  /** E'lon musiqasi bilan ketyaptimi (aks holda sintez tovushlar ishlatilgan). */
  const podiumSongActiveRef = useRef(false);

  // Musiqa faqat o'yin ochilganda yangraydi: server boshlovchini tasdiqlaguncha
  // va "O'yin ochilmadi" ekranida jim turadi
  const isRoomOpen = isServerAuthorizedHost && !sessionError;

  const safePlay = useCallback(
    (audio) => {
      if (!audio || isMuted || !isRoomOpen) return;
      try {
        const playPromise = audio.play();
        if (playPromise !== undefined) {
          playPromise.catch((err) => {
            if (err.name !== "AbortError") {
              console.warn("Audio play notice:", err.message);
            }
          });
        }
      } catch (e) {
        console.warn("Audio error:", e);
      }
    },
    [isMuted, isRoomOpen],
  );

  useEffect(() => {
    if (typeof Audio === "undefined") return undefined;

    audioRef.current = new Audio(liveResponseWait);
    audioRef.current.loop = true;
    audioRef.current.preload = "auto";

    waitAudios.current = [
      new Audio(lobbyAudio),
      new Audio(lobbyAudio1),
      new Audio(lobbyAudio2),
    ];
    waitAudios.current.forEach((a) => {
      a.loop = true;
      a.preload = "auto";
    });

    audioStatsRef.current = new Audio(lobbyStatsAudio);
    audioStatsRef.current.preload = "auto";

    // E'lon musiqasi o'yin davomida oldindan dekodlanadi — e'lon kechikmasin
    endSong.preload().catch(() => {});

    return () => {
      audioRef.current?.pause();
      waitAudios.current.forEach((a) => a.pause());
      audioStatsRef.current?.pause();
      endSong.stop();
      audioRef.current = null;
      waitAudios.current = [];
      audioStatsRef.current = null;
    };
  }, []);

  // Ovoz o'chirilsa yoki o'yin yakunlanish ekranidan chiqilsa e'lon musiqasi to'xtaydi
  useEffect(() => {
    if (isMuted || gameState !== "ended") endSong.pause();
  }, [isMuted, gameState]);

  const toggleAudio = useCallback(() => {
    const muted = sfx.toggleMute();
    setIsMuted(muted);
    if (!muted) {
      if (gameState === "lobby" && !isCountingDown) {
        safePlay(audioRef.current);
      } else if (gameState === "question") {
        safePlay(waitAudios.current[waitAudioIndex]);
      } else if (gameState === "answer") {
        safePlay(audioStatsRef.current);
      } else if (gameState === "ended") {
        // E'lon musiqasi to'xtagan joyidan davom etadi
        if (podiumSongActiveRef.current) endSong.resume().catch(() => {});
      }
    }
  }, [gameState, isCountingDown, safePlay, waitAudioIndex]);

  useEffect(() => {
    const handleFirstUserInteraction = () => {
      if (
        !isMuted &&
        gameState === "lobby" &&
        !isCountingDown &&
        audioRef.current
      ) {
        safePlay(audioRef.current);
      }
      window.removeEventListener("click", handleFirstUserInteraction);
      window.removeEventListener("keydown", handleFirstUserInteraction);
    };

    window.addEventListener("click", handleFirstUserInteraction);
    window.addEventListener("keydown", handleFirstUserInteraction);

    return () => {
      window.removeEventListener("click", handleFirstUserInteraction);
      window.removeEventListener("keydown", handleFirstUserInteraction);
    };
  }, [isMuted, gameState, isCountingDown, safePlay]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.pause();
    waitAudios.current.forEach((a) => a.pause());
    if (audioStatsRef.current) audioStatsRef.current.pause();

    if (!isMuted) {
      if (gameState === "lobby" && !isCountingDown) {
        safePlay(audioRef.current);
      } else if (gameState === "question") {
        const activeWait = waitAudios.current[waitAudioIndex];
        if (activeWait) activeWait.currentTime = 0;
        safePlay(activeWait);
      }
    }

    return () => {
      if (audioRef.current) audioRef.current.pause();
      waitAudios.current.forEach((a) => a.pause());
      if (audioStatsRef.current) audioStatsRef.current.pause();
    };
  }, [gameState, isCountingDown, isMuted, safePlay, waitAudioIndex]);

  // Yakunlangan o'yin profilda "Davom etish" bo'lib ko'rinmasligi uchun keshdan olib tashlanadi
  useEffect(() => {
    if (gameState === "ended") {
      forgetActiveHostSession(queryClient, sessionId);
    }
  }, [gameState, queryClient, sessionId]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (confettiRafRef.current) {
        cancelAnimationFrame(confettiRafRef.current);
        confettiRafRef.current = null;
      }
    };
  }, []);

  /** O'yin jonli tugaganda e'lonni bir marta boshlaydi (game:ended ikki marta kelishi mumkin). */
  const startPodiumReveal = useCallback(() => {
    if (podiumStartedRef.current) return;
    podiumStartedRef.current = true;
    winnerCelebratedRef.current = false;
    setPodiumStage(0);
    setPodiumRun((n) => n + 1);
  }, []);

  const triggerConfetti = useCallback(() => {
    if (confettiRafRef.current) {
      cancelAnimationFrame(confettiRafRef.current);
      confettiRafRef.current = null;
    }
    const end = Date.now() + CONFETTI_DURATION_MS;
    const colors = CONFETTI_COLORS;

    (function frame() {
      if (!isMountedRef.current) return;
      confetti({
        particleCount: 4,
        angle: 60,
        spread: 55,
        origin: { x: 0 },
        colors,
      });
      confetti({
        particleCount: 4,
        angle: 120,
        spread: 55,
        origin: { x: 1 },
        colors,
      });

      if (Date.now() < end) {
        confettiRafRef.current = requestAnimationFrame(frame);
      } else {
        confettiRafRef.current = null;
      }
    })();
  }, []);

  /**
   * 1-o'rin ochilgan payt: konfetti (bir marta). E'lon musiqasi chalinayotgan bo'lsa
   * uning "drop"i o'zi bayram — sintez fanfara faqat musiqa yo'q bo'lganda chalinadi.
   */
  const celebrateWinner = useCallback(
    (withSong = false) => {
      if (winnerCelebratedRef.current) return;
      winnerCelebratedRef.current = true;
      if (!withSong) sfx.playFanfare();
      triggerConfetti();
    },
    [triggerConfetti],
  );

  const podiumCount = Math.min(3, finalLeaderboard.length);
  const hasPodium = podiumCount > 0;
  const podiumCountRef = useRef(podiumCount);
  podiumCountRef.current = podiumCount;
  /** E'lon qaysi podiumRun uchun boshlangan — bir o'yinda faqat bir marta ijro etiladi. */
  const podiumPlayedRunRef = useRef(0);

  // Sahifadan chiqilganda e'lon taymerlari to'xtatiladi
  useEffect(
    () => () => {
      podiumTimersRef.current.forEach(clearTimeout);
      podiumTimersRef.current = [];
    },
    [],
  );

  // G'oliblarni e'lon qilish "Game end song" zarblariga moslab: 3-o'rin → 2-o'rin → 1-o'rin.
  // Natijalar qayta kelsa (host:end javobi + game:ended, qayta ulanish) e'lon va musiqa
  // boshidan takrorlanmaydi: har bir o'yin uchun faqat bir marta ijro etiladi.
  useEffect(() => {
    if (podiumRun === 0 || podiumPlayedRunRef.current === podiumRun) return;
    if (!hasPodium) {
      setPodiumStage(PODIUM_DONE_STAGE);
      return;
    }
    podiumPlayedRunRef.current = podiumRun;
    const podiumCount = podiumCountRef.current;

    setPodiumStage(0);
    setWinnerSuspense(false);
    const timers = [];
    podiumTimersRef.current = timers;
    podiumSongActiveRef.current = false;
    const places = [3, 2, 1].filter((p) => p <= podiumCount);

    // Musiqa shunday joydan boshlanadi: birinchi ochiladigan o'rin zarbi ustunlar ko'tarilib
    // bo'lgan paytga (PODIUM_FIRST_REVEAL_MS) to'g'ri keladi. Faqat 1 o'yinchi bo'lsa —
    // birinchi voqea g'olib oldidan kutish.
    const firstEventSec =
      places[0] === 1
        ? PODIUM_SONG_CUES[1] - PODIUM_WINNER_SUSPENSE_MS / 1000
        : PODIUM_SONG_CUES[places[0]];
    const songOffsetSec = Math.max(0, firstEventSec - PODIUM_FIRST_REVEAL_MS / 1000);
    const cueMs = (place) => (PODIUM_SONG_CUES[place] - songOffsetSec) * 1000;

    const schedule = (withSong) => {
      // Sahifadan chiqilgan yoki host e'lonni o'tkazib yuborgan bo'lsa — hech narsa rejalashtirilmaydi
      if (!isMountedRef.current || podiumTimersRef.current !== timers) return;
      podiumSongActiveRef.current = withSong;
      const at = (ms, fn) => timers.push(setTimeout(fn, Math.max(0, ms)));
      for (const place of places) {
        if (place === 1) {
          at(cueMs(1) - PODIUM_WINNER_SUSPENSE_MS, () => {
            setWinnerSuspense(true);
            if (!withSong) sfx.playDrumroll(PODIUM_WINNER_SUSPENSE_MS / 1000);
          });
          at(cueMs(1), () => {
            setPodiumStage(3);
            celebrateWinner(withSong);
          });
        } else {
          at(cueMs(place), () => {
            setPodiumStage(4 - place);
            if (!withSong) sfx.playPodiumReveal(place);
          });
        }
      }
      at(cueMs(1) + PODIUM_AFTER_WINNER_MS, () => setPodiumStage(PODIUM_DONE_STAGE));
    };

    if (!sfx.isMuted) {
      // Taymerlar musiqa haqiqatan yangray boshlagan paytdan hisoblanadi — shunda zarblar
      // yuklanish kechikishidan qat'i nazar aniq tushadi. Musiqa bloklansa yoki 2 soniyada
      // boshlanmasa — sintez tovushlar ishlatiladi (kech boshlangan musiqa to'xtatiladi).
      let started = false;
      const startOnce = (withSong) => {
        if (started) return;
        started = true;
        schedule(withSong);
      };
      endSong
        .play(songOffsetSec)
        .then(() => {
          if (started) endSong.stop();
          else startOnce(true);
        })
        .catch(() => startOnce(false));
      timers.push(setTimeout(() => startOnce(false), 2000));
    } else {
      schedule(false);
    }
    // Tozalash yo'q ataylab: natijalar qayta kelib effekt qayta ishlaganda boshlangan e'lon
    // uzilmasin. Taymerlar sahifadan chiqilganda yoki "O'tkazib yuborish"da to'xtatiladi.
  }, [podiumRun, hasPodium, celebrateWinner]);

  /** Host kutishni xohlamasa — hammasini darhol ko'rsatadi (musiqa "drop"ga o'tadi). */
  const skipPodiumReveal = useCallback(() => {
    podiumTimersRef.current.forEach(clearTimeout);
    podiumTimersRef.current = [];
    setPodiumStage(PODIUM_DONE_STAGE);
    const withSong = podiumSongActiveRef.current && endSong.isPlaying;
    if (withSong && endSong.currentTime < PODIUM_SONG_CUES[1]) {
      endSong.seek(PODIUM_SONG_CUES[1]).catch(() => {});
    }
    celebrateWinner(withSong);
  }, [celebrateWinner]);

  /** Countdown tugagach yoki darhol savolni ekranga chiqaradi. */
  const showQuestion = useCallback(
    (qData) => {
      sfx.playStart();
      setWaitAudioIndex((prev) => (prev + 1) % WAIT_MUSIC_TRACKS);
      setGameState("question");
      setCurrentQuestion(qData);
      setAnsweredCount(0);
      setCorrectIndex(null);
      startSyncedTimer(qData.questionEndsAt, qData.timeLimit);
    },
    [startSyncedTimer],
  );

  // Connect socket
  useEffect(() => {
    const newSocket = createLiveSocket();

    socketRef.current = newSocket;
    setSocket(newSocket);

    const handleOnline = () => {
      toast.info("Internet aloqasi tiklandi. O'yin holati yangilanmoqda...", {
        autoClose: 2000,
      });
      if (!newSocket.connected) {
        reconnectNow(newSocket);
      } else {
        newSocket.emit("host:join", { sessionId, token: getAuthToken() });
      }
    };

    const handleOffline = () => {
      toast.warning("Internet uzildi! Ulanish kutilmoqda...", {
        autoClose: 3500,
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (!newSocket.connected) {
          reconnectNow(newSocket);
        } else {
          newSocket.emit("host:join", { sessionId, token: getAuthToken() });
        }
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    newSocket.on("connect", () => {
      newSocket.emit("host:join", { sessionId, token: getAuthToken() });
    });

    // Sahifa ochilgandan keyin kirish/akkaunt almashsa (masalan, Telegram Mini App),
    // server boshlovchini yangi token bilan qayta tekshiradi.
    const unsubscribeAuthToken = subscribeAuthToken((nextToken) => {
      if (nextToken && newSocket.connected) {
        newSocket.emit("host:join", { sessionId, token: nextToken });
      }
    });

    newSocket.on("host:error", (data) => {
      if (data?.fatal) {
        setSessionError(data.msg || "O'yin sessiyasi topilmadi");
      }
    });

    newSocket.on("error", (data) => {
      setIsStarting(false);
      setIsAdvancing(false);
      if (data?.msg) {
        toast.error(data.msg);
      }
    });

    newSocket.on("host:joined", (data) => {
      setSessionError("");
      setIsServerAuthorizedHost(Boolean(data?.isCreator ?? true));
      syncServerClock(data.serverTime);
      setPin(data.pin || "");
      setQuizTitle(data.quizTitle || "");
      if (data.quizId) setQuizId(String(data.quizId));
      // Chiqib ketilsa, profil va Ommaviy sahifa shu o'yinga darhol "Davom etish" taklif qiladi
      if (data.status !== "ended" && data.quizId) {
        rememberActiveHostSession(queryClient, {
          sessionId,
          quizId: data.quizId,
          quizTitle: data.quizTitle,
        });
      }
      if (data.creatorId || data.hostId) {
        setCreatorId(String(data.creatorId || data.hostId));
      }
      if (typeof data.reactionsEnabled === "boolean") {
        setReactionsEnabled(data.reactionsEnabled);
      }
      if (typeof data.isLocked === "boolean") {
        setIsRoomLocked(data.isLocked);
      }
      if (typeof data.hideTextOnPlayers === "boolean") {
        setHideTextOnPlayers(data.hideTextOnPlayers);
      }
      if (
        data.backgroundTheme &&
        data.backgroundTheme !== "default" &&
        QUIZ_BACKGROUNDS.some((bg) => bg.id === data.backgroundTheme)
      ) {
        setSelectedBgId(data.backgroundTheme);
      }

      if (data.players && Array.isArray(data.players)) {
        setPlayers(data.players);
      }

      if (data.pin) {
        // /oyin/PIN — serverdan o'tmasdan darhol ochiladi (/live/PIN chatda yuborish uchun)
        const joinUrl = `${window.location.origin}/oyin/${data.pin}`;
        QRCode.toDataURL(joinUrl, { width: 900, margin: 1 })
          .then((url) => setQrDataUrl(url))
          .catch(console.error);
      }

      setIsStarting(false);
      setIsAdvancing(false);

      if (data.status === "active") {
        clearQuestionTimer();
        clearCountdownFallback();
        countdownFinishedRef.current = false;
        beginCountdown(
          data.startsAt || Date.now() + RESUMED_COUNTDOWN_FALLBACK_MS,
        );
        setGameState("lobby");
      } else if (data.status === "question" && data.currentQuestion) {
        resetCountdown();
        setGameState("question");
        setCurrentQuestion(data.currentQuestion);
        setAnsweredCount(data.answeredCount || 0);
        setCorrectIndex(null);
        startSyncedTimer(
          data.questionEndsAt || data.currentQuestion.questionEndsAt,
          data.timeLeft ?? data.currentQuestion.timeLimit,
        );
      } else if (data.status === "answer" && data.currentQuestion) {
        resetCountdown();
        clearQuestionTimer();
        setGameState("answer");
        setCurrentQuestion(data.currentQuestion);
        setCorrectIndex(data.correctIndex);
        setLeaderboard(data.leaderboard || []);
        setOptionCounts(
          Array.isArray(data.optionCounts) ? data.optionCounts : [],
        );
      } else if (data.status === "ended") {
        resetCountdown();
        clearQuestionTimer();
        setGameState("ended");
        setFinalLeaderboard(data.leaderboard || []);
      } else {
        resetCountdown();
        clearQuestionTimer();
        setGameState("lobby");
      }
    });

    newSocket.on("player:new", (player) => {
      // Qayta ulangan (tabga qaytgan) o'yinchi uchun ovoz chalinmaydi; ko'p o'yinchi
      // bir vaqtda kirganda ovozlar ustma-ust tushib qolmasin
      const nowMs = Date.now();
      if (
        player?.isNew !== false &&
        nowMs - lastJoinSoundAtRef.current > JOIN_SOUND_MIN_GAP_MS
      ) {
        lastJoinSoundAtRef.current = nowMs;
        sfx.playJoin();
      }
      setPlayers((prev) => {
        const playerId = getPlayerKey(player);
        const exists = prev.some((p) => getPlayerKey(p) === playerId);
        if (exists) {
          return prev.map((p) =>
            getPlayerKey(p) === playerId ? { ...p, ...player } : p,
          );
        }
        return [...prev, player];
      });
    });

    newSocket.on("player:left", ({ playerId }) => {
      setPlayers((prev) => prev.filter((p) => getPlayerKey(p) !== playerId));
    });

    newSocket.on("player:connection", ({ playerId, connected }) => {
      setPlayers((prev) =>
        prev.map((p) =>
          getPlayerKey(p) === playerId
            ? { ...p, connected: Boolean(connected) }
            : p,
        ),
      );
    });

    newSocket.on("player:avatar:updated", ({ playerId, profilePic }) => {
      setPlayers((prev) =>
        prev.map((p) =>
          getPlayerKey(p) === playerId ? { ...p, profilePic } : p,
        ),
      );
    });

    newSocket.on("player:name:updated", ({ playerId, name }) => {
      setPlayers((prev) =>
        prev.map((p) => (getPlayerKey(p) === playerId ? { ...p, name } : p)),
      );
    });

    newSocket.on("session:reactions-toggled", (data) => {
      setReactionsEnabled(data?.reactionsEnabled !== false);
    });

    newSocket.on("session:hide-texts-toggled", (data) => {
      setHideTextOnPlayers(Boolean(data?.hideTextOnPlayers));
    });

    newSocket.on("session:lock-toggled", (data) => {
      setIsRoomLocked(Boolean(data?.isLocked));
    });

    newSocket.on("game:started", (data) => {
      syncServerClock(data?.serverTime);
      setIsStarting(false);
      clearCountdownFallback();
      countdownFinishedRef.current = false;
      pendingQuestionRef.current = null;
      beginCountdown(data?.startsAt || Date.now() + DEFAULT_COUNTDOWN_MS);
    });

    newSocket.on("question:start", (data) => {
      syncServerClock(data?.serverTime);
      setIsAdvancing(false);
      setIsStarting(false);

      if (isCountingDownRef.current && !countdownFinishedRef.current) {
        // Countdown animatsiyasi tugagach ko'rsatiladi
        pendingQuestionRef.current = data;
      } else {
        resetCountdown();
        showQuestion(data);
      }
    });

    newSocket.on("answer:progress", (data) => {
      setAnsweredCount(data.answered);
    });

    sfx.preloadGong();

    newSocket.on("question:ended", (data) => {
      syncServerClock(data?.serverTime);
      clearQuestionTimer();
      resetCountdown();
      setIsAdvancing(false);
      setGameState("answer");
      // Hamma javob berdi yoki vaqt tugadi — "dong"
      sfx.playGong();
      setCorrectIndex(data.correctIndex);
      // To'liq ro'yxat (allLeaderboard) — host ekranida hamma o'yinchi ko'rinadi
      setLeaderboard(data.allLeaderboard || data.leaderboard || []);
      setOptionCounts(
        Array.isArray(data.optionCounts) ? data.optionCounts : [],
      );
    });

    newSocket.on("game:ended", (data) => {
      syncServerClock(data?.serverTime);
      clearQuestionTimer();
      resetCountdown();
      setIsAdvancing(false);
      setIsStarting(false);
      setIsEnding(false);
      setConfirmEndStep(false);
      setIsMenuOpen(false);
      toast.dismiss("end-confirm");
      setGameState("ended");
      setFinalLeaderboard(data.leaderboard || []);
      startPodiumReveal();
    });

    return () => {
      toast.dismiss("end-confirm");
      unsubscribeAuthToken();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      clearQuestionTimer();
      clearCountdownFallback();
      newSocket.disconnect();
      socketRef.current = null;
    };
  }, [
    sessionId,
    queryClient,
    syncServerClock,
    clearQuestionTimer,
    startSyncedTimer,
    startPodiumReveal,
    showQuestion,
    resetCountdown,
    clearCountdownFallback,
    beginCountdown,
    isCountingDownRef,
    countdownFinishedRef,
    pendingQuestionRef,
  ]);

  const handleStartGame = useCallback(async () => {
    if (isStarting || isCountingDown) return;

    if (players.length === 0) {
      toast.warning(
        "O'yinni boshlash uchun kamida 1 ta o'yinchi qo'shilishi kerak!",
      );
      return;
    }

    if (!socket?.connected) {
      toast.warning("Server bilan aloqa tiklanmoqda, biroz kuting...");
      socket?.connect();
      return;
    }

    // To'liq ekran ixtiyoriy: iOS Safari kabi qo'llab-quvvatlamaydigan brauzerlarda jim o'tkazib yuboriladi
    try {
      await document.documentElement.requestFullscreen?.();
    } catch {
      // foydalanuvchi rad etgan yoki brauzer qo'llamaydi
    }

    setIsStarting(true);
    socket.emit("host:start", { sessionId }, (res) => {
      if (res?.ok) return;
      // Server rad etsa tugma "Boshlanmoqda..." holatida qotib qolmaydi
      setIsStarting(false);
      if (res?.msg) toast.error(res.msg);
      if (res?.resync)
        socket.emit("host:join", { sessionId, token: getAuthToken() });
    });
  }, [isStarting, isCountingDown, players.length, socket, sessionId]);

  const handleCountdownComplete = useCallback(() => {
    if (pendingQuestionRef.current) {
      const qData = pendingQuestionRef.current;
      resetCountdown();
      showQuestion(qData);
    } else {
      // Savol hali serverdan yetib kelmagan bo'lsa, lobby'ga qaytmasdan kutamiz
      countdownFinishedRef.current = true;
      if (countdownFallbackTimerRef.current) {
        clearTimeout(countdownFallbackTimerRef.current);
      }
      countdownFallbackTimerRef.current = setTimeout(() => {
        if (countdownFinishedRef.current) {
          socketRef.current?.emit("host:join", {
            sessionId,
            token: getAuthToken(),
          });
        }
      }, COUNTDOWN_RESYNC_DELAY_MS);
    }
  }, [
    sessionId,
    showQuestion,
    resetCountdown,
    pendingQuestionRef,
    countdownFinishedRef,
    countdownFallbackTimerRef,
  ]);

  const handleNextQuestion = useCallback(() => {
    if (isAdvancing) return;
    if (!socket?.connected) {
      toast.warning("Server bilan aloqa tiklanmoqda...");
      socket?.connect();
      return;
    }
    setIsAdvancing(true);
    audioStatsRef.current?.pause();
    socket.emit("host:next", { sessionId }, (res) => {
      if (res?.ok) return;
      setIsAdvancing(false);
      if (res?.msg) toast.error(res.msg);
      if (res?.resync)
        socket.emit("host:join", { sessionId, token: getAuthToken() });
    });
  }, [isAdvancing, socket, sessionId]);

  /** Vaqt tugashini kutmasdan savolni yopib, to'g'ri javobni ko'rsatadi (o'yin davom etadi). */
  const handleSkipQuestion = (questionIndex) => {
    if (skippingIndex !== null) return;
    if (!socket?.connected) {
      toast.warning("Server bilan aloqa tiklanmoqda...");
      socket?.connect();
      return;
    }
    setSkippingIndex(questionIndex);
    socket.timeout(5000).emit("host:skip-question", { sessionId, questionIndex }, (err, res) => {
      setSkippingIndex(null);
      if (res?.ok) return;
      if (res?.msg) toast.error(res.msg);
      if (err || res?.resync) socket.emit("host:join", { sessionId, token: getAuthToken() });
    });
  };

  const applyEndedState = useCallback(
    (data) => {
      clearQuestionTimer();
      resetCountdown();
      setIsAdvancing(false);
      setIsStarting(false);
      setIsEnding(false);
      setConfirmEndStep(false);
      setIsMenuOpen(false);
      setGameState("ended");
      if (Array.isArray(data?.leaderboard)) {
        setFinalLeaderboard(data.leaderboard);
      }
      startPodiumReveal();
    },
    [clearQuestionTimer, startPodiumReveal, resetCountdown],
  );

  // Telegram'da o'yin tugamaguncha orqaga bosilsa — avval tasdiqlash so'raladi.
  // O'yin to'xtamaydi: keyin "Davom etish" orqali qaytish mumkin.
  useTelegramBackGuard(gameState !== "ended", {
    message:
      "O'yin sahifasidan chiqmoqchimisiz? O'yin davom etadi, keyinroq \"Davom etish\" orqali qaytishingiz mumkin.",
  });

  const handleConfirmEndGame = useCallback(async () => {
    if (isEnding || gameState === "ended") return;

    const activeSocket = socketRef.current || socket;
    setIsEnding(true);

    const finishViaRest = async () => {
      try {
        const res = await endGameSession(sessionId);
        applyEndedState(res);
      } catch (err) {
        setIsEnding(false);
        toast.error(err?.message || "O'yinni yakunlashda xatolik yuz berdi.");
      }
    };

    if (activeSocket?.connected) {
      let settled = false;
      const fallbackTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        finishViaRest();
      }, END_GAME_SOCKET_TIMEOUT_MS);

      activeSocket.emit("host:end", { sessionId }, (ack) => {
        if (settled) return;
        settled = true;
        clearTimeout(fallbackTimer);
        if (ack?.ok) {
          applyEndedState(ack);
        } else {
          finishViaRest();
        }
      });
      return;
    }

    await finishViaRest();
  }, [isEnding, gameState, sessionId, socket, applyEndedState]);

  const handleToggleReactions = useCallback(() => {
    const activeSocket = socketRef.current || socket;
    if (!sessionId) return;
    if (!activeSocket?.connected) {
      toast.warning("Server bilan aloqa tiklanmoqda, biroz kuting...");
      activeSocket?.connect();
      return;
    }

    const prevVal = reactionsEnabled;
    const nextVal = !prevVal;
    setReactionsEnabled(nextVal);

    activeSocket.emit(
      "host:toggle-reactions",
      { sessionId, enabled: nextVal },
      (ack) => {
        if (ack && ack.ok === false) {
          setReactionsEnabled(prevVal);
          toast.error(ack.msg || "Reaksiyalar holatini o'zgartirib bo'lmadi.");
          return;
        }
        const confirmed =
          typeof ack?.reactionsEnabled === "boolean"
            ? ack.reactionsEnabled
            : nextVal;
        setReactionsEnabled(confirmed);
        toast.info(
          confirmed ? "Reaksiyalar yoqildi" : "Reaksiyalar o'chirildi",
          { autoClose: 1800 },
        );
      },
    );
  }, [reactionsEnabled, socket, sessionId]);

  const handleToggleHideTexts = useCallback(() => {
    const activeSocket = socketRef.current || socket;
    if (!sessionId || gameState === "ended") return;
    if (!activeSocket?.connected) {
      toast.warning("Server bilan aloqa tiklanmoqda, biroz kuting...");
      activeSocket?.connect();
      return;
    }

    const prevVal = hideTextOnPlayers;
    const nextVal = !prevVal;
    setHideTextOnPlayers(nextVal);

    activeSocket.emit(
      "host:toggle-hide-texts",
      { sessionId, hidden: nextVal },
      (ack) => {
        if (ack && ack.ok === false) {
          setHideTextOnPlayers(prevVal);
          toast.error(ack.msg || "Sozlamani o'zgartirib bo'lmadi.");
          return;
        }
        const confirmed =
          typeof ack?.hideTextOnPlayers === "boolean"
            ? ack.hideTextOnPlayers
            : nextVal;
        setHideTextOnPlayers(confirmed);
        toast.info(
          confirmed
            ? "O'yinchilarda faqat ikonlar ko'rinadi"
            : "O'yinchilarda matnlar ko'rinadi",
          { autoClose: 1800 },
        );
      },
    );
  }, [hideTextOnPlayers, socket, sessionId, gameState]);

  // Boshqa sozlamalar kabi: UI darhol o'zgaradi, server rad etsa yoki javob bermasa qaytariladi
  const handleToggleRoomLock = useCallback(() => {
    const activeSocket = socketRef.current || socket;
    if (!sessionId || gameState === "ended") return;
    if (!activeSocket?.connected) {
      toast.warning("Server bilan aloqa tiklanmoqda, biroz kuting...");
      activeSocket?.connect();
      return;
    }

    const prevLocked = isRoomLocked;
    const nextLocked = !prevLocked;
    setIsRoomLocked(nextLocked);

    activeSocket
      .timeout(LOCK_ACK_TIMEOUT_MS)
      .emit(
        "host:toggle-lock",
        { sessionId, locked: nextLocked },
        (err, ack) => {
          if (err || !ack?.ok) {
            setIsRoomLocked(prevLocked);
            toast.error(ack?.msg || "Xona holatini o'zgartirib bo'lmadi.");
            return;
          }
          const confirmed =
            typeof ack.isLocked === "boolean" ? ack.isLocked : nextLocked;
          setIsRoomLocked(confirmed);
          toast.info(
            confirmed
              ? "Xona qulflandi — yangi o'yinchilar kira olmaydi"
              : "Xona ochildi — yangi o'yinchilar qo'shila oladi",
            { autoClose: 2200 },
          );
        },
      );
  }, [gameState, isRoomLocked, socket, sessionId]);

  /** O'yinchini lobbidan chiqaradi. true — server bajardi (kartochkani "player:left" oladi). */
  const handleRemovePlayer = useCallback(
    (playerId) =>
      new Promise((resolve) => {
        const activeSocket = socketRef.current;
        if (!activeSocket?.connected) {
          toast.warning("Server bilan aloqa tiklanmoqda, biroz kuting...");
          activeSocket?.connect();
          resolve(false);
          return;
        }
        activeSocket
          .timeout(REMOVE_ACK_TIMEOUT_MS)
          .emit("host:remove-player", { sessionId, playerId }, (err, ack) => {
            const removed = !err && Boolean(ack?.ok);
            if (!removed) {
              toast.error(ack?.msg || "O'yinchini chiqarib bo'lmadi. Qayta urinib ko'ring.");
            }
            resolve(removed);
          });
      }),
    [sessionId],
  );

  const handleSelectBackground = useCallback(
    (bgId) => {
      setSelectedBgId(bgId);
      try {
        localStorage.setItem(HOST_BG_STORAGE_KEY, bgId);
      } catch {
        // Saqlanmasa ham tanlov shu sessiyada ishlaydi
      }
      if (socket?.connected && sessionId) {
        socket.emit("host:set-background", {
          sessionId,
          backgroundTheme: bgId,
        });
      }
    },
    [socket, sessionId],
  );

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      toast.warning("To'liq ekran rejimini brauzer qo'llab-quvvatlamadi");
    }
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setIsQrZoomed(false);
      if (e.key === "Escape" && isMenuOpen) {
        setIsMenuOpen(false);
        setConfirmEndStep(false);
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isMenuOpen]);

  const handleToggleAutoNextResponse = () => {
    setAvtoNextResponse((prev) => !prev);
  };

  useEffect(() => {
    if (!avtoNextResponse) return;
    if (gameState !== "answer") return;
    if (isAdvancing) return;

    const timer = setTimeout(() => {
      handleNextQuestion();
    }, AUTO_NEXT_DELAY_MS);

    return () => clearTimeout(timer);
  }, [
    avtoNextResponse,
    gameState,
    currentQuestion?.questionIndex,
    isAdvancing,
    handleNextQuestion,
  ]);

  useEffect(() => {
    if (!avtoNextResponse || gameState !== "answer") {
      setCountdown(AUTO_NEXT_COUNTDOWN_SEC);
      return;
    }

    setCountdown(AUTO_NEXT_COUNTDOWN_SEC);

    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }

        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [avtoNextResponse, gameState, currentQuestion?.questionIndex]);

  const activeBackground = useMemo(
    () =>
      QUIZ_BACKGROUNDS.find((bg) => bg.id === selectedBgId) ||
      QUIZ_BACKGROUNDS[0],
    [selectedBgId],
  );

  const screenBgStyle = useMemo(() => {
    // Fon .live-host-screen::before qatlamida chiziladi (ekranga mahkamlangan, scroll bo'lmaydi)
    return {
      "--host-bg": `linear-gradient(rgba(12, 13, 28, 0.56), rgba(12, 13, 28, 0.72)), url(${activeBackground.src})`,
    };
  }, [activeBackground]);

  const currentUserId = useMemo(() => getCurrentUserId(), []);
  // Javoblar hisoblagichi uzilgan o'yinchilarni kutmaydi
  const connectedPlayersCount = players.filter(
    (p) => p.connected !== false,
  ).length;
  const isCreator =
    isServerAuthorizedHost ||
    !creatorId ||
    !currentUserId ||
    String(creatorId) === String(currentUserId);

  const closeMenu = () => {
    setIsMenuOpen(false);
    setConfirmEndStep(false);
  };

  if (sessionError) {
    return (
      <div
        className="live-host-screen theme-light host-error-screen"
        style={screenBgStyle}
      >
        <div className="host-error-card" role="alert">
          <span
            className="host-section-tile tone-red host-error-tile"
            aria-hidden="true"
          >
            <TriangleAlert size={22} strokeWidth={2.2} />
          </span>
          <h2>O'yin ochilmadi</h2>
          <p>{sessionError}</p>
          <button
            type="button"
            className="finish-btn"
            onClick={() => navigate("/oyinlar")}
          >
            <ArrowLeft size={17} strokeWidth={2.2} /> O'yinlarga qaytish
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="live-host-screen theme-light" style={screenBgStyle}>
      <header className="live-host-nav">
        <div className="host-nav-brand">
          <span className="host-brand-tile" aria-hidden="true">
            <Radio size={18} strokeWidth={2.2} />
          </span>
          <span className="live-quiz-title">{quizTitle}</span>
          {isRoomLocked && gameState === "lobby" && (
            <span className="host-locked-badge" title="Xona qulflangan">
              <Lock size={13} strokeWidth={2.4} /> Qulflangan
            </span>
          )}
        </div>
        <div className="host-nav-logo">
          <img src={hostnavlogo} alt="" />
        </div>
        <div className="host-nav-meta">
          <div
            className="host-players-badge"
            title={`${players.length} ta ishtirokchi`}
          >
            <Users size={16} strokeWidth={2.2} aria-hidden="true" />
            {players.length}
          </div>

          <button
            type="button"
            className="host-sound-btn"
            onClick={toggleAudio}
            title={isMuted ? "Ovozni yoqish" : "Ovozni o'chirish"}
            aria-label={isMuted ? "Ovozni yoqish" : "Ovozni o'chirish"}
          >
            {isMuted ? (
              <VolumeX size={18} strokeWidth={2.2} />
            ) : (
              <Volume2 size={18} strokeWidth={2.2} />
            )}
          </button>

          <button
            type="button"
            className="host-sound-btn"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? "Oddiy oyna" : "To'liq ekran"}
            aria-label={isFullscreen ? "Oddiy oyna" : "To'liq ekran"}
          >
            {isFullscreen ? (
              <Minimize size={18} strokeWidth={2.2} />
            ) : (
              <Maximize size={18} strokeWidth={2.2} />
            )}
          </button>

          {gameState === "lobby" && !isCountingDown && (
            <button
              type="button"
              className="lobby-start-btn"
              onClick={handleStartGame}
              disabled={players.length === 0 || isStarting}
            >
              <Play size={16} strokeWidth={2.4} fill="currentColor" />
              {isStarting ? "Boshlanmoqda..." : "O'yinni boshlash"}
            </button>
          )}

          <button
            type="button"
            className={`host-hamburger-btn ${isMenuOpen ? "active" : ""}`}
            onClick={() => {
              setConfirmEndStep(false);
              setIsMenuOpen((prev) => !prev);
            }}
            aria-label="O'yin sozlamalari menyusi"
            aria-expanded={isMenuOpen}
            title="Sozlamalar va menyu"
          >
            <Menu size={19} strokeWidth={2.2} />
          </button>
        </div>
      </header>

      {isCountingDown && (
        <LiveCountdown
          quizTitle={quizTitle}
          startsAt={countdownStartsAt}
          serverOffsetMs={serverOffsetMs}
          onComplete={handleCountdownComplete}
        />
      )}

      {gameState === "lobby" && (
        <div className="host-lobby-view">
          <div className="lobby-hero-card">
            <LobbyCell
              label="Saytga kiring"
              copyTitle="O'yin havolasini nusxalash"
              onCopy={() =>
                copyToClipboard(
                  `${window.location.host}/live/${pin}`,
                  "O'yin havolasi nusxalandi!",
                  "Havolani nusxalab bo'lmadi",
                )
              }
            >
              <span className="lobby-url">
                {window.location.host}
                <wbr />
                /live
              </span>
            </LobbyCell>

            <LobbyCell
              label="O'yin kodi"
              copyTitle="Kodni nusxalash"
              onCopy={() =>
                copyToClipboard(pin, `Kod nusxalandi: ${pin}`, "Kodni nusxalab bo'lmadi")
              }
              disabled={!pin}
            >
              <span className="lobby-pin">
                {pin ? <PinDigits pin={pin} /> : <PinLoadingDots />}
              </span>
            </LobbyCell>

            <button
              type="button"
              className="lobby-qr"
              onClick={() => setIsQrZoomed(true)}
              disabled={!qrDataUrl}
              title="Kattalashtirish"
              aria-label="QR kodni kattalashtirish"
            >
              {qrDataUrl && <img src={qrDataUrl} alt="" />}
            </button>
          </div>

          <AnimatePresence>
            {isQrZoomed && qrDataUrl && (
              <motion.div
                className="qr-zoom-overlay"
                role="dialog"
                aria-modal="true"
                aria-label="QR kod"
                onClick={() => setIsQrZoomed(false)}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <motion.div
                  className="qr-zoom-card"
                  onClick={(e) => e.stopPropagation()}
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.9, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 320, damping: 26 }}
                >
                  <button
                    type="button"
                    className="qr-zoom-close"
                    onClick={() => setIsQrZoomed(false)}
                    aria-label="Yopish"
                  >
                    <X size={20} strokeWidth={2.2} />
                  </button>
                  <img src={qrDataUrl} alt="QR kod" className="qr-zoom-img" />
                  <span className="qr-zoom-caption">
                    Kamera orqali skanerlang
                  </span>
                  {pin && <span className="qr-zoom-pin">PIN: {pin}</span>}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          <section
            className="lobby-players-section"
            aria-label="Ishtirokchilar"
          >
            <div className="lobby-players-header">
              <span className="host-section-tile tone-green" aria-hidden="true">
                <Users size={18} strokeWidth={2.2} />
              </span>
              <h3>Ishtirokchilar</h3>
              <span className="lobby-players-count">{players.length}</span>
            </div>

            <div className="lobby-players-grid">
              <AnimatePresence>
                {players.map((p, idx) => (
                  <LobbyPlayerChip
                    key={p.id || p._id || idx}
                    player={p}
                    onRemove={handleRemovePlayer}
                  />
                ))}
              </AnimatePresence>

              {players.length === 0 && (
                <div className="lobby-no-players">
                  {/* Bo'sh "sahna": yarim shaffof qahramonlar o'yinchilarni kutib turadi */}
                  <div className="lobby-waiting-heroes" aria-hidden="true">
                    {WAITING_HEROES.map((hero) => (
                      <img
                        key={hero}
                        src={avatarImageSrc(buildAvatarId({ hero }))}
                        alt=""
                      />
                    ))}
                  </div>
                  <strong>
                    <span className="lobby-waiting-dot" aria-hidden="true" />
                    Ishtirokchilar ulanishi kutilmoqda...
                  </strong>
                  <span>
                    PIN kod{" "}
                    <b className="lobby-waiting-pin">
                      {pin || <PinLoadingDots />}
                    </b>{" "}
                    yoki QR orqali kiring!
                  </span>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {gameState === "question" &&
        currentQuestion &&
        (() => {
          const isTrueFalseQ = isTrueFalseQuestion(currentQuestion);
          const palette = getOptionPalette(isTrueFalseQ);
          return (
            <div className="host-question-view">
              <div className="question-top-bar">
                <span className="question-counter">
                  Savol {currentQuestion.questionIndex + 1} /{" "}
                  {currentQuestion.totalQuestions}
                </span>

                <QuestionTimer
                  timeLeft={timeLeft}
                  timeLimit={currentQuestion.timeLimit}
                />

                <div className="question-top-actions">
                  <span className="answers-counter">
                    <Users size={15} strokeWidth={2.2} aria-hidden="true" />
                    {answeredCount} / {connectedPlayersCount} javob
                  </span>
                  <button
                    type="button"
                    className="host-skip-btn"
                    onClick={() => handleSkipQuestion(currentQuestion.questionIndex)}
                    disabled={skippingIndex !== null}
                    title="Vaqt tugashini kutmasdan javobni ko'rsatish"
                  >
                    Javobni ochish
                    <SkipForward size={15} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div
                key={currentQuestion.questionIndex}
                className="host-question-banner"
              >
                {isTrueFalseQ && (
                  <span className="host-tf-type-tag">To'g'ri / Noto'g'ri</span>
                )}
                {currentQuestion.image && (
                  <img className="host-question-image" src={currentQuestion.image} alt="Savol rasmi" draggable={false} />
                )}
                <h1>{currentQuestion.text}</h1>
              </div>

              <div
                className={`host-options-grid ${isTrueFalseQ ? "true-false-grid" : ""}`}
              >
                {currentQuestion.options.map((opt, idx) => {
                  const optColor = palette[idx % palette.length];
                  return (
                    <div
                      key={idx}
                      className={`host-option-card ${isTrueFalseQ ? "true-false-card" : ""}`}
                      style={{ backgroundColor: optColor.bg }}
                    >
                      <span className="option-shape-icon">
                        {optColor.shape}
                      </span>
                      <span className="option-text-label">{opt}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      {gameState === "answer" &&
        currentQuestion &&
        (() => {
          const isTrueFalseQ = isTrueFalseQuestion(currentQuestion);
          const palette = getOptionPalette(isTrueFalseQ);
          return (
            <div className="host-answer-view">
              <div className="answer-header-box">
                <span className="question-counter">
                  Savol {currentQuestion.questionIndex + 1} /{" "}
                  {currentQuestion.totalQuestions}
                </span>
                <h2>Natijalar & To'g'ri javob</h2>
                <button
                  type="button"
                  className="host-next-btn"
                  onClick={handleNextQuestion}
                  disabled={isAdvancing}
                >
                  {isAdvancing ? "Yuklanmoqda..." : "Keyingi"}
                  {/* Avtomatik o'tish yoqilganda qolgan soniyalar tugma ichida ko'rinadi */}
                  {avtoNextResponse && !isAdvancing && (
                    <span
                      className="next-auto-count"
                      aria-label={`${countdown} soniyadan so'ng`}
                    >
                      {countdown}
                    </span>
                  )}
                  <ArrowRight size={18} strokeWidth={2.4} aria-hidden="true" />
                </button>
              </div>

              <div className="host-options-grid small">
                {currentQuestion.options.map((opt, idx) => {
                  const optColor = palette[idx % palette.length];
                  const isCorrect = idx === correctIndex;
                  return (
                    <div
                      key={idx}
                      className={`host-option-card ${isCorrect ? "correct-highlight" : "dimmed"}`}
                      style={{ backgroundColor: optColor.bg }}
                    >
                      <span className="option-shape-icon">
                        {optColor.shape}
                      </span>
                      <span className="option-text-label">{opt}</span>
                      <span
                        className="option-answer-count"
                        aria-label={`${optionCounts[idx] || 0} ta o'yinchi tanladi`}
                      >
                        <Users size={14} strokeWidth={2.4} aria-hidden="true" />
                        {optionCounts[idx] || 0}
                      </span>
                      {isCorrect ? (
                        <span
                          className="correct-badge"
                          aria-label="To'g'ri javob"
                        >
                          <Check size={18} strokeWidth={3} />
                        </span>
                      ) : (
                        <span
                          className="wrong-badge"
                          aria-label="Noto'g'ri javob"
                        >
                          <X size={16} strokeWidth={3} />
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="host-leaderboard-card">
                <HostCardHeader
                  icon={Trophy}
                  tone="orange"
                  title="Yetakchilar jadvali"
                />
                <div className="host-leaderboard-list">
                  {leaderboard.map((item, idx) => (
                    <motion.div
                      key={item.id || item._id || item.name || idx}
                      initial={{ x: -20, opacity: 0 }}
                      animate={{ x: 0, opacity: 1 }}
                      transition={{ delay: rowDelay(idx) }}
                      className={`leaderboard-row ${idx === 0 ? "top-1" : ""}`}
                    >
                      <span
                        className={`lb-rank ${RANK_MEDALS[(item.rank || idx + 1) - 1] ? "is-medal" : ""}`}
                      >
                        {RANK_MEDALS[(item.rank || idx + 1) - 1] ||
                          item.rank ||
                          idx + 1}
                      </span>
                      <div className="lb-player-cell">
                        {item.profilePic ? (
                          <img
                            src={avatarImageSrc(item.profilePic, { portrait: true })}
                            alt={item.name}
                            className={`lb-avatar ${heroClass(item.profilePic)}`}
                          />
                        ) : (
                          <span className="lb-avatar-fallback">
                            {item.name?.charAt(0).toUpperCase()}
                          </span>
                        )}
                        <span className="lb-name">{item.name}</span>
                        <StreakBadge streak={item.streak} />
                      </div>
                      <RankChangeBadge
                        change={item.rankChange}
                        delay={rowDelay(idx) + 0.35}
                      />
                      <span className="lb-score">
                        {item.score.toLocaleString()} <small>ball</small>
                      </span>
                    </motion.div>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}

      {gameState === "ended" && (
        <div className="host-podium-view">
          {podiumStage < PODIUM_DONE_STAGE && (
            <button
              type="button"
              className="podium-skip-btn"
              onClick={skipPodiumReveal}
            >
              O'tkazib yuborish
              <SkipForward size={15} strokeWidth={2.4} aria-hidden="true" />
            </button>
          )}

          <div className="podium-title-box">
            <AnimatePresence mode="wait">
              <motion.h1
                key={podiumStage >= 3 ? "winner" : "pending"}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.3 }}
              >
                {podiumStage >= 3 ? (
                  "G'oliblarni tabriklaymiz! 🎉"
                ) : (
                  <>
                    Natijalar e'lon qilinmoqda
                    <span className="podium-dots" aria-hidden="true">
                      <span>.</span>
                      <span>.</span>
                      <span>.</span>
                    </span>
                  </>
                )}
              </motion.h1>
            </AnimatePresence>
          </div>

          <div className="podium-container" aria-live="polite">
            {PODIUM_PILLARS.map((pillar) => {
              const player = finalLeaderboard[pillar.place - 1];
              return player ? (
                <PodiumPillar
                  key={pillar.place}
                  player={player}
                  pillar={pillar}
                  revealed={isPlaceRevealed(pillar.place, podiumStage)}
                  suspense={winnerSuspense}
                />
              ) : null;
            })}
          </div>

          {podiumStage >= PODIUM_DONE_STAGE && finalLeaderboard.length > 3 && (
            <motion.div
              className="podium-full-rankings"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
            >
              <HostCardHeader
                icon={ListOrdered}
                tone="violet"
                title="Ishtirokchilar natijalari"
              />
              <div className="full-rankings-table">
                {finalLeaderboard.slice(3).map((player, idx) => (
                  <div
                    key={player.id || player._id || player.name || idx}
                    className="ranking-table-row"
                  >
                    <span className="rank-col">#{idx + 4}</span>
                    <div className="ranking-player-cell">
                      {player.profilePic ? (
                        <img
                          src={avatarImageSrc(player.profilePic, { portrait: true })}
                          alt={player.name}
                          className={`ranking-table-avatar ${heroClass(player.profilePic)}`}
                        />
                      ) : (
                        <span className="ranking-table-avatar-fallback">
                          {player.name?.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <span className="name-col">{player.name}</span>
                      <StreakBadge streak={player.streak} />
                    </div>
                    <span className="score-col">
                      {player.score} <small>ball</small>
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          <div
            className={`podium-actions ${podiumStage >= PODIUM_DONE_STAGE ? "" : "is-hidden"}`}
          >
            <button
              type="button"
              className="finish-btn"
              onClick={() => setIsNextGameOpen(true)}
            >
              <Play size={17} strokeWidth={2.4} /> Yangi o'yin boshlash
            </button>
            {isCreator && (
              <button
                type="button"
                className="finish-btn is-secondary"
                onClick={() => navigate(`/natijalar/${sessionId}`)}
              >
                <ChartColumn size={17} strokeWidth={2.2} /> Hisobot
              </button>
            )}
            <button
              type="button"
              className="finish-btn is-secondary"
              onClick={() => navigate("/profil")}
            >
              <ArrowLeft size={17} strokeWidth={2.2} /> Profilga qaytish
            </button>
          </div>

          <NextGamePicker
            open={isNextGameOpen}
            onClose={() => setIsNextGameOpen(false)}
            previousSessionId={sessionId}
            currentQuizId={quizId}
            currentQuizTitle={quizTitle}
            playersCount={players.filter((p) => p.connected !== false).length}
          />
        </div>
      )}

      <AnimatePresence>
        {isMenuOpen && (
          <div className="host-drawer-portal">
            <motion.div
              className="host-drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={closeMenu}
            />

            <motion.aside
              className="host-drawer"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              aria-label="Boshlovchi menyusi"
            >
              <div className="host-drawer-header">
                <div className="host-drawer-title-group">
                  <h3>O'yin boshqaruvi</h3>
                  {pin && <span className="host-drawer-pin">PIN: {pin}</span>}
                </div>
                <button
                  type="button"
                  className="host-drawer-close"
                  onClick={closeMenu}
                  aria-label="Menyuni yopish"
                >
                  <X size={18} strokeWidth={2.2} />
                </button>
              </div>

              <div className="host-drawer-body">
                {/* 1. Background Picker */}
                <section className="drawer-section">
                  <div className="drawer-section-header">
                    <ImageIcon size={14} strokeWidth={2.2} />
                    <span>Orqa fon rasmi</span>
                  </div>
                  <div className="drawer-bg-grid">
                    {QUIZ_BACKGROUNDS.map((bg) => {
                      const isActive = selectedBgId === bg.id;
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          className={`drawer-bg-card ${isActive ? "active" : ""}`}
                          onClick={() => handleSelectBackground(bg.id)}
                        >
                          <img
                            src={bg.src}
                            alt={bg.label}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                          />
                          <div className="drawer-bg-overlay">
                            <span className="drawer-bg-label">{bg.label}</span>
                            {isActive && (
                              <span className="drawer-bg-check">
                                <Check size={12} strokeWidth={3} />
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* 2. Game Settings */}
                <section className="drawer-section">
                  <div className="drawer-section-header">
                    <span>O'yin sozlamalari</span>
                  </div>

                  <div className="drawer-toggle-list">
                    <button
                      type="button"
                      className="drawer-toggle-row"
                      onClick={handleToggleReactions}
                    >
                      <div className="drawer-toggle-info">
                        <span className="drawer-toggle-icon tone-orange">
                          <Smile size={17} strokeWidth={2.2} />
                        </span>
                        <div className="drawer-toggle-text">
                          <strong>Reaksiyalar</strong>
                          <span>
                            {reactionsEnabled
                              ? "Ishtirokchilar emoji yuborishi yoqilgan"
                              : "Emoji reaksiyalar o'chirilgan"}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`drawer-switch ${reactionsEnabled ? "on" : ""}`}
                      >
                        <span className="drawer-switch-knob" />
                      </span>
                    </button>

                    {gameState !== "ended" && (
                      <button
                        type="button"
                        className="drawer-toggle-row"
                        onClick={handleToggleHideTexts}
                      >
                        <div className="drawer-toggle-info">
                          <span className="drawer-toggle-icon tone-blue">
                            {hideTextOnPlayers ? (
                              <EyeOff size={17} strokeWidth={2.2} />
                            ) : (
                              <Eye size={17} strokeWidth={2.2} />
                            )}
                          </span>
                          <div className="drawer-toggle-text">
                            <strong>Matnni yashirish</strong>
                            <span>
                              {hideTextOnPlayers
                                ? "O'yinchilarda faqat ikonlar — savol ekranda o'qiladi"
                                : "O'yinchilar savol va variantlarni ko'radi"}
                            </span>
                          </div>
                        </div>
                        <span
                          className={`drawer-switch ${hideTextOnPlayers ? "on" : ""}`}
                        >
                          <span className="drawer-switch-knob" />
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="drawer-toggle-row"
                      onClick={toggleAudio}
                    >
                      <div className="drawer-toggle-info">
                        <span className="drawer-toggle-icon tone-violet">
                          {isMuted ? (
                            <VolumeX size={17} strokeWidth={2.2} />
                          ) : (
                            <Volume2 size={17} strokeWidth={2.2} />
                          )}
                        </span>
                        <div className="drawer-toggle-text">
                          <strong>Musiqa va ovoz</strong>
                          <span>
                            {isMuted
                              ? "Ovoz va effektlar o'chirilgan"
                              : "Musiqa va effektlar yoqilgan"}
                          </span>
                        </div>
                      </div>
                      <span className={`drawer-switch ${!isMuted ? "on" : ""}`}>
                        <span className="drawer-switch-knob" />
                      </span>
                    </button>

                    {gameState !== "ended" && (
                      <button
                        type="button"
                        className="drawer-toggle-row"
                        onClick={handleToggleRoomLock}
                      >
                        <div className="drawer-toggle-info">
                          <span className="drawer-toggle-icon tone-red">
                            {isRoomLocked ? (
                              <Lock size={17} strokeWidth={2.2} />
                            ) : (
                              <LockOpen size={17} strokeWidth={2.2} />
                            )}
                          </span>
                          <div className="drawer-toggle-text">
                            <strong>Xonani qulflash</strong>
                            <span>
                              {isRoomLocked
                                ? "Yangi ishtirokchilar kirishi yopiq"
                                : "Yangi ishtirokchilar qo'shila oladi"}
                            </span>
                          </div>
                        </div>
                        <span
                          className={`drawer-switch ${isRoomLocked ? "on warn" : ""}`}
                        >
                          <span className="drawer-switch-knob" />
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="drawer-toggle-row"
                      onClick={handleToggleFullscreen}
                    >
                      <div className="drawer-toggle-info">
                        <span className="drawer-toggle-icon tone-gray">
                          {isFullscreen ? (
                            <Minimize size={17} strokeWidth={2.2} />
                          ) : (
                            <Maximize size={17} strokeWidth={2.2} />
                          )}
                        </span>
                        <div className="drawer-toggle-text">
                          <strong>To'liq ekran</strong>
                          <span>
                            {isFullscreen
                              ? "Oddiy oynaga qaytish"
                              : "Proyektor uchun keng ekran"}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`drawer-switch ${isFullscreen ? "on" : ""}`}
                      >
                        <span className="drawer-switch-knob" />
                      </span>
                    </button>

                    <button
                      type="button"
                      className="drawer-toggle-row"
                      onClick={handleToggleAutoNextResponse}
                    >
                      <div className="drawer-toggle-info">
                        <span className="drawer-toggle-icon tone-green">
                          {avtoNextResponse ? (
                            <Pause size={17} strokeWidth={2.2} />
                          ) : (
                            <Play size={17} strokeWidth={2.2} />
                          )}
                        </span>
                        <div className="drawer-toggle-text">
                          <strong>Avtomatik o'tkazish</strong>
                          <span>
                            {avtoNextResponse
                              ? "Avtomatik o'tishni o'chirish"
                              : "Javobdan so'ng keyingi savolga avtomatik o'tish"}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`drawer-switch ${avtoNextResponse ? "on" : ""}`}
                      >
                        <span className="drawer-switch-knob" />
                      </span>
                    </button>
                  </div>
                </section>

                {/* 3. Quick Utilities */}
                {pin && (
                  <section className="drawer-section">
                    <div className="drawer-section-header">
                      <span>Tezkor amallar</span>
                    </div>
                    <div className="drawer-actions-grid">
                      <button
                        type="button"
                        className="drawer-quick-btn"
                        onClick={() =>
                          copyToClipboard(
                            pin,
                            "PIN nusxalandi: " + pin,
                            "PIN nusxalab bo'lmadi",
                          )
                        }
                      >
                        <Copy size={15} strokeWidth={2.2} /> PIN nusxalash
                      </button>

                      <button
                        type="button"
                        className="drawer-quick-btn"
                        onClick={() =>
                          copyToClipboard(
                            `${window.location.origin}/live/${pin}`,
                            "Qo'shilish havolasi nusxalandi!",
                            "Havolani nusxalab bo'lmadi",
                          )
                        }
                      >
                        <Link2 size={15} strokeWidth={2.2} /> Havola nusxalash
                      </button>

                      {gameState === "answer" && (
                        <button
                          type="button"
                          className="drawer-quick-btn primary"
                          disabled={isAdvancing}
                          onClick={() => {
                            handleNextQuestion();
                            setIsMenuOpen(false);
                          }}
                        >
                          <ArrowRight size={15} strokeWidth={2.4} />{" "}
                          {isAdvancing ? "Yuklanmoqda..." : "Keyingi savol"}
                        </button>
                      )}
                    </div>
                  </section>
                )}
              </div>

              {/* Drawer Footer: End Game or Return */}
              <div className="host-drawer-footer">
                {gameState !== "ended" && isCreator ? (
                  !confirmEndStep ? (
                    <button
                      type="button"
                      className="drawer-end-btn"
                      onClick={() => setConfirmEndStep(true)}
                    >
                      <Power size={16} strokeWidth={2.4} /> O'yinni yakunlash
                    </button>
                  ) : (
                    <div className="drawer-end-confirm">
                      <p>O'yinni hozir yakunlaysizmi?</p>
                      <div className="drawer-end-confirm-btns">
                        <button
                          type="button"
                          className="drawer-confirm-yes"
                          disabled={isEnding}
                          onClick={handleConfirmEndGame}
                        >
                          {isEnding ? "Yakunlanmoqda..." : "Ha, yakunlash"}
                        </button>
                        <button
                          type="button"
                          className="drawer-confirm-no"
                          disabled={isEnding}
                          onClick={() => setConfirmEndStep(false)}
                        >
                          Bekor qilish
                        </button>
                      </div>
                    </div>
                  )
                ) : (
                  <button
                    type="button"
                    className="drawer-quick-btn"
                    style={{ width: "100%", justifyContent: "center" }}
                    onClick={() => navigate("/oyinlar")}
                  >
                    <ArrowLeft size={16} strokeWidth={2.2} /> O'yinlarga qaytish
                  </button>
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {sessionId && socket && (
        <LiveReactions
          socket={socket}
          sessionId={sessionId}
          senderName="Boshlovchi"
          // Ochiq menyuda tugma "O'yinni yakunlash" ustiga chiqib qolmasin
          showTrigger={reactionsEnabled && !isMenuOpen}
          enabled={reactionsEnabled}
        />
      )}
    </div>
  );
}
