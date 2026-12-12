import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, Play, RotateCcw, Users, X } from "lucide-react";
import { createGameSession, getMyQuizGames } from "../../api/quizApi.js";
import { toast } from "../../components/Toast/toast.js";

/**
 * Tugagan o'yin ekranida keyingi viktorinani tanlash. Yangi o'yin shu o'yinga
 * bog'lanadi (previousSessionId) — o'yinchilar PIN kiritmasdan unga o'tadi.
 */
function NextGamePicker({
  open,
  onClose,
  previousSessionId,
  currentQuizId,
  currentQuizTitle,
  playersCount,
}) {
  const navigate = useNavigate();
  const [quizzes, setQuizzes] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [startingId, setStartingId] = useState(null);

  useEffect(() => {
    if (!open || quizzes) return;
    let cancelled = false;
    getMyQuizGames()
      .then((res) => {
        if (!cancelled) setQuizzes(Array.isArray(res?.games) ? res.games : []);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err.message || "Viktorinalarni yuklab bo'lmadi");
      });
    return () => {
      cancelled = true;
    };
  }, [open, quizzes]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape" && !startingId) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, startingId]);

  const startQuiz = async (quizId) => {
    if (!quizId || startingId) return;
    setStartingId(quizId);
    try {
      const res = await createGameSession(quizId, { previousSessionId });
      if (!res?.sessionId) throw new Error("O'yinni boshlab bo'lmadi");
      if (res.playersInvited && playersCount > 0) {
        toast.success("O'yinchilar yangi o'yinga taklif qilindi 🎮");
      }
      navigate(`/quiz/host/${res.sessionId}`, { replace: true });
    } catch (err) {
      toast.error(err.message || "O'yinni boshlashda xatolik yuz berdi");
      setStartingId(null);
    }
  };

  const otherQuizzes = (quizzes || []).filter(
    (q) => String(q._id) !== String(currentQuizId),
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="next-game-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Keyingi viktorina"
          onClick={() => !startingId && onClose()}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          <motion.div
            className="next-game-card"
            onClick={(e) => e.stopPropagation()}
            initial={{ y: 24, scale: 0.96, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: 16, scale: 0.97, opacity: 0 }}
            transition={{ type: "spring", stiffness: 340, damping: 28 }}
          >
            <div className="next-game-head">
              <div>
                <h2>Yangi o'yin boshlash</h2>
                <p className="next-game-sub">
                  <Users size={15} strokeWidth={2.2} aria-hidden="true" />
                  {playersCount > 0
                    ? `${playersCount} ta o'yinchi PIN kiritmasdan qo'shiladi`
                    : "Yangi PIN bilan o'yin ochiladi"}
                </p>
              </div>
              <button
                type="button"
                className="next-game-close"
                onClick={onClose}
                disabled={Boolean(startingId)}
                aria-label="Yopish"
              >
                <X size={20} strokeWidth={2.2} />
              </button>
            </div>

            {currentQuizId && (
              <button
                type="button"
                className="next-game-item is-replay"
                onClick={() => startQuiz(currentQuizId)}
                disabled={Boolean(startingId)}
              >
                <span className="next-game-item-icon">
                  <RotateCcw size={18} strokeWidth={2.4} />
                </span>
                <span className="next-game-item-text">
                  <strong>Yana o'ynash</strong>
                  <small>{currentQuizTitle || "Shu viktorina"}</small>
                </span>
                {startingId === currentQuizId ? (
                  <Loader2 className="next-game-spin" size={18} />
                ) : (
                  <Play size={18} strokeWidth={2.4} />
                )}
              </button>
            )}

            <div className="next-game-list-title">Boshqa viktorinalarim</div>
            <div className="next-game-list">
              {loadError ? (
                <p className="next-game-empty">{loadError}</p>
              ) : !quizzes ? (
                <p className="next-game-empty">
                  <Loader2 className="next-game-spin" size={18} /> Yuklanmoqda...
                </p>
              ) : otherQuizzes.length === 0 ? (
                <p className="next-game-empty">Boshqa viktorinangiz yo'q</p>
              ) : (
                otherQuizzes.map((quiz) => (
                  <button
                    key={quiz._id}
                    type="button"
                    className="next-game-item"
                    onClick={() => startQuiz(quiz._id)}
                    disabled={Boolean(startingId)}
                  >
                    <span className="next-game-item-text">
                      <strong>{quiz.title || "Nomsiz viktorina"}</strong>
                    </span>
                    {startingId === quiz._id ? (
                      <Loader2 className="next-game-spin" size={18} />
                    ) : (
                      <Play size={18} strokeWidth={2.4} />
                    )}
                  </button>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default NextGamePicker;
