import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { sfx } from "../../utils/soundEffects.js";
import "./countdown.css";

const DEFAULT_COUNTDOWN_MS = 3400;
/** Server vaqti juda farq qilsa (soat noto'g'ri) — mahalliy standart countdown ishlatiladi. */
const MAX_TRUSTED_REMAINING_MS = 5500;
const MIN_REMAINING_MS = 250;
const TICK_INTERVAL_MS = 60;

/** Qolgan vaqtga qarab ekranda ko'rsatiladigan raqam (3 → 2 → 1 → 0 "BOSHLADIK"). */
function getCountStep(remainingMs) {
  if (remainingMs > 2400) return 3;
  if (remainingMs > 1450) return 2;
  if (remainingMs > 550) return 1;
  return 0;
}

const POP_TRANSITION = { duration: 0.25, ease: "easeOut" };
const BOX_ANIMATIONS = {
  3: { scale: [0.8, 1.08, 1], rotate: [0, -6, 0], transition: POP_TRANSITION },
  2: { scale: [0.8, 1.08, 1], rotate: [0, 6, 0], transition: POP_TRANSITION },
  1: { scale: [0.8, 1.1, 1], rotate: [0, -5, 0], transition: POP_TRANSITION },
  0: { scale: [0.85, 1.08, 1], transition: POP_TRANSITION },
};

export default function LiveCountdown({
  onComplete,
  quizTitle = "Hatify Quiz",
  startsAt = null,
  serverOffsetMs = 0,
}) {
  const [count, setCount] = useState(3);
  const onCompleteRef = useRef(onComplete);
  const serverOffsetRef = useRef(serverOffsetMs);
  const lastSoundStepRef = useRef(null);
  const completedRef = useRef(false);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    serverOffsetRef.current = serverOffsetMs;
  }, [serverOffsetMs]);

  useEffect(() => {
    completedRef.current = false;
    lastSoundStepRef.current = null;

    const now = Date.now();
    let targetEndAt = now + DEFAULT_COUNTDOWN_MS;
    if (typeof startsAt === "number" && Number.isFinite(startsAt)) {
      const localEndsAt = startsAt - (Number(serverOffsetRef.current) || 0);
      const remaining = localEndsAt - now;
      if (remaining > MIN_REMAINING_MS && remaining <= MAX_TRUSTED_REMAINING_MS) {
        targetEndAt = localEndsAt;
      } else if (remaining <= MIN_REMAINING_MS) {
        targetEndAt = now + MIN_REMAINING_MS;
      }
    }

    const updateStep = () => {
      const remaining = targetEndAt - Date.now();
      if (remaining <= 0) {
        setCount(0);
        if (!completedRef.current) {
          completedRef.current = true;
          onCompleteRef.current?.();
        }
        return true;
      }

      // Qiymat o'zgarmasa React qayta render qilmaydi
      setCount(getCountStep(remaining));
      return false;
    };

    if (updateStep()) return undefined;

    const intervalId = setInterval(() => {
      if (updateStep()) {
        clearInterval(intervalId);
      }
    }, TICK_INTERVAL_MS);

    return () => clearInterval(intervalId);
  }, [startsAt]);

  useEffect(() => {
    if (lastSoundStepRef.current === count) return;
    lastSoundStepRef.current = count;
    if (count > 0) {
      sfx.playTick(true);
    } else {
      sfx.playStart();
    }
  }, [count]);

  return (
    <div className="live-countdown-overlay">
      <div className="countdown-center-content">
        <motion.div
          className="countdown-badge-label"
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
        >
          {quizTitle && <span className="quiz-name-tag">{quizTitle}</span>}
          <h2 className="get-ready-title">TAYYORLANING! 🚀</h2>
        </motion.div>

        <div
          className={`countdown-box-container ${count === 0 ? "go-state" : ""}`}
        >
          <motion.div
            className={`rotating-countdown-box count-color-${count}`}
            animate={BOX_ANIMATIONS[count] ?? BOX_ANIMATIONS[0]}
            key={`box-${count}`}
          />

          <div className="countdown-number-inner">
            <AnimatePresence mode="wait">
              {count > 0 ? (
                <motion.div
                  key={count}
                  className="countdown-digit"
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: [0.4, 1.15, 1], opacity: 1 }}
                  exit={{ scale: 1.25, opacity: 0 }}
                  transition={{ duration: 0.16, ease: "easeOut" }}
                >
                  {count}
                </motion.div>
              ) : (
                <motion.div
                  key="go"
                  className="countdown-go-text"
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: [0.6, 1.12, 1], opacity: 1 }}
                  exit={{ scale: 1.15, opacity: 0 }}
                  transition={{ duration: 0.16, ease: "easeOut" }}
                >
                  BOSHLADIK! 🎯
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <p className="countdown-subtitle">
          {count > 0 ? "Birinchi savol boshlanmoqda..." : "Savol yuklanmoqda..."}
        </p>
      </div>
    </div>
  );
}
