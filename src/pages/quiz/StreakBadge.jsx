import { STREAK_BADGE_MIN } from "./liveGameShared.js";
import "./StreakBadge.css";

/** Ketma-ket to'g'ri javoblar seriyasi (yonayotgan olov va son); seriya qisqa bo'lsa hech narsa ko'rsatmaydi. */
export default function StreakBadge({ streak }) {
  if (!(streak >= STREAK_BADGE_MIN)) return null;
  return (
    <span
      className="player-streak-fire"
      style={{ "--fire-delay": `${-(streak % 7) * 0.31}s` }}
      title={`${streak} ta ketma-ket to'g'ri javob!`}
    >
      <svg className="streak-flame" viewBox="0 0 24 29" aria-hidden="true">
        <path
          className="streak-flame__outer"
          d="M12.6 1c.6 4.6 7.9 8.4 7.9 16.4a8.5 9.1 0 0 1-17 .3c0-3.7 1.9-6 3.1-9 1.5.9 2.3 2.2 2.6 3.8C11.5 9.6 13 5.8 12.6 1Z"
        />
        <path
          className="streak-flame__mid"
          d="M12.7 10c.4 3 4.3 4.7 4.3 9.2a5 5.5 0 0 1-10 .1c0-2.2 1-3.5 1.8-5.1.9.6 1.3 1.3 1.5 2.2 1.5-1.7 2.5-3.8 2.4-6.4Z"
        />
        <path
          className="streak-flame__core"
          d="M12 17.5c.6 1.6 2.3 2.5 2.3 4.5a2.3 2.6 0 0 1-4.6 0c0-1.8 1.7-2.7 2.3-4.5Z"
        />
        <circle className="streak-flame__spark" cx="6" cy="6" r="1.1" />
        <circle className="streak-flame__spark" cx="18.5" cy="5" r=".9" />
      </svg>
      {streak}
    </span>
  );
}
