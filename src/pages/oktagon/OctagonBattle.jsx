import React, { useState, useEffect, useRef, useCallback } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { io } from "socket.io-client";
import confetti from "canvas-confetti";
import {
  IoArrowBack,
  IoCheckmarkCircle,
  IoCloseCircle,
  IoTrophyOutline,
  IoRefreshOutline,
  IoFlame,
} from "react-icons/io5";
import { LuSword } from "react-icons/lu";
import { sfx } from "../../utils/soundEffects.js";
import {
  getAuthToken,
  getStoredAuthUser,
  updateStoredAuthUserFields,
} from "../../utils/authSession.js";
import { getVisitorId } from "../../utils/visitorId.js";
import { getSocketUrl } from "../../config/env.js";
import "./OctagonBattle.css";

// Fallback questions if offline/standalone testing
import { getBattleQuestions } from "../../../shared/octagonQuestions.js";

const STAGES = {
  MATCHMAKING: "MATCHMAKING",
  COUNTDOWN: "COUNTDOWN",
  BATTLE: "BATTLE",
  ROUND_RESULT: "ROUND_RESULT",
  GAME_OVER: "GAME_OVER",
};

export default function OctagonBattle() {
  const [searchParams] = useSearchParams();
  const category = searchParams.get("category") || "matematika";
  const difficulty =
    searchParams.get("difficulty") ||
    localStorage.getItem("octagon_math_difficulty") ||
    "oson";
  const navigate = useNavigate();

  // Foydalanuvchi
  const currentUser = getStoredAuthUser({ firstName: "Siz", xp: 100 }) || {
    firstName: "Siz",
    xp: 100,
  };

  // States
  const [stage, setStage] = useState(STAGES.MATCHMAKING);
  const [matchData, setMatchData] = useState(null);
  const [opponent, setOpponent] = useState(null);
  const [countdown, setCountdown] = useState(3);

  // Question & Round States
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [timeLeft, setTimeLeft] = useState(12);
  const [selectedOption, setSelectedOption] = useState(null);
  const [hasAnswered, setHasAnswered] = useState(false);
  const [opponentAnswered, setOpponentAnswered] = useState(false);
  const [roundResult, setRoundResult] = useState(null);

  // Scores
  const [myScore, setMyScore] = useState(0);
  const [opponentScore, setOpponentScore] = useState(0);

  // Final Results
  const [finalResult, setFinalResult] = useState(null);

  // Connection status for UI feedback
  const [connectionStatus, setConnectionStatus] = useState("connecting"); // "connecting" | "connected" | "offline"

  const [battleSessionNonce, setBattleSessionNonce] = useState(0);

  const socketRef = useRef(null);
  const timerRef = useRef(null);
  const countdownIntervalRef = useRef(null);
  const botMatchTimerRef = useRef(null);
  const botCountdownRef = useRef(null);
  const botAnswerTimerRef = useRef(null);
  const localNextTimerRef = useRef(null);
  const localQuestionsRef = useRef([]);

  // --- FIX 1: Ref'lar bilan stale closure muammosini hal qilish ---
  // "youAre" — "player1" yoki "player2" (socket event'da keladi)
  const youAreRef = useRef("player1");
  // standalone mode allaqachon boshlangami?
  const standaloneModeStartedRef = useRef(false);
  // stage'ni ref'da ham saqlash (closure uchun)
  const stageRef = useRef(STAGES.MATCHMAKING);
  // matchData ref (submit_answer uchun)
  const matchDataRef = useRef(null);
  const currentQIndexRef = useRef(0);
  const timeLeftRef = useRef(12);
  const hasAnsweredRef = useRef(false);
  const myScoreRef = useRef(0);
  const opponentScoreRef = useRef(0);
  const currentQuestionRef = useRef(null);
  const opponentRef = useRef(null);

  // Ref'larni state bilan sinxronlash
  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);
  useEffect(() => {
    matchDataRef.current = matchData;
  }, [matchData]);
  useEffect(() => {
    currentQIndexRef.current = currentQIndex;
  }, [currentQIndex]);
  useEffect(() => {
    timeLeftRef.current = timeLeft;
  }, [timeLeft]);
  useEffect(() => {
    hasAnsweredRef.current = hasAnswered;
  }, [hasAnswered]);
  useEffect(() => {
    myScoreRef.current = myScore;
  }, [myScore]);
  useEffect(() => {
    opponentScoreRef.current = opponentScore;
  }, [opponentScore]);
  useEffect(() => {
    currentQuestionRef.current = currentQuestion;
  }, [currentQuestion]);
  useEffect(() => {
    opponentRef.current = opponent;
  }, [opponent]);

  // Local game over
  const finishLocalBattle = useCallback(() => {
    setStage(STAGES.GAME_OVER);
    stageRef.current = STAGES.GAME_OVER;

    const finalMy = myScoreRef.current;
    const finalOpp = opponentScoreRef.current;

    const win = finalMy > finalOpp;
    const draw = finalMy === finalOpp;

    const diffXpMap = {
      murakkab: { win: 60, lose: -40, draw: 20 },
      qiyin: { win: 40, lose: -25, draw: 15 },
      oson: { win: 30, lose: -15, draw: 10 },
    };
    const xpConfig = (category === "matematika"
      ? diffXpMap[difficulty]
      : null) || {
      win: 30,
      lose: -15,
      draw: 10,
    };

    const xp = win ? xpConfig.win : draw ? xpConfig.draw : xpConfig.lose;

    updateStoredAuthUserFields((u) => ({
      ...u,
      xp: Math.max(0, (u.xp || 0) + xp),
    }));

    const payload = {
      result: win ? "victory" : draw ? "draw" : "defeat",
      xpChange: xp,
      yourScore: finalMy,
      opponentScore: finalOpp,
      opponent: opponentRef.current || { name: "Raqib" },
      difficulty: category === "matematika" ? difficulty : undefined,
    };
    setFinalResult(payload);

    if (win) {
      sfx.playFanfare();
      confetti({ particleCount: 90, spread: 75, origin: { y: 0.6 } });
    } else {
      sfx.playWrong();
    }
  }, [category, difficulty]);

  // --- FIX 2: Standalone Bot Fallback ---
  const loadLocalQuestion = useCallback(
    (idx) => {
      if (idx >= 10) {
        finishLocalBattle();
        return;
      }
      const q = localQuestionsRef.current[idx];
      setStage(STAGES.BATTLE);
      stageRef.current = STAGES.BATTLE;
      setCurrentQIndex(idx);
      currentQIndexRef.current = idx;
      const nextQ = {
        questionIndex: idx,
        totalQuestions: 10,
        text: q.text,
        options: q.options,
        correctIndex: q.correctIndex,
        timeLimit: 12,
      };
      currentQuestionRef.current = nextQ;
      setCurrentQuestion(nextQ);
      setTimeLeft(12);
      timeLeftRef.current = 12;
      setSelectedOption(null);
      setHasAnswered(false);
      hasAnsweredRef.current = false;
      setOpponentAnswered(false);
      setRoundResult(null);

      clearTimeout(botAnswerTimerRef.current);
      const botDelay = Math.floor(Math.random() * 4000) + 3500;
      botAnswerTimerRef.current = setTimeout(() => {
        if (stageRef.current === STAGES.GAME_OVER) return;
        setOpponentAnswered(true);
        const isCorrect = Math.random() < 0.7;
        if (isCorrect) {
          const nextOpp = opponentScoreRef.current + 140;
          opponentScoreRef.current = nextOpp;
          setOpponentScore(nextOpp);
        }
      }, botDelay);
    },
    [finishLocalBattle],
  );

  const startStandaloneBotMode = useCallback(() => {
    if (standaloneModeStartedRef.current) return;
    if (stageRef.current !== STAGES.MATCHMAKING) return;

    standaloneModeStartedRef.current = true;

    clearTimeout(botMatchTimerRef.current);
    botMatchTimerRef.current = setTimeout(() => {
      if (stageRef.current !== STAGES.MATCHMAKING) return;

      const bot = {
        name: "Temur_Pro",
        xp: Math.floor(Math.random() * 300) + 120,
        profilePic: "",
      };
      opponentRef.current = bot;
      setOpponent(bot);
      setStage(STAGES.COUNTDOWN);
      stageRef.current = STAGES.COUNTDOWN;
      setConnectionStatus("offline");

      const qs = getBattleQuestions(category, 10, difficulty);
      localQuestionsRef.current = qs;

      let c = 3;
      setCountdown(c);
      clearInterval(botCountdownRef.current);
      botCountdownRef.current = setInterval(() => {
        c -= 1;
        if (c > 0) {
          setCountdown(c);
          sfx.playTick();
        } else {
          clearInterval(botCountdownRef.current);
          sfx.playStart();
          loadLocalQuestion(0);
        }
      }, 1000);
    }, 2500);
  }, [category, difficulty, loadLocalQuestion]);

  // Socket Connection
  useEffect(() => {
    const socketUrl = getSocketUrl();

    const socket = io(socketUrl, {
      auth: (cb) =>
        cb({
          token: getAuthToken() || "",
          visitorId: getVisitorId(),
          path: window.location.pathname,
        }),
      withCredentials: true,
      transports: ["websocket", "polling"],
      timeout: 10000,
      reconnection: true,
      reconnectionAttempts: 3,
      reconnectionDelay: 1000,
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnectionStatus("connected");
      // Qayta ulanganda ham navbatga qo'shish
      if (stageRef.current === STAGES.MATCHMAKING) {
        socket.emit("octagon:join_queue", {
          category,
          difficulty: category === "matematika" ? difficulty : "oson",
          user: {
            id: currentUser._id || currentUser.id || "",
            firstName: currentUser.firstName || currentUser.name || "Siz",
            lastName: currentUser.lastName || "",
            profilePic: currentUser.profilePic || "",
            xp: currentUser.xp || 0,
          },
        });
      }
    });

    // Raqib topildi
    socket.on("octagon:match_found", (data) => {
      youAreRef.current = data.youAre || "player1";
      setMatchData(data);
      matchDataRef.current = data;
      setOpponent(data.opponent);
      setStage(STAGES.COUNTDOWN);
      stageRef.current = STAGES.COUNTDOWN;

      // 3 soniya countdown
      let count = 3;
      setCountdown(count);
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = setInterval(() => {
        count -= 1;
        if (count > 0) {
          setCountdown(count);
          sfx.playTick();
        } else {
          clearInterval(countdownIntervalRef.current);
          countdownIntervalRef.current = null;
          sfx.playStart();
        }
      }, 1000);
    });

    // Savol kelishi
    socket.on("octagon:question", (qData) => {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
      setStage(STAGES.BATTLE);
      stageRef.current = STAGES.BATTLE;
      setCurrentQIndex(qData.questionIndex);
      currentQIndexRef.current = qData.questionIndex;
      setCurrentQuestion(qData);
      setTimeLeft(qData.timeLimit || 12);
      timeLeftRef.current = qData.timeLimit || 12;
      setSelectedOption(null);
      setHasAnswered(false);
      hasAnsweredRef.current = false;
      setOpponentAnswered(false);
      setRoundResult(null);
    });

    // Raqib javob bergani
    socket.on("octagon:opponent_answered", () => {
      setOpponentAnswered(true);
    });

    // --- FIX 3: Raund yakuni — youAre asosida to'g'ri score + ovoz ---
    socket.on("octagon:round_result", (rData) => {
      setStage(STAGES.ROUND_RESULT);
      stageRef.current = STAGES.ROUND_RESULT;
      setRoundResult(rData);

      const isPlayer1 = youAreRef.current !== "player2";
      const myPlayerData = isPlayer1 ? rData.player1 : rData.player2;
      const oppPlayerData = isPlayer1 ? rData.player2 : rData.player1;
      const myNewScore = myPlayerData?.score ?? 0;
      const oppNewScore = oppPlayerData?.score ?? 0;

      if (myPlayerData?.lastAnswer?.isCorrect) {
        sfx.playCorrect();
      } else {
        sfx.playWrong();
      }

      setMyScore(myNewScore);
      myScoreRef.current = myNewScore;
      setOpponentScore(oppNewScore);
      opponentScoreRef.current = oppNewScore;
    });

    // Jang yakuni
    socket.on("octagon:battle_finished", (fData) => {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
      setStage(STAGES.GAME_OVER);
      stageRef.current = STAGES.GAME_OVER;
      setFinalResult(fData);

      // LocalStorage XP va solvedQuizzes ni sinxronlash
      updateStoredAuthUserFields((u) => ({
        ...u,
        xp:
          typeof fData.newXp === "number"
            ? fData.newXp
            : Math.max(0, (u.xp || 0) + (fData.xpChange || 0)),
        ...(fData.solvedInc
          ? {
              solvedQuizzes:
                (Number(u.solvedQuizzes) || 0) + Number(fData.solvedInc),
            }
          : {}),
      }));

      if (fData.result === "victory") {
        sfx.playFanfare();
        confetti({ particleCount: 90, spread: 75, origin: { y: 0.6 } });
      } else {
        sfx.playWrong();
      }
    });

    // connect_error — bir necha marta urinib ko'rish, darhol bot mode emas
    let connectErrorCount = 0;
    socket.on("connect_error", () => {
      connectErrorCount += 1;
      setConnectionStatus("connecting");
      if (connectErrorCount >= 5) {
        startStandaloneBotMode();
      }
    });

    const fallbackTimer = setTimeout(() => {
      if (stageRef.current === STAGES.MATCHMAKING) {
        startStandaloneBotMode();
      }
    }, 30000);

    return () => {
      clearTimeout(fallbackTimer);
      clearInterval(countdownIntervalRef.current);
      clearTimeout(botMatchTimerRef.current);
      clearInterval(botCountdownRef.current);
      clearTimeout(botAnswerTimerRef.current);
      clearTimeout(localNextTimerRef.current);
      clearInterval(timerRef.current);
      socket.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, difficulty, battleSessionNonce]);

  // Javob tanlash
  const handleAnswerSelect = useCallback(
    (optionIndex) => {
      if (hasAnsweredRef.current) return;
      setHasAnswered(true);
      hasAnsweredRef.current = true;
      setSelectedOption(optionIndex);

      const currentSocket = socketRef.current;
      const currentMatchData = matchDataRef.current;

      if (currentSocket?.connected && currentMatchData?.roomId) {
        currentSocket.emit("octagon:submit_answer", {
          roomId: currentMatchData.roomId,
          questionIndex: currentQIndexRef.current,
          answerIndex: optionIndex,
          timeRemaining: timeLeftRef.current,
        });
      } else {
        const cq = currentQuestionRef.current;
        const isCorrect = optionIndex === cq?.correctIndex;
        const points = isCorrect ? 100 + timeLeftRef.current * 10 : 0;
        if (isCorrect) {
          sfx.playCorrect();
          const newScore = myScoreRef.current + points;
          myScoreRef.current = newScore;
          setMyScore(newScore);
        } else {
          sfx.playWrong();
        }

        setRoundResult({ correctIndex: cq?.correctIndex });
        setStage(STAGES.ROUND_RESULT);
        stageRef.current = STAGES.ROUND_RESULT;

        clearTimeout(localNextTimerRef.current);
        localNextTimerRef.current = setTimeout(() => {
          loadLocalQuestion(currentQIndexRef.current + 1);
        }, 2000);
      }
    },
    [loadLocalQuestion],
  );

  const handleTimeExpire = useCallback(() => {
    if (!hasAnsweredRef.current) {
      handleAnswerSelect(-1);
    }
  }, [handleAnswerSelect]);

  // Savol taymeri (state updater ichida hech qanday side-effect yo'q)
  useEffect(() => {
    if (stage !== STAGES.BATTLE || timeLeftRef.current <= 0) {
      return undefined;
    }

    timerRef.current = setInterval(() => {
      const prev = timeLeftRef.current;
      if (prev <= 1) {
        timeLeftRef.current = 0;
        setTimeLeft(0);
        clearInterval(timerRef.current);
        timerRef.current = null;
        handleTimeExpire();
        return;
      }

      const next = prev - 1;
      timeLeftRef.current = next;
      setTimeLeft(next);
      if (prev <= 4) {
        sfx.playTick(true);
      }
    }, 1000);

    return () => {
      clearInterval(timerRef.current);
      timerRef.current = null;
    };
  }, [stage, currentQIndex, handleTimeExpire]);

  // Navbatdan chiqish
  const handleLeaveQueue = () => {
    if (socketRef.current) {
      socketRef.current.emit("octagon:leave_queue");
    }
    navigate("/oktagon");
  };

  // Qayta o'ynash (sahifani yangilamasdan)
  const handlePlayAgain = () => {
    standaloneModeStartedRef.current = false;
    youAreRef.current = "player1";
    stageRef.current = STAGES.MATCHMAKING;
    matchDataRef.current = null;
    currentQIndexRef.current = 0;
    timeLeftRef.current = 12;
    hasAnsweredRef.current = false;
    myScoreRef.current = 0;
    opponentScoreRef.current = 0;
    localQuestionsRef.current = [];

    setStage(STAGES.MATCHMAKING);
    setMatchData(null);
    setOpponent(null);
    setCountdown(3);
    setCurrentQIndex(0);
    setCurrentQuestion(null);
    setTimeLeft(12);
    setSelectedOption(null);
    setHasAnswered(false);
    setOpponentAnswered(false);
    setRoundResult(null);
    setMyScore(0);
    setOpponentScore(0);
    setFinalResult(null);
    setConnectionStatus("connecting");
    setBattleSessionNonce((n) => n + 1);
  };

  return (
    <div className="octagon-battle-page">
      {/* 1. MATCHMAKING SCREEN */}
      {stage === STAGES.MATCHMAKING && (
        <div className="battle-matchmaking-view">
          <div className="matchmaking-card">
            <div className="radar-circle-wrap">
              <div className="radar-ripple ripple-1"></div>
              <div className="radar-ripple ripple-2"></div>
              <div className="radar-center-icon">
                <LuSword />
              </div>
            </div>

            <span className="matchmaking-tag">
              <IoFlame /> {category.toUpperCase()} ARENASI
              {category === "matematika" && (
                <span className={`diff-tag-pill diff-${difficulty}`}>
                  •{" "}
                  {difficulty === "murakkab"
                    ? "MURAKKAB"
                    : difficulty === "qiyin"
                      ? "QIYIN"
                      : "OSON"}
                </span>
              )}
            </span>
            <h2 className="matchmaking-title">Raqib qidirilmoqda...</h2>
            <p className="matchmaking-desc">
              {connectionStatus === "connecting"
                ? "Serverga ulanilmoqda..."
                : category === "matematika"
                  ? `Tizim sizga "${difficulty}" darajani tanlagan munosib raqibni qidirmoqda.`
                  : "Tizim sizga munosib raqibni qidirmoqda. Bir necha soniya kuting."}
            </p>

            {category === "matematika" && (
              <div className="matchmaking-stakes-pill">
                🏆 Yutsa:{" "}
                <strong>
                  +
                  {difficulty === "murakkab"
                    ? 60
                    : difficulty === "qiyin"
                      ? 40
                      : 30}{" "}
                  XP
                </strong>{" "}
                | 💔 Yutqazsa:{" "}
                <strong>
                  -
                  {difficulty === "murakkab"
                    ? 40
                    : difficulty === "qiyin"
                      ? 25
                      : 15}{" "}
                  XP
                </strong>
              </div>
            )}

            <button
              type="button"
              className="matchmaking-cancel-btn"
              onClick={handleLeaveQueue}
            >
              <IoArrowBack /> Qidiruvni bekor qilish
            </button>
          </div>
        </div>
      )}

      {/* 2. COUNTDOWN SCREEN */}
      {stage === STAGES.COUNTDOWN && (
        <div className="battle-countdown-view">
          <div className="vs-match-card">
            <div className="vs-players-row">
              {/* You */}
              <div className="vs-player-box you">
                <div className="vs-avatar-circle">
                  <span>{currentUser.firstName?.[0] || "S"}</span>
                </div>
                <h3 className="vs-name">{currentUser.firstName || "Siz"}</h3>
                <span className="vs-xp">{currentUser.xp || 0} XP</span>
              </div>

              {/* VS BADGE */}
              <div className="vs-center-badge">
                <span className="vs-text">VS</span>
                <span className="vs-count-num">{countdown}</span>
              </div>

              {/* Opponent */}
              <div className="vs-player-box rival">
                <div className="vs-avatar-circle rival">
                  <span>{opponent?.name?.[0] || "R"}</span>
                </div>
                <h3 className="vs-name">{opponent?.name || "Raqib"}</h3>
                <span className="vs-xp">{opponent?.xp || 0} XP</span>
              </div>
            </div>

            <div className="vs-ready-notice">
              Jang boshlanmoqda! Tayyorlaning!
            </div>
          </div>
        </div>
      )}

      {/* 3. BATTLE ARENA (10 QUESTIONS) */}
      {(stage === STAGES.BATTLE || stage === STAGES.ROUND_RESULT) &&
        currentQuestion && (
          <div className="battle-arena-view">
            {/* Top Fighters Bar */}
            <header className="arena-top-header">
              <div className="fighter-badge you">
                <div className="fighter-avatar">
                  {currentUser.firstName?.[0] || "S"}
                </div>
                <div className="fighter-info">
                  <span className="fighter-name">
                    {currentUser.firstName || "Siz"}
                  </span>
                  <span className="fighter-score">{myScore} ball</span>
                </div>
              </div>

              {/* Middle: Question counter & timer */}
              <div className="arena-center-status">
                <span className="question-step-badge">
                  Savol {currentQIndex + 1} / 10
                </span>
                <div
                  className={`arena-timer-pill ${timeLeft <= 4 ? "urgent" : ""}`}
                >
                  ⏱ {timeLeft}s
                </div>
              </div>

              <div className="fighter-badge rival">
                <div className="fighter-info text-right">
                  <span className="fighter-name">
                    {opponent?.name || "Raqib"}
                  </span>
                  <span className="fighter-score">{opponentScore} ball</span>
                </div>
                <div className="fighter-avatar rival">
                  {opponent?.name?.[0] || "R"}
                </div>
              </div>
            </header>

            {/* Opponent Answered Indicator */}
            <div className="opponent-status-strip">
              {opponentAnswered ? (
                <span className="opp-indicator ready">
                  ⚡ {opponent?.name || "Raqib"} javob berdi!
                </span>
              ) : (
                <span className="opp-indicator waiting">
                  💭 {opponent?.name || "Raqib"} o'ylamoqda...
                </span>
              )}
            </div>

            {/* Question Banner */}
            <div className="arena-question-card">
              <span className="q-category-tag">100 ball + Tezlik bonusi</span>
              <h2 className="arena-question-text">{currentQuestion.text}</h2>
            </div>

            {/* Options Grid */}
            <div className="arena-options-grid">
              {currentQuestion.options.map((opt, idx) => {
                const isSelected = selectedOption === idx;
                let btnClass = "";

                if (stage === STAGES.ROUND_RESULT && roundResult) {
                  if (idx === roundResult.correctIndex) {
                    btnClass = "is-correct";
                  } else if (isSelected) {
                    btnClass = "is-wrong";
                  } else {
                    btnClass = "is-dimmed";
                  }
                } else if (isSelected) {
                  btnClass = "is-selected";
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    className={`arena-opt-btn ${btnClass}`}
                    disabled={hasAnswered}
                    onClick={() => handleAnswerSelect(idx)}
                  >
                    <span className="opt-number-char">
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span className="opt-text-val">{opt}</span>

                    {stage === STAGES.ROUND_RESULT &&
                      idx === roundResult?.correctIndex && (
                        <IoCheckmarkCircle className="opt-icon-status success" />
                      )}
                    {stage === STAGES.ROUND_RESULT &&
                      isSelected &&
                      idx !== roundResult?.correctIndex && (
                        <IoCloseCircle className="opt-icon-status error" />
                      )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

      {/* 4. GAME OVER / RESULT VIEW */}
      {stage === STAGES.GAME_OVER && finalResult && (
        <div className="battle-result-view">
          <div className="result-card">
            <div className={`result-icon-badge ${finalResult.result}`}>
              <IoTrophyOutline />
            </div>

            <span className="result-subtitle">Oktagon dueli yakunlandi</span>
            <h1 className="result-title">
              {finalResult.result === "victory"
                ? "G'alaba! Qoyilmaqom! 🏆"
                : finalResult.result === "defeat"
                  ? "Mag'lubiyat! Keyingi safar yutasiz!"
                  : "Durang! Teng kurash!"}
            </h1>

            {/* XP Badge */}
            <div
              className={`xp-change-pill ${
                finalResult.xpChange > 0
                  ? "positive"
                  : finalResult.xpChange < 0
                    ? "negative"
                    : "neutral"
              }`}
            >
              {finalResult.xpChange > 0
                ? `+${finalResult.xpChange} XP qo'shildi`
                : finalResult.xpChange < 0
                  ? `${finalResult.xpChange} XP yechildi`
                  : "0 XP o'zgarmadi"}
            </div>

            {/* Score Comparison Box */}
            <div className="result-score-comparison">
              <div className="comparison-box you">
                <span className="comp-label">
                  {currentUser.firstName || "Siz"}
                </span>
                <span className="comp-points">
                  {finalResult.yourScore} ball
                </span>
              </div>
              <div className="comp-vs">VS</div>
              <div className="comparison-box rival">
                <span className="comp-label">
                  {finalResult.opponent?.name || "Raqib"}
                </span>
                <span className="comp-points">
                  {finalResult.opponentScore} ball
                </span>
              </div>
            </div>

            {/* Actions */}
            <div className="result-actions-row">
              <button
                type="button"
                className="result-btn primary"
                onClick={handlePlayAgain}
              >
                <IoRefreshOutline /> Yana jang qilish
              </button>
              <button
                type="button"
                className="result-btn secondary"
                onClick={() => navigate("/oktagon")}
              >
                <IoArrowBack /> Oktagonga qaytish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
