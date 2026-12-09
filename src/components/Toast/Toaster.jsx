import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { TbBell, TbCheck, TbExclamationMark, TbInfoSmall, TbX } from "react-icons/tb";
import { getToasts, subscribeToasts, toast } from "./toast.js";
import "./Toast.css";

const ICONS = {
  success: TbCheck,
  error: TbX,
  warning: TbExclamationMark,
  info: TbInfoSmall,
  default: TbBell,
};

const SWIPE_DISMISS_PX = 70;
const RING_RADIUS = 10;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function ToastItem({ item }) {
  const { id, type, message, duration, version, leaving } = item;
  const Icon = ICONS[type] || ICONS.default;

  const [paused, setPaused] = useState(false);
  const [dragX, setDragX] = useState(0);
  const remainingRef = useRef(duration);
  const seenVersionRef = useRef(version);
  const dragStartRef = useRef(null);

  // Avtomatik yopilish: sichqoncha ustida turganda yoki surilayotganda to'xtaydi
  useEffect(() => {
    if (seenVersionRef.current !== version) {
      seenVersionRef.current = version;
      remainingRef.current = duration;
    }
    if (!duration || paused || leaving) return undefined;

    const startedAt = Date.now();
    const timer = setTimeout(() => toast.dismiss(id), Math.max(0, remainingRef.current));
    return () => {
      clearTimeout(timer);
      remainingRef.current -= Date.now() - startedAt;
    };
  }, [id, duration, paused, leaving, version]);

  // Telefonda chapga/o'ngga surib yopish
  const onPointerDown = (e) => {
    if (e.pointerType !== "touch") return;
    dragStartRef.current = e.clientX;
    setPaused(true);
  };
  const onPointerMove = (e) => {
    if (dragStartRef.current == null) return;
    setDragX(e.clientX - dragStartRef.current);
  };
  const endDrag = () => {
    if (dragStartRef.current == null) return;
    dragStartRef.current = null;
    if (Math.abs(dragX) > SWIPE_DISMISS_PX) {
      toast.dismiss(id);
    } else {
      setDragX(0);
      setPaused(false);
    }
  };

  const isUrgent = type === "error" || type === "warning";

  return (
    <div
      className={`tg-toast tg-toast--${type} ${leaving ? "is-leaving" : ""} ${dragX ? "is-dragging" : ""}`}
      role={isUrgent ? "alert" : "status"}
      aria-live={isUrgent ? "assertive" : "polite"}
      style={
        dragX
          ? { transform: `translateX(${dragX}px)`, opacity: Math.max(0.2, 1 - Math.abs(dragX) / 220) }
          : undefined
      }
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClick={() => {
        if (!dragX) toast.dismiss(id);
      }}
    >
      <span className="tg-toast-icon" aria-hidden="true">
        <Icon />
      </span>

      <div className="tg-toast-message">{message}</div>

      <button
        type="button"
        className="tg-toast-close no-glass"
        aria-label="Yopish"
        onClick={(e) => {
          e.stopPropagation();
          toast.dismiss(id);
        }}
      >
        {duration ? (
          <svg className="tg-toast-ring" viewBox="0 0 24 24" aria-hidden="true">
            <circle className="tg-toast-ring-track" cx="12" cy="12" r={RING_RADIUS} />
            <circle
              key={version}
              className={`tg-toast-ring-progress ${paused ? "is-paused" : ""}`}
              cx="12"
              cy="12"
              r={RING_RADIUS}
              style={{
                strokeDasharray: RING_LENGTH,
                "--tg-ring-length": RING_LENGTH,
                animationDuration: `${duration}ms`,
              }}
            />
          </svg>
        ) : null}
        <TbX className="tg-toast-close-x" />
      </button>
    </div>
  );
}

/** Ilova bo'ylab yagona toast konteyneri (yuqori markazda, Telegram kabi). */
function Toaster() {
  const items = useSyncExternalStore(subscribeToasts, getToasts, getToasts);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="tg-toaster" aria-label="Bildirishnomalar">
      {items.map((item) => (
        <ToastItem key={item.id} item={item} />
      ))}
    </div>,
    document.body,
  );
}

export default Toaster;
