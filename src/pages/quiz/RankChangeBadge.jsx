import { motion } from "framer-motion";
import { ArrowDown, ArrowUp } from "lucide-react";

/**
 * Yetakchilar jadvalida o'rin o'zgarishi: ko'tarilgan bo'lsa yashil ↑,
 * tushgan bo'lsa qizil ↓ (yonida necha o'rin). Joyida qolsa hech narsa ko'rsatilmaydi.
 */
function RankChangeBadge({ change, delay = 0 }) {
  if (!change) return null;
  const isUp = change > 0;
  const Icon = isUp ? ArrowUp : ArrowDown;
  const places = Math.abs(change);

  return (
    <motion.span
      className={`rank-change-badge ${isUp ? "is-up" : "is-down"}`}
      initial={{ opacity: 0, y: isUp ? 10 : -10, scale: 0.6 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay, type: "spring", stiffness: 420, damping: 18 }}
      title={isUp ? `${places} o'rin ko'tarildi` : `${places} o'rin tushdi`}
      aria-label={isUp ? `${places} o'rin ko'tarildi` : `${places} o'rin tushdi`}
    >
      <Icon size={14} strokeWidth={3} aria-hidden="true" />
      {places}
    </motion.span>
  );
}

export default RankChangeBadge;
