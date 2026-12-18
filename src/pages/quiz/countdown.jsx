import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { sfx } from "../../utils/soundEffects.js";
import hatifyLogo from "../../assets/images/logo/hatify_white_logo.png";
import "./countdown.css";

const DEFAULT_COUNTDOWN_MS = 5000;
/** Server vaqti juda farq qilsa (soat noto'g'ri) — mahalliy standart countdown ishlatiladi. */
const MAX_TRUSTED_REMAINING_MS = 7000;
const MIN_REMAINING_MS = 250;
const TICK_INTERVAL_MS = 50;
/** Bundan qisqa vaqt qolgan bo'lsa (kech qo'shilgan o'yinchi) raqamlarsiz faqat logo chiqadi. */
const MIN_NUMBERS_MS = 1500;

/**
 * Bosqichlar umumiy vaqtga nisbatan: 3 → 2 → 1 → Hatify logosi.
 * Server vaqti o'zgarsa ham (masalan, eski backend 3.5 s) ketma-ketlik buzilmaydi.
 */
const STEP_SHARE = 0.22; // har bir raqamga umumiy vaqtning 22% i, logoga qolgan ~34%

function getStep(elapsed, total) {
  if (total < MIN_NUMBERS_MS) return 0;
  const progress = elapsed / total;
  if (progress < STEP_SHARE) return 3;
  if (progress < STEP_SHARE * 2) return 2;
  if (progress < STEP_SHARE * 3) return 1;
  return 0;
}

// Kahoot uslubidagi ranglar: qizil → ko'k → sariq
const BOX_COLORS = { 3: "#e21b3c", 2: "#1368ce", 1: "#d89e00" };

export default function LiveCountdown({
  onComplete,
  // Berilmasa (host ekrani) "TAYYORLANING!" ustida mavzu ko'rsatilmaydi
  quizTitle = null,
  startsAt = null,
  serverOffsetMs = 0,
  // O'yinchi ekrani: 3-2-1 raqamlari va ovozi yo'q — faqat "Tayyorlaning!" (vaqt hisobi o'zgarmaydi)
  quiet = false,
}) {
  const reduceMotion = useReducedMotion();
  const [count, setCount] = useState(3);
  const [logoMs, setLogoMs] = useState(1500);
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

    const startedAt = Date.now();
    let targetEndAt = startedAt + DEFAULT_COUNTDOWN_MS;
    if (typeof startsAt === "number" && Number.isFinite(startsAt)) {
      const localEndsAt = startsAt - (Number(serverOffsetRef.current) || 0);
      const remaining = localEndsAt - startedAt;
      if (remaining > MIN_REMAINING_MS && remaining <= MAX_TRUSTED_REMAINING_MS) {
        targetEndAt = localEndsAt;
      } else if (remaining <= MIN_REMAINING_MS) {
        targetEndAt = startedAt + MIN_REMAINING_MS;
      }
    }
    const total = targetEndAt - startedAt;
    let logoShown = false;

    const updateStep = () => {
      const now = Date.now();
      if (now >= targetEndAt) {
        setCount(0);
        if (!completedRef.current) {
          completedRef.current = true;
          onCompleteRef.current?.();
        }
        return true;
      }
      const step = getStep(now - startedAt, total);
      if (step === 0 && !logoShown) {
        // Logo qolgan butun vaqt davomida sekin kattalashadi
        logoShown = true;
        setLogoMs(targetEndAt - now);
      }
      // Qiymat o'zgarmasa React qayta render qilmaydi
      setCount(step);
      return false;
    };

    if (updateStep()) return undefined;

    const intervalId = setInterval(() => {
      if (updateStep()) clearInterval(intervalId);
    }, TICK_INTERVAL_MS);

    return () => clearInterval(intervalId);
  }, [startsAt]);

  useEffect(() => {
    if (quiet) return;
    if (lastSoundStepRef.current === count) return;
    lastSoundStepRef.current = count;
    if (count > 0) sfx.playTick(true);
    else sfx.playStart();
  }, [count, quiet]);

  if (quiet) {
    return (
      <div className="live-countdown-overlay">
        <div className="countdown-center-content">
          <div className="countdown-badge-label">
            {quizTitle && <span className="quiz-name-tag">{quizTitle}</span>}
            <h2 className="get-ready-title">TAYYORLANING!</h2>
          </div>
          <p className="countdown-subtitle">Birinchi savol boshlanmoqda...</p>
        </div>
      </div>
    );
  }

  const isLogo = count === 0;
  // Har bir raqamda kvadrat chorak aylanadi; logo paytida yana aylanib yo'qoladi
  const turn = reduceMotion ? 0 : (3 - count) * 90;

  return (
    <div className={`live-countdown-overlay${isLogo ? " logo-phase" : ""}`}>
      <div className="countdown-center-content">
        <motion.div
          className="countdown-badge-label"
          initial={{ opacity: 0, y: -16 }}
          animate={isLogo ? { opacity: 0, y: -24 } : { opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          {quizTitle && <span className="quiz-name-tag">{quizTitle}</span>}
          <h2 className="get-ready-title">TAYYORLANING!</h2>
        </motion.div>

        <div className="countdown-stage" role="timer" aria-live="assertive">
          {/* Aylanuvchi kvadrat */}
          <motion.div
            className="countdown-square"
            aria-hidden="true"
            initial={{ scale: 0, rotate: -90, opacity: 0 }}
            animate={
              isLogo
                ? {
                    scale: 0,
                    rotate: turn + 90,
                    opacity: 0,
                    backgroundColor: BOX_COLORS[1],
                  }
                : {
                    scale: 1,
                    rotate: turn,
                    opacity: 1,
                    backgroundColor: BOX_COLORS[count],
                  }
            }
            transition={{
              rotate: { type: "spring", stiffness: 170, damping: 15 },
              scale: { duration: isLogo ? 0.35 : 0.3, ease: "easeOut" },
              opacity: { duration: 0.3 },
              backgroundColor: { duration: 0.25 },
            }}
          />

          {/* Raqam — kvadrat aylanadi, raqam esa to'g'ri turadi */}
          <AnimatePresence mode="popLayout">
            {!isLogo && (
              <motion.span
                key={count}
                className="countdown-digit"
                initial={{ scale: 0.3, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 1.6, opacity: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 18 }}
              >
                {count}
              </motion.span>
            )}
          </AnimatePresence>

          {/* Hatify logosi — sekin kattalashib, o'yin boshlanadi */}
          {/* Logo sahnadan keng — alohida qatlamda markazlanadi */}
          <div className="countdown-logo-layer">
            <AnimatePresence>
              {isLogo && (
                <motion.img
                  key="logo"
                  src={hatifyLogo}
                  alt="Hatify"
                  className="countdown-logo"
                  draggable={false}
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{
                    // Bir tekis, oxirigacha sezilarli kattalashish
                    scale: { duration: Math.max(0.4, logoMs / 1000), ease: [0.33, 0.1, 0.45, 1] },
                    opacity: { duration: 0.35 },
                  }}
                />
              )}
            </AnimatePresence>
          </div>
        </div>

        <motion.p
          className="countdown-subtitle"
          animate={{ opacity: isLogo ? 0 : 0.9 }}
          transition={{ duration: 0.25 }}
        >
          Birinchi savol boshlanmoqda...
        </motion.p>
      </div>
    </div>
  );
}
