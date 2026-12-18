import { memo, useState, useEffect, useRef, useCallback } from "react";
import { FaTimes, FaSmile } from "react-icons/fa";
import "./LiveReactions.css";

// server/config/constants.js dagi ALLOWED_REACTIONS bilan bir xil bo'lishi kerak
const REACTION_EMOJIS = ["❤️", "🔥", "👍", "👏", "😂", "🎉", "😮", "🚀", "👀"];
const FLUSH_INTERVAL_MS = 130;
const REACTION_DURATION_SEC = 2.3;
const REACTION_DURATION_MS = REACTION_DURATION_SEC * 1000;
const MAX_QUEUE_BUFFER = 32;
const CLEANUP_INTERVAL_MS = 350;
// Spamdan himoya: SPAM_WINDOW_MS ichida SPAM_CLICK_LIMIT ta bosish — COOLDOWN_SEC soniya kutish
const SPAM_WINDOW_MS = 5000;
const SPAM_CLICK_LIMIT = 3;
const COOLDOWN_SEC = 10;

function getMaxVisibleReactions() {
  if (typeof window !== "undefined" && window.innerWidth <= 640) {
    return 10;
  }
  return 16;
}

const FloatingReactionItem = memo(function FloatingReactionItem({ item }) {
  return (
    <div
      className="floating-reaction-item"
      style={{
        left: `${item.left}%`,
        animationDuration: `${REACTION_DURATION_SEC}s`,
      }}
    >
      <span
        className="floating-reaction-emoji"
        style={{
          fontSize: `${item.size}px`,
          transform: `rotate(${item.rotate}deg)`,
        }}
      >
        {item.emoji}
      </span>
      {item.name && <span className="floating-reaction-name">{item.name}</span>}
    </div>
  );
});

export default function LiveReactions({
  socket,
  sessionId,
  senderName = "O'yinchi",
  showTrigger = true,
  enabled = true,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [floatingList, setFloatingList] = useState([]);

  // Cooldown va takrorlanmas ID uchun ref'lar
  const [cooldownTime, setCooldownTime] = useState(0);
  const clickTimestampsRef = useRef([]);
  const counterRef = useRef(0);
  const enabledRef = useRef(enabled);
  const pendingQueueRef = useRef([]);
  const flushTimerRef = useRef(null);
  const pickerRef = useRef(null);

  const flushPendingReactions = useCallback(() => {
    flushTimerRef.current = null;
    if (!enabledRef.current) {
      pendingQueueRef.current = [];
      return;
    }

    const queued = pendingQueueRef.current;
    if (!queued || queued.length === 0) return;

    const maxVisible = getMaxVisibleReactions();
    const selected =
      queued.length > maxVisible ? queued.slice(-maxVisible) : queued.slice();
    pendingQueueRef.current = [];

    const now = Date.now();
    const newItems = selected.map((raw) => {
      counterRef.current += 1;
      const id =
        raw.id ||
        `${now}_${Math.random().toString(36).substring(2, 7)}_${counterRef.current}`;

      return {
        id,
        emoji: raw.emoji,
        name: raw.name || "",
        left: Math.floor(Math.random() * 68) + 16,
        rotate: Math.floor(Math.random() * 24) - 12,
        size: Math.floor(Math.random() * 10) + 38,
        expiresAt: now + REACTION_DURATION_MS,
      };
    });

    setFloatingList((prev) => {
      const alive = prev.filter((item) => item.expiresAt > now);
      return [...alive, ...newItems].slice(-maxVisible);
    });
  }, []);

  useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) {
      pendingQueueRef.current = [];
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      const resetTimer = setTimeout(() => {
        setIsOpen(false);
        setFloatingList([]);
      }, 0);
      return () => clearTimeout(resetTimer);
    }
  }, [enabled]);

  useEffect(() => {
    if (!socket) return;

    const enqueueReactions = (items) => {
      if (!enabledRef.current || !Array.isArray(items) || items.length === 0) {
        return;
      }

      const valid = [];
      for (const data of items) {
        if (data && typeof data.emoji === "string" && data.emoji.trim()) {
          valid.push({
            id: data.id,
            emoji: data.emoji,
            name: data.name || "",
          });
        }
      }
      if (valid.length === 0) return;

      const combined = [...pendingQueueRef.current, ...valid];
      pendingQueueRef.current =
        combined.length > MAX_QUEUE_BUFFER
          ? combined.slice(-MAX_QUEUE_BUFFER)
          : combined;

      if (!flushTimerRef.current) {
        flushTimerRef.current = setTimeout(
          flushPendingReactions,
          FLUSH_INTERVAL_MS,
        );
      }
    };

    const handleBatchReactions = (payload) => {
      const list = Array.isArray(payload) ? payload : payload?.reactions;
      enqueueReactions(list);
    };

    socket.on("receive_reactions_batch", handleBatchReactions);

    return () => {
      socket.off("receive_reactions_batch", handleBatchReactions);
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      pendingQueueRef.current = [];
    };
  }, [socket, flushPendingReactions]);

  // Barcha suzayotgan reaksiyalar uchun yagona yengil tozalash taymeri
  const hasFloating = floatingList.length > 0;
  useEffect(() => {
    if (!hasFloating) return;
    const cleanupTimer = setInterval(() => {
      const now = Date.now();
      setFloatingList((prev) => {
        const next = prev.filter((item) => item.expiresAt > now);
        return next.length === prev.length ? prev : next;
      });
    }, CLEANUP_INTERVAL_MS);
    return () => clearInterval(cleanupTimer);
  }, [hasFloating]);

  // Cooldown taymerini boshqarish
  useEffect(() => {
    if (cooldownTime <= 0) return;
    const timer = setInterval(() => {
      setCooldownTime((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownTime]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const handleSend = (emoji) => {
    if (!enabled || !socket || !sessionId || cooldownTime > 0) return;

    const now = Date.now();
    const recentClicks = clickTimestampsRef.current.filter(
      (timestamp) => now - timestamp < SPAM_WINDOW_MS,
    );

    recentClicks.push(now);
    clickTimestampsRef.current = recentClicks;

    if (recentClicks.length >= SPAM_CLICK_LIMIT) {
      setCooldownTime(COOLDOWN_SEC);
      setIsOpen(false);
      clickTimestampsRef.current = [];
      return;
    }

    socket.emit("send_reaction", {
      emoji,
      sessionId,
      name: senderName,
    });
    setIsOpen(false);
  };

  if (!enabled) {
    return null;
  }

  return (
    <>
      {floatingList.length > 0 && (
        <div className="floating-reactions-overlay" aria-hidden="true">
          {floatingList.map((item) => (
            <FloatingReactionItem key={item.id} item={item} />
          ))}
        </div>
      )}

      {showTrigger && (
        <div className="live-reaction-controls" ref={pickerRef}>
          {isOpen && (
            <div className="live-reaction-picker">
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="reaction-emoji-btn"
                  onClick={() => handleSend(emoji)}
                  title={`${emoji} yuborish`}
                >
                  {emoji}
                </button>
              ))}
              <button
                type="button"
                className="reaction-close-btn"
                onClick={() => setIsOpen(false)}
                title="Yopish"
              >
                <FaTimes />
              </button>
            </div>
          )}

          <button
            type="button"
            className={`live-reaction-trigger-btn ${isOpen ? "active" : ""} ${
              cooldownTime > 0 ? "cooldown" : ""
            }`}
            onClick={() => {
              if (cooldownTime > 0) return;
              setIsOpen((prev) => !prev);
            }}
            title={
              cooldownTime > 0
                ? `Juda tez bosmang! Qolgan vaqt: ${cooldownTime}s`
                : "Reaksiya bildirish"
            }
            disabled={cooldownTime > 0}
            aria-label={isOpen ? "Reaksiyalarni yopish" : "Reaksiya bildirish"}
            aria-expanded={isOpen}
          >
            {cooldownTime > 0 ? (
              <span className="live-reaction-cooldown">{cooldownTime}s</span>
            ) : isOpen ? (
              <FaTimes />
            ) : (
              <FaSmile />
            )}
          </button>
        </div>
      )}
    </>
  );
}
