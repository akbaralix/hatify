import { STREAK_BADGE_MIN } from "./liveGameShared.js";

/** Ketma-ket to'g'ri javoblar seriyasi ("🔥 N"); seriya qisqa bo'lsa hech narsa ko'rsatmaydi. */
export default function StreakBadge({ streak }) {
  if (!(streak >= STREAK_BADGE_MIN)) return null;
  return (
    <span
      className="player-streak-fire"
      title={`${streak} ta ketma-ket to'g'ri javob!`}
    >
      🔥 {streak}
    </span>
  );
}
