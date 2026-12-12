import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

const AUTO_JOIN_SECONDS = 5;

/**
 * Host tugagan o'yindan keyin yangi viktorina boshladi: o'yinchiga taklif.
 * Sanoq tugasa avtomatik qo'shiladi; "Yo'q" bosilsa o'yinchi natijalarda qoladi.
 */
function NextGameOffer({ offer, onJoin, onDismiss }) {
  const [secondsLeft, setSecondsLeft] = useState(AUTO_JOIN_SECONDS);
  const onJoinRef = useRef(onJoin);
  useEffect(() => {
    onJoinRef.current = onJoin;
  }, [onJoin]);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const left = AUTO_JOIN_SECONDS - Math.floor((Date.now() - startedAt) / 1000);
      if (left <= 0) {
        clearInterval(timer);
        onJoinRef.current();
        return;
      }
      setSecondsLeft(left);
    }, 250);
    return () => clearInterval(timer);
  }, [offer.sessionId]);

  return (
    <motion.div
      className="next-game-offer-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Yangi o'yin"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        className="next-game-offer-card"
        initial={{ y: 30, scale: 0.9, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 320, damping: 22 }}
      >
        <div className="next-game-offer-emoji" aria-hidden="true">
          🎮
        </div>
        <h3>Boshlovchi yangi o'yin boshladi!</h3>
        {offer.quizTitle && <p className="next-game-offer-title">{offer.quizTitle}</p>}

        <div className="next-game-offer-timer" aria-live="polite">
          <svg viewBox="0 0 44 44" aria-hidden="true">
            <circle className="track" cx="22" cy="22" r="19" />
            <circle
              className="progress"
              cx="22"
              cy="22"
              r="19"
              style={{ animationDuration: `${AUTO_JOIN_SECONDS}s` }}
            />
          </svg>
          <span>{secondsLeft}</span>
        </div>

        <button type="button" className="next-game-offer-join" onClick={onJoin}>
          Hoziroq qo'shilish
        </button>
        <button type="button" className="next-game-offer-skip" onClick={onDismiss}>
          Yo'q, natijalarda qolaman
        </button>
      </motion.div>
    </motion.div>
  );
}

export default NextGameOffer;
