import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import confetti from "canvas-confetti";
import { getFestiveConfettiOptions } from "../../season/newYear.js";
import { prefersReducedMotion } from "../../utils/motion.js";
import { DEFAULT_AVATAR, avatarImageSrc } from "./hatifyAvatar.js";
import "./EndShowcase.css";

/*
 * O'yin yakunida o'yinchining o'z ekranidagi "natija sahnasi": tepada ismi, o'rtada qahramoni,
 * uning pastiga lenta tortilgan va lenta o'rtasida o'rin raqamli medal; pastda ballar
 * (sanab chiqadi) va o'ringa mos ruhlantiruvchi gap. Orqada sekin aylanuvchi nurlar.
 *
 * Ketma-ketlik: ism → qahramon sakrab chiqadi → lenta yoyiladi → medal aylanib tushadi
 * (shu payt sovrinli o'rinlarga konfetti) → ballar sanaladi → gap chiqadi.
 */

const HERO_DELAY = 0.15;
const RIBBON_DELAY = 0.5;
const MEDAL_DELAY = 0.8;
const POINTS_DELAY_MS = 950;
const COUNT_UP_MS = 1100;
const PRIZE_PLACES = 3;

/** Medal chetidagi "gulbarglar" (rozetka) — markaz atrofida aylana bo'ylab. */
const ROSETTE_BUMPS = Array.from({ length: 16 }, (_, k) => {
  const a = (k / 16) * Math.PI * 2;
  return { cx: 60 + Math.cos(a) * 47, cy: 60 + Math.sin(a) * 47 };
});

const TIERS = {
  1: "gold",
  2: "silver",
  3: "bronze",
};

function rankMessage(rank, totalPlayers) {
  if (!rank) return "Ishtirokingiz uchun rahmat!";
  if (rank === 1) return "Mutlaq g'olib!";
  if (rank === 2) return "Ajoyib natija!";
  if (rank === 3) return "Sovrinli o'rin!";
  if (rank <= 5) return "Kuchli beshlikda!";
  if (rank <= 10) return "O'ntalikda!";
  if (totalPlayers > 1 && rank <= Math.ceil(totalPlayers / 2)) return "Yaxshi natija!";
  return "Keyingi safar albatta!";
}

/** 10223 -> "10 223" (bo'lib yozilgan, qator bo'linmaydigan bo'shliq bilan). */
const formatPoints = (n) =>
  String(Math.max(0, Math.round(n || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

/** Ballarni 0 dan yakuniy qiymatgacha sanab chiqadi ("harakatni kamaytirish"da — darhol). */
function useCountUp(target, delayMs) {
  const reduce = prefersReducedMotion();
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (reduce) return undefined;
    let raf = 0;
    let start;
    const step = (now) => {
      if (start === undefined) start = now;
      const t = Math.min(1, (now - start) / COUNT_UP_MS);
      setValue(Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    const timer = setTimeout(() => {
      raf = requestAnimationFrame(step);
    }, delayMs);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [target, delayMs, reduce]);
  return reduce ? target : value;
}

function Ribbon() {
  return (
    <svg viewBox="0 0 400 120" aria-hidden="true">
      <defs>
        <linearGradient id="end-ribbon-main" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7a63ff" />
          <stop offset="1" stopColor="#5038d8" />
        </linearGradient>
      </defs>
      {/* Uchlari: lenta ortida, V shaklida qirqilgan */}
      <path d="M78 32H6L30 66 6 100H78Z" fill="#3d27a8" />
      <path d="M322 32H394L370 66 394 100H322Z" fill="#3d27a8" />
      {/* Buklangan joydagi soya */}
      <path d="M56 86 78 100V86Z" fill="#26176e" />
      <path d="M344 86 322 100V86Z" fill="#26176e" />
      {/* Asosiy lenta: qahramon tanasini o'rab turgandek biroz egilgan */}
      <path d="M56 16Q200 44 344 16V86Q200 114 56 86Z" fill="url(#end-ribbon-main)" />
      <path
        d="M64 26Q200 53 336 26"
        stroke="#ffffff"
        strokeWidth="4"
        strokeLinecap="round"
        fill="none"
        opacity=".28"
      />
      <path
        d="M64 78Q200 105 336 78"
        stroke="#1d0f5c"
        strokeWidth="4"
        strokeLinecap="round"
        fill="none"
        opacity=".25"
      />
    </svg>
  );
}

function Medal() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <g className="end-medal-edge">
        {ROSETTE_BUMPS.map(({ cx, cy }) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="11" />
        ))}
        <circle cx="60" cy="60" r="48" />
      </g>
      <defs>
        <linearGradient id="end-medal-shine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".55" />
          <stop offset=".55" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle className="end-medal-face" cx="60" cy="60" r="41" />
      <circle cx="60" cy="60" r="41" fill="url(#end-medal-shine)" />
      <circle
        cx="60"
        cy="60"
        r="34"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.5"
        opacity=".4"
      />
      <path
        d="M32 48Q40 30 58 26"
        stroke="#ffffff"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
        opacity=".55"
      />
    </svg>
  );
}

export default function EndShowcase({ name, profilePic, rank, totalPlayers, score }) {
  const tier = TIERS[rank] || "brand";
  const points = useCountUp(score, POINTS_DELAY_MS);
  const message = rankMessage(rank, totalPlayers);
  // Ism shrifti eng uzun so'zga qarab kichrayadi — so'z o'rtasidan bo'linmasin (CSS: --name-fit)
  const longestWord = Math.max(1, ...String(name || "").split(/\s+/).map((w) => w.length));

  // Sovrinli o'rinlarga konfetti — medal lentaga tushgan paytda, ikki chetdan
  useEffect(() => {
    if (!rank || rank > PRIZE_PLACES) return undefined;
    const timer = setTimeout(
      () => {
        const base = {
          particleCount: rank === 1 ? 90 : 55,
          spread: 70,
          startVelocity: 45,
          ...getFestiveConfettiOptions(confetti),
        };
        confetti({ ...base, angle: 60, origin: { x: 0, y: 0.6 } });
        confetti({ ...base, angle: 120, origin: { x: 1, y: 0.6 } });
      },
      MEDAL_DELAY * 1000 + 150,
    );
    return () => clearTimeout(timer);
  }, [rank]);

  return (
    <section
      className={`end-showcase tier-${tier}`}
      style={{ "--name-fit": String(longestWord) }}
      aria-label="Sizning natijangiz"
    >
      <motion.h2
        className="end-showcase-name"
        initial={{ y: -18, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
      >
        {name}
      </motion.h2>

      <div className="end-showcase-figure">
        <span className="end-showcase-rays" aria-hidden="true" />
        <span className="end-showcase-glow" aria-hidden="true" />

        {/* Qahramon, lenta va medal birga yengil suzadi (CSS), kirish animatsiyasi — har birida */}
        <div className="end-showcase-stack">
          <motion.div
            className="end-showcase-hero"
            initial={{ scale: 0.35, y: 50, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 180, damping: 12, delay: HERO_DELAY }}
          >
            <img src={avatarImageSrc(profilePic || DEFAULT_AVATAR, { portrait: true })} alt="" />
          </motion.div>

          {rank > 0 && (
            <>
              <motion.div
                className="end-showcase-ribbon"
                initial={{ scaleX: 0.1, opacity: 0 }}
                animate={{ scaleX: 1, opacity: 1 }}
                transition={{ duration: 0.45, ease: [0.2, 0.9, 0.3, 1.15], delay: RIBBON_DELAY }}
              >
                <Ribbon />
              </motion.div>
              <motion.div
                className="end-showcase-medal"
                initial={{ scale: 0, rotate: -50 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 11, delay: MEDAL_DELAY }}
              >
                <Medal />
                <span
                  className={`end-showcase-rank ${String(rank).length > 2 ? "is-long" : ""}`}
                  aria-hidden="true"
                >
                  {rank}
                </span>
              </motion.div>
            </>
          )}
        </div>
      </div>

      <p className="end-showcase-points">
        <span aria-hidden="true">• {formatPoints(points)} ball •</span>
        <span className="sr-only">
          {rank ? `${rank}-o'rin, ` : ""}
          {formatPoints(score)} ball
        </span>
      </p>
      <motion.p
        className="end-showcase-message"
        initial={{ y: 10, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.35, delay: (POINTS_DELAY_MS + COUNT_UP_MS * 0.6) / 1000 }}
      >
        {message}
      </motion.p>
      {rank > 0 && totalPlayers > 1 && (
        <p className="end-showcase-sub">
          {totalPlayers} ta ishtirokchi orasida {rank}-o'rin
        </p>
      )}
    </section>
  );
}
