import { useState, useRef, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import confetti from "canvas-confetti";
import {
  IoArrowBack,
  IoPlay,
  IoRefreshOutline,
  IoSettingsOutline,
  IoTrophyOutline,
  IoCheckmarkCircle,
  IoCloseCircle,
  IoHelpCircleOutline,
  IoClose,
  IoVolumeHighOutline,
  IoVolumeMuteOutline,
  IoPersonAddOutline,
} from "react-icons/io5";
import { toast } from "../../../components/Toast/toast.js";
import SpinWheel from "./SpinWheel.jsx";
import {
  ACTIVE_BARABAN_KEY,
  DEFAULT_BARABAN_TITLE,
  WHEEL_COLORS,
  getBarabanStorageKey,
  getOptionLetter,
} from "./barabanUtils.js";
import { formatOrdinal } from "../../../utils/format.js";
import { prefersReducedMotion } from "../../../utils/motion.js";
import { sfx } from "../../../utils/soundEffects.js";
import { parseStoredJson } from "../../../utils/storageMigration.js";
import "./BarabanPlay.css";

const DEMO_GAME_ID = "demo";

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function createDemoGame() {
  return {
    id: DEMO_GAME_ID,
    title: DEFAULT_BARABAN_TITLE,
    names: [],
    removeWinner: true,
    questions: [],
  };
}

/**
 * URL da id bo'lsa — faqat aynan o'sha o'yin (topilmasa bo'sh demo va notFound: true;
 * boshqa o'yin jimgina ochilmaydi). id bo'lmasa — oxirgi faol o'yin, u ham bo'lmasa demo.
 */
function loadInitialGame(id) {
  const saved = id
    ? readStorage(getBarabanStorageKey(id))
    : readStorage(ACTIVE_BARABAN_KEY);
  const parsed = parseStoredJson(saved, null);
  if (parsed) return { game: parsed, notFound: false };
  return { game: createDemoGame(), notFound: Boolean(id) };
}

export default function BarabanPlay() {
  const { id } = useParams();
  const navigate = useNavigate();
  const wheelRef = useRef(null);

  const [{ game, notFound: gameNotFound }] = useState(() => loadInitialGame(id));

  useEffect(() => {
    if (gameNotFound) {
      toast.error("Bu baraban o'yini topilmadi — u o'chirilgan yoki boshqa qurilmada yaratilgan.");
    }
  }, [gameNotFound]);
  const [activeNames, setActiveNames] = useState(() =>
    Array.isArray(game?.names) ? game.names : [],
  );
  const [selectedHistory, setSelectedHistory] = useState([]); // [{ name, color, answerStatus }]
  const [isSpinning, setIsSpinning] = useState(false);
  const [isMuted, setIsMuted] = useState(() => Boolean(sfx.isMuted));
  const [quickAddName, setQuickAddName] = useState("");

  // Winner & Question Modal states
  const [winner, setWinner] = useState(null);
  const [winnerColor, setWinnerColor] = useState(WHEEL_COLORS[0]);
  const [showWinnerModal, setShowWinnerModal] = useState(false);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [selectedAnswer, setSelectedAnswer] = useState(null);
  const [answeredQuestion, setAnsweredQuestion] = useState(false);
  const [askedQuestionIndexes, setAskedQuestionIndexes] = useState([]);

  const handleToggleSound = () => {
    const muted = sfx.toggleMute();
    setIsMuted(muted);
  };

  const handleSpinStart = () => {
    setIsSpinning(true);
    setWinner(null);
  };

  const handleSpinEnd = (winningName, winnerIndex) => {
    setIsSpinning(false);
    setWinner(winningName);
    setWinnerColor(WHEEL_COLORS[(winnerIndex || 0) % WHEEL_COLORS.length]);
    setShowWinnerModal(true);

    sfx.playFanfare();

    if (!prefersReducedMotion()) {
      try {
        confetti({
          particleCount: 75,
          spread: 68,
          origin: { y: 0.58 },
        });
      } catch {
        // Konfetti — faqat bezak; xatosi o'yinga ta'sir qilmasin
      }
    }

    if (game?.questions && game.questions.length > 0) {
      const availableIndexes = game.questions
        .map((_, idx) => idx)
        .filter((idx) => !askedQuestionIndexes.includes(idx));

      const chosenIdx =
        availableIndexes.length > 0
          ? availableIndexes[
              Math.floor(Math.random() * availableIndexes.length)
            ]
          : Math.floor(Math.random() * game.questions.length);

      setCurrentQuestion(game.questions[chosenIdx]);
      setAskedQuestionIndexes((prev) => [...prev, chosenIdx]);
      setSelectedAnswer(null);
      setAnsweredQuestion(false);
    } else {
      setCurrentQuestion(null);
    }
  };

  const handleCloseWinnerModal = useCallback(() => {
    setShowWinnerModal(false);

    if (winner) {
      let answerStatus = null;
      if (currentQuestion && answeredQuestion) {
        answerStatus =
          selectedAnswer === currentQuestion.correctAnswer ? "correct" : "wrong";
      }

      setSelectedHistory((prev) => [
        ...prev,
        { name: winner, color: winnerColor, answerStatus },
      ]);

      if (game?.removeWinner) {
        setActiveNames((prev) => prev.filter((n) => n !== winner));
      }
    }

    setWinner(null);
    setCurrentQuestion(null);
  }, [
    winner,
    winnerColor,
    currentQuestion,
    answeredQuestion,
    selectedAnswer,
    game?.removeWinner,
  ]);

  const handleAnswerSelect = useCallback(
    (optionIndex) => {
      if (answeredQuestion || !currentQuestion) return;
      setSelectedAnswer(optionIndex);
      setAnsweredQuestion(true);

      if (optionIndex === currentQuestion.correctAnswer) {
        sfx.playCorrect();
        toast.success("To‘g‘ri javob!");
      } else {
        sfx.playWrong();
        toast.error("Noto‘g‘ri javob");
      }
    },
    [answeredQuestion, currentQuestion],
  );

  const handleResetAllNames = () => {
    if (game?.names) {
      setActiveNames([...game.names]);
      setSelectedHistory([]);
      setAskedQuestionIndexes([]);
      toast.success("Barcha qatnashchilar barabanga qaytarildi!");
    }
  };

  const handleQuickAddParticipant = (e) => {
    e.preventDefault();
    const clean = quickAddName.trim();
    if (!clean) return;
    if (activeNames.some((n) => n.toLowerCase() === clean.toLowerCase())) {
      toast.warning("Bu ism allaqachon barabanda bor");
      return;
    }
    setActiveNames((prev) => [...prev, clean]);
    setQuickAddName("");
    sfx.playJoin();
  };

  const triggerSpin = useCallback(() => {
    if (isSpinning || activeNames.length < 2 || showWinnerModal) return;
    wheelRef.current?.spin();
  }, [isSpinning, activeNames.length, showWinnerModal]);

  // Keyboard shortcuts: Space to spin, 1-4 for options, Escape/Enter when modal open
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      if (showWinnerModal) {
        if (e.key === "Escape") {
          handleCloseWinnerModal();
          return;
        }
        if (currentQuestion && !answeredQuestion) {
          const num = Number(e.key);
          if (num >= 1 && num <= currentQuestion.options.length) {
            handleAnswerSelect(num - 1);
          }
        }
        return;
      }

      if (e.code === "Space" && activeNames.length >= 2 && !isSpinning) {
        e.preventDefault();
        triggerSpin();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    showWinnerModal,
    currentQuestion,
    answeredQuestion,
    activeNames.length,
    isSpinning,
    triggerSpin,
    handleAnswerSelect,
    handleCloseWinnerModal,
  ]);

  const roundNumber = selectedHistory.length + 1;
  const editPath = `/oyinlar/baraban/create${game?.id && game.id !== DEMO_GAME_ID ? `?id=${game.id}` : ""}`;

  return (
    <div className="baraban-play-page">
      {/* Play Header */}
      <header className="baraban-play-header">
        <div className="play-header-left">
          <button
            type="button"
            className="baraban-circle-btn"
            onClick={() => navigate("/oyinlar")}
            aria-label="O‘yinlarga qaytish"
            title="O‘yinlarga qaytish"
          >
            <IoArrowBack />
          </button>
          <div>
            <h1 className="play-title">
              {game?.title || DEFAULT_BARABAN_TITLE}
            </h1>
            <p className="play-meta-line tabular-nums">
              <span>{activeNames.length} ta faol</span>
              <span aria-hidden="true">·</span>
              <span>
                {game?.removeWinner
                  ? "Tushgan ism chiqariladi"
                  : "Ism barabanda qoladi"}
              </span>
              {game?.questions?.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{game.questions.length} ta savol</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="play-header-actions">
          <button
            type="button"
            className="baraban-circle-btn"
            onClick={handleToggleSound}
            aria-label={isMuted ? "Ovozni yoqish" : "Ovozni o‘chirish"}
            title={isMuted ? "Ovozni yoqish" : "Ovozni o‘chirish"}
          >
            {isMuted ? <IoVolumeMuteOutline /> : <IoVolumeHighOutline />}
          </button>

          <button
            type="button"
            className="baraban-secondary-btn"
            onClick={handleResetAllNames}
            title="Ismlarni qayta tiklash"
          >
            <IoRefreshOutline /> Qayta boshlash
          </button>

          <button
            type="button"
            className="baraban-secondary-btn"
            onClick={() => navigate(editPath)}
          >
            <IoSettingsOutline /> Tahrirlash
          </button>
        </div>
      </header>

      {/* Main Play Arena */}
      <div className="baraban-play-arena">
        {/* Wheel Center */}
        <section className="play-wheel-box">
          <div className="wheel-stage">
            <SpinWheel
              ref={wheelRef}
              items={activeNames}
              size={430}
              onSpinStart={handleSpinStart}
              onSpinEnd={handleSpinEnd}
              disabled={isSpinning || activeNames.length < 2}
            />
          </div>

          <div className="play-controls-box">
            {activeNames.length < 2 ? (
              <div className="all-finished-notice">
                <p>
                  {activeNames.length === 1 && selectedHistory.length > 0
                    ? `Oxirgi qatnashchi: ${activeNames[0]}`
                    : game?.names?.length > 0
                      ? "Barcha qatnashchilar tanlandi!"
                      : "Barabanda hali qatnashchilar yo‘q."}
                </p>
                {game?.names?.length > 0 ? (
                  <button
                    type="button"
                    className="baraban-primary-btn"
                    onClick={handleResetAllNames}
                  >
                    <IoRefreshOutline /> Ro‘yxatni yangidan boshlash
                  </button>
                ) : (
                  <button
                    type="button"
                    className="baraban-primary-btn"
                    onClick={() => navigate(editPath)}
                  >
                    <IoSettingsOutline /> Qatnashchi qo‘shish
                  </button>
                )}
              </div>
            ) : (
              <div className="spin-action-stack">
                <button
                  type="button"
                  className="baraban-primary-btn big-spin-btn"
                  disabled={isSpinning || activeNames.length < 2}
                  onClick={triggerSpin}
                >
                  <IoPlay />{" "}
                  {isSpinning ? "Aylanmoqda..." : "Barabanni aylantirish"}
                </button>
                <span className="spin-shortcut-hint">
                  Yoki Space tugmasini bosing
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Side Panel: Roster & Selection History */}
        <aside className="play-sidebar-panel">
          <div className="baraban-card sidebar-card">
            <div className="sidebar-card-head">
              <h2 className="sidebar-section-title tabular-nums">
                Navbatdagi ismlar ({activeNames.length})
              </h2>
            </div>

            {activeNames.length === 0 ? (
              <p className="sidebar-empty-text">Faol ismlar qolmadi.</p>
            ) : (
              <div className="play-names-list">
                {activeNames.map((name, i) => (
                  <div key={`${name}-${i}`} className="play-name-item">
                    <span
                      className="play-name-swatch"
                      style={{
                        backgroundColor:
                          WHEEL_COLORS[i % WHEEL_COLORS.length],
                      }}
                      aria-hidden="true"
                    />
                    <span className="play-name-text">{name}</span>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={handleQuickAddParticipant}
              className="quick-add-form"
            >
              <input
                type="text"
                className="quick-add-input"
                placeholder="Tez ism qo‘shish..."
                value={quickAddName}
                onChange={(e) => setQuickAddName(e.target.value)}
              />
              <button
                type="submit"
                className="quick-add-btn"
                disabled={!quickAddName.trim()}
                aria-label="Ism qo‘shish"
                title="Qo‘shish"
              >
                <IoPersonAddOutline />
              </button>
            </form>
          </div>

          {selectedHistory.length > 0 && (
            <div className="baraban-card sidebar-card">
              <div className="sidebar-card-head">
                <h2 className="sidebar-section-title tabular-nums">
                  Tanlanganlar ({selectedHistory.length})
                </h2>
              </div>
              <div className="history-list">
                {selectedHistory.map((entry, idx) => (
                  <div key={idx} className="history-row">
                    <span className="history-order tabular-nums">
                      {formatOrdinal(idx)}.
                    </span>
                    <span className="history-name">{entry.name}</span>
                    {entry.answerStatus === "correct" && (
                      <span className="history-status success">
                        <IoCheckmarkCircle /> To‘g‘ri
                      </span>
                    )}
                    {entry.answerStatus === "wrong" && (
                      <span className="history-status wrong">
                        <IoCloseCircle /> Noto‘g‘ri
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Winner / Question Modal */}
      {showWinnerModal && (
        <div
          className="baraban-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="winner-modal-name"
        >
          <div className="baraban-modal-card winner-modal-card">
            <div className="winner-modal-top">
              <div className="winner-round-indicator">
                <span
                  className="winner-color-mark"
                  style={{ backgroundColor: winnerColor }}
                  aria-hidden="true"
                />
                <span className="winner-round-text tabular-nums">
                  {roundNumber}-bosqich · Nomzod tanlandi
                </span>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={handleCloseWinnerModal}
                aria-label="Yopish"
              >
                <IoClose />
              </button>
            </div>

            <div className="winner-content">
              <div className="winner-trophy-row">
                <span className="winner-trophy-icon">
                  <IoTrophyOutline />
                </span>
              </div>
              <h2 id="winner-modal-name" className="winner-name-highlight">
                {winner}
              </h2>

              {currentQuestion && (
                <div className="winner-question-card">
                  <div className="question-header-tag">
                    <IoHelpCircleOutline /> {winner} uchun savol
                  </div>
                  <h3 className="question-main-text">
                    {currentQuestion.question}
                  </h3>

                  <div className="question-options-list">
                    {currentQuestion.options.map((opt, idx) => {
                      const isSelected = selectedAnswer === idx;
                      const isCorrect = idx === currentQuestion.correctAnswer;
                      let statusClass = "";
                      if (answeredQuestion) {
                        if (isCorrect) statusClass = "is-correct-answer";
                        else if (isSelected) statusClass = "is-wrong-answer";
                      }

                      return (
                        <button
                          key={idx}
                          type="button"
                          className={`play-opt-btn ${statusClass}`}
                          disabled={answeredQuestion}
                          onClick={() => handleAnswerSelect(idx)}
                        >
                          <span className="opt-char">
                            {getOptionLetter(idx)}
                          </span>
                          <span className="opt-text">{opt}</span>
                          {answeredQuestion && isCorrect && (
                            <span className="opt-feedback success">
                              <IoCheckmarkCircle /> To‘g‘ri
                            </span>
                          )}
                          {answeredQuestion && isSelected && !isCorrect && (
                            <span className="opt-feedback error">
                              <IoCloseCircle /> Noto‘g‘ri
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer winner-footer">
              <button
                type="button"
                className="baraban-primary-btn winner-next-btn"
                onClick={handleCloseWinnerModal}
              >
                {game?.removeWinner
                  ? "Keyingi aylanishga o‘tish"
                  : "Davom etish"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
