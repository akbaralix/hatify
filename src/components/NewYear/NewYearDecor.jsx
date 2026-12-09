import { useEffect, useId, useState } from "react";
import { TbSnowflake, TbSnowflakeOff } from "react-icons/tb";
import {
  NEW_YEAR_ACTIVE,
  getNewYearTarget,
  setSnowEnabled,
  useSnowEnabled,
} from "../../season/newYear.js";
import "./NewYear.css";

/* ------------------------------ Qorbobo qalpoqchasi ------------------------------ */

/**
 * Logoga qo'yiladigan qalpoqcha ("Hatify" — "hat"). Joylashuvi `variant`
 * orqali beriladi: "mascot" (kvadrat belgi) yoki "wordmark" (yozuvli logo).
 * Ota element `position: relative` bo'lishi kerak.
 */
export function SantaHat({ variant = "wordmark", className = "" }) {
  // Sahifada bir nechta qalpoqcha bo'lishi mumkin (ba'zilari display:none) —
  // gradient ID lari takrorlanmasligi kerak, aks holda rang yo'qolib qoladi
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!NEW_YEAR_ACTIVE) return null;
  const red = `ny-hat-red-${uid}`;
  const fur = `ny-hat-fur-${uid}`;
  const pom = `ny-hat-pom-${uid}`;
  return (
    <svg
      className={`ny-hat ny-hat--${variant} ${className}`.trim()}
      viewBox="0 0 64 56"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={red} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff6b6b" />
          <stop offset="0.55" stopColor="#e63946" />
          <stop offset="1" stopColor="#b3122a" />
        </linearGradient>
        <linearGradient id={fur} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#dfe7f1" />
        </linearGradient>
        <radialGradient id={pom} cx="0.38" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d5dfeb" />
        </radialGradient>
      </defs>

      {/* Qalpoq tanasi: uchi o'ng tomonga egilib tushgan */}
      <path
        d="M8 41 C9 25 19 11 34 8.5 C45 7 53 11 56.5 21 L51.5 24 C48.5 18.5 43.5 17.5 40.5 20.5 C43.5 27.5 48 34 54 41 Z"
        fill={`url(#${red})`}
      />
      {/* Yumshoq yaltiroq chiziq */}
      <path
        d="M16 34 C18 24 25 15.5 34 13"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.32"
        strokeWidth="2.6"
        strokeLinecap="round"
      />

      {/* Momiq chekka */}
      <rect x="3" y="37" width="56" height="13" rx="6.5" fill={`url(#${fur})`} />
      <g fill="#ffffff">
        <circle cx="9" cy="39.5" r="4.2" />
        <circle cx="19" cy="38.6" r="4.6" />
        <circle cx="30" cy="38.4" r="4.6" />
        <circle cx="41" cy="38.6" r="4.6" />
        <circle cx="52" cy="39.5" r="4.2" />
      </g>

      {/* Popuk */}
      <circle cx="55" cy="23.5" r="6.6" fill={`url(#${pom})`} />
    </svg>
  );
}

/* ------------------------------ Gulchambar ------------------------------ */

const GARLAND_SEGMENTS = 44; // 64px × 44 — eng keng ekranlarni ham qoplaydi

/**
 * Sticky header'ning pastki chetiga osiladigan chiroqlar qatori.
 * Ota element positioned (sticky/relative) bo'lishi kerak.
 */
export function Garland({ className = "" }) {
  if (!NEW_YEAR_ACTIVE) return null;
  return (
    <div className={`ny-garland ${className}`.trim()} aria-hidden="true">
      {Array.from({ length: GARLAND_SEGMENTS }, (_, i) => (
        <svg key={i} className="ny-garland-seg" viewBox="0 0 64 30" focusable="false">
          <path className="ny-garland-wire" d="M0 1.5 Q32 13 64 1.5" />
          <rect className="ny-garland-socket" x="29" y="6.2" width="6" height="4.6" rx="1.4" />
          <g className="ny-garland-bulb">
            <ellipse cx="32" cy="16.6" rx="4.6" ry="6.6" />
            <ellipse className="ny-garland-shine" cx="30.4" cy="14.2" rx="1.3" ry="2.2" />
          </g>
        </svg>
      ))}
    </div>
  );
}

/* ------------------------------ Qor tugmasi ------------------------------ */

/** plain — fonsiz ixcham ikonka (navbar sarlavhasidagi tugmalar uslubida). */
export function SnowToggle({ className = "", plain = false }) {
  const enabled = useSnowEnabled();
  if (!NEW_YEAR_ACTIVE) return null;
  const label = enabled ? "Qor yog'ishini o'chirish" : "Qor yog'ishini yoqish";
  return (
    <button
      type="button"
      className={`${plain ? "" : "theme-toggle-icon "}ny-snow-toggle ${enabled ? "is-on" : ""} ${className}`.trim()}
      onClick={() => setSnowEnabled(!enabled)}
      aria-pressed={enabled}
      aria-label={label}
      title={label}
    >
      {enabled ? <TbSnowflake aria-hidden="true" /> : <TbSnowflakeOff aria-hidden="true" />}
    </button>
  );
}

/* ------------------------------ Yangi yil sanog'i ------------------------------ */

function pad2(n) {
  return String(n).padStart(2, "0");
}

function getRemaining(target) {
  const ms = Math.max(0, target.getTime() - Date.now());
  const totalSec = Math.floor(ms / 1000);
  return {
    done: ms === 0,
    days: Math.floor(totalSec / 86400),
    hours: Math.floor((totalSec % 86400) / 3600),
    minutes: Math.floor((totalSec % 3600) / 60),
    seconds: totalSec % 60,
  };
}

/** Yangi yilgacha qolgan vaqt (har soniyada yangilanadi). */
export function useNewYearCountdown() {
  const [{ year, date }] = useState(() => getNewYearTarget());
  const [remaining, setRemaining] = useState(() => getRemaining(date));

  useEffect(() => {
    if (!NEW_YEAR_ACTIVE || remaining.done) return undefined;
    const id = setInterval(() => {
      const next = getRemaining(date);
      setRemaining(next);
      if (next.done) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [date, remaining.done]);

  return { year, ...remaining, pad2 };
}
