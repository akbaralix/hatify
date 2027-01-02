import {
  useEffect,
  useRef,
  useState,
  forwardRef,
  useImperativeHandle,
  useCallback,
} from "react";
import { sfx } from "../../../utils/soundEffects.js";
import { getSliceColor } from "./barabanUtils.js";
import { prefersReducedMotion } from "../../../utils/motion.js";
import { useTheme } from "../../../theme/theme.js";

// O'lchamlar g'ildirakning ekrandagi haqiqiy kengligidan olinadi: telefonda yozuv maydalashmaydi
const SHADOW_SPACE = 20;
const BULB_COUNT = 24;
const BULB_BLINK_MS = 420;
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

function getGeometry(size) {
  const outer = size / 2 - SHADOW_SPACE;
  const rim = clamp(outer * 0.085, 13, 24);
  const radius = outer - rim;
  return { cx: size / 2, cy: size / 2, outer, rim, radius, hub: clamp(radius * 0.19, 34, 52) };
}

function fillCircle(ctx, x, y, r, fill) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Muqovadagi barabanniki kabi oltin gradient. */
function goldGradient(ctx, x, y, r) {
  const gold = ctx.createLinearGradient(x, y - r, x, y + r);
  gold.addColorStop(0, "#ffd75a");
  gold.addColorStop(0.5, "#fbb92e");
  gold.addColorStop(1, "#e98c00");
  return gold;
}

/** Yuqoridagi ko'rsatkich; `kickAngle` — sektor almashganda biroz silkinishi. */
function drawPointer(ctx, { cx, cy, outer, rim }, kickAngle = 0) {
  const length = rim * 2.3;
  const halfWidth = rim * 0.9;

  ctx.save();
  ctx.translate(cx, cy - outer - rim * 0.25);
  ctx.rotate(kickAngle);

  ctx.beginPath();
  ctx.moveTo(0, length);
  ctx.lineTo(-halfWidth, rim * 0.35);
  ctx.quadraticCurveTo(-halfWidth, -rim * 0.35, 0, -rim * 0.35);
  ctx.quadraticCurveTo(halfWidth, -rim * 0.35, halfWidth, rim * 0.35);
  ctx.closePath();

  ctx.shadowColor = "rgba(20, 12, 60, 0.35)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.lineJoin = "round";
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  ctx.shadowColor = "transparent";

  const body = ctx.createLinearGradient(0, 0, 0, length);
  body.addColorStop(0, "#7d6bff");
  body.addColorStop(1, "#4330c4");
  ctx.fillStyle = body;
  ctx.fill();
  fillCircle(ctx, 0, rim * 0.5, rim * 0.24, "#ffffff");

  ctx.restore();
}

/** Ismlar hali qo'shilmagan holat: o'sha hoshiya, ichi bo'sh. */
function drawEmptyWheel(ctx, { cx, cy, radius }) {
  // Ranglar mavzudan olinadi: qorong'i rejimda oq doira ko'zni qamashtirmasin
  const theme = getComputedStyle(document.documentElement);
  const color = (token) => theme.getPropertyValue(token).trim();

  fillCircle(ctx, cx, cy, radius, color("--bg-subtle"));
  ctx.beginPath();
  ctx.setLineDash([6, 6]);
  ctx.arc(cx, cy, radius - 16, 0, 2 * Math.PI);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = color("--border-color");
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = color("--text-secondary");
  ctx.font = `500 ${clamp(radius * 0.09, 14, 18)}px Poppins, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("Ismlar qo‘shing", cx, cy + radius * 0.5);
}

/** Rangli sektorlar va ularning radial yozuvlari. */
function drawSlices(ctx, { cx, cy, radius, hub }, items, rotation) {
  const count = items.length;
  const sliceAngle = (2 * Math.PI) / count;

  for (let i = 0; i < count; i += 1) {
    const startAngle = rotation + i * sliceAngle;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, startAngle, startAngle + sliceAngle);
    ctx.closePath();
    ctx.fillStyle = getSliceColor(i, count);
    ctx.fill();
    if (count > 1) {
      ctx.lineWidth = count > 24 ? 1.2 : 2.5;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.stroke();
    }
  }

  // Yumshoq hajm: markaz yorug'roq, chet biroz to'qroq
  const sheen = ctx.createRadialGradient(cx, cy, hub, cx, cy, radius);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0.16)");
  sheen.addColorStop(0.7, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(1, "rgba(20, 12, 60, 0.16)");
  fillCircle(ctx, cx, cy, radius, sheen);

  // Yozuv sektor kengligiga sig'adigan eng katta o'lchamda
  const arcAtLabel = sliceAngle * radius * 0.7;
  const fontSize = clamp(Math.min(Math.max(radius * 0.085, 14), arcAtLabel * 0.62), 8, 24);
  const labelEnd = radius - Math.max(radius * 0.06, 12);
  const maxTextWidth = labelEnd - hub - 14;
  const setFont = (px) => {
    ctx.font = `600 ${px}px Poppins, sans-serif`;
  };
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  for (let i = 0; i < count; i += 1) {
    let text = typeof items[i] === "object" ? items[i].name : String(items[i]);
    // Uzun ism avval kichikroq yoziladi, shunda ham sig'masa qisqartiriladi
    setFont(fontSize);
    const fitRatio = maxTextWidth / ctx.measureText(text).width;
    if (fitRatio < 1) setFont(Math.max(fontSize * fitRatio, Math.min(fontSize, 11)));
    while (ctx.measureText(text).width > maxTextWidth && text.length > 3) {
      text = `${text.slice(0, -2)}…`;
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation + (i + 0.5) * sliceAngle);
    ctx.shadowColor = "rgba(20, 12, 60, 0.45)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(text, labelEnd, 0);
    ctx.restore();
  }
}

/** Oltin hoshiya va chiroqlar. `blinkStep` — aylanish paytida chiroqlar navbatma-navbat yonadi. */
function drawRim(ctx, { cx, cy, outer, rim }, blinkStep) {
  ctx.beginPath();
  ctx.arc(cx, cy, outer - rim / 2, 0, 2 * Math.PI);
  ctx.lineWidth = rim;
  ctx.strokeStyle = goldGradient(ctx, cx, cy, outer);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(160, 88, 0, 0.45)";
  ctx.beginPath();
  ctx.arc(cx, cy, outer - rim, 0, 2 * Math.PI);
  ctx.stroke();

  for (let i = 0; i < BULB_COUNT; i += 1) {
    const angle = ((i + 0.5) / BULB_COUNT) * 2 * Math.PI;
    const x = cx + Math.cos(angle) * (outer - rim / 2);
    const y = cy + Math.sin(angle) * (outer - rim / 2);
    const isLit = blinkStep === null || (i + blinkStep) % 2 === 0;
    fillCircle(ctx, x, y, rim * 0.27, "rgba(160, 88, 0, 0.45)");
    fillCircle(ctx, x, y, rim * 0.21, isLit ? "#fffbe0" : "#ffcf57");
  }
}

/** Markaziy tugma (bosilganda aylantiradi). */
function drawHub(ctx, { cx, cy, hub }, label) {
  ctx.save();
  ctx.shadowColor = "rgba(20, 12, 60, 0.35)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;
  fillCircle(ctx, cx, cy, hub, goldGradient(ctx, cx, cy, hub));
  ctx.restore();

  const inner = hub * 0.84;
  const body = ctx.createLinearGradient(cx, cy - inner, cx, cy + inner);
  body.addColorStop(0, "#7a7aff");
  body.addColorStop(1, "#4f4bdc");
  fillCircle(ctx, cx, cy, inner, body);

  ctx.fillStyle = "#ffffff";
  ctx.font = `500 ${hub * 0.33}px Poppins, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, cx, cy + 1);
}

const SpinWheel = forwardRef(function SpinWheel(
  {
    items = [],
    size = 380,
    onSpinStart,
    onSpinEnd,
    onCenterClick,
    disabled = false,
  },
  ref,
) {
  const wrapperRef = useRef(null);
  const canvasRef = useRef(null);
  const [renderSize, setRenderSize] = useState(size);
  const rotationRef = useRef(0);
  const pointerKickRef = useRef(0);
  const isSpinningRef = useRef(false);
  const animFrameRef = useRef(null);
  const { isDark } = useTheme();
  const lastTickSliceRef = useRef(-1);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      isSpinningRef.current = false;
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, []);

  // `size` — eng katta o'lcham; tor joyda g'ildirak haqiqiy kenglikda qayta chiziladi
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width > 0) setRenderSize(Math.min(width, size));
    });
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [size]);

  const drawWheel = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const backingSize = Math.round(renderSize * dpr);
    if (canvas.width !== backingSize || canvas.height !== backingSize) {
      canvas.width = backingSize;
      canvas.height = backingSize;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, renderSize, renderSize);

    const geometry = getGeometry(renderSize);
    const { cx, cy, outer } = geometry;
    const blinkStep =
      isSpinningRef.current && !prefersReducedMotion()
        ? Math.floor(performance.now() / BULB_BLINK_MS)
        : null;

    // G'ildirak ostidagi soya (SHADOW_SPACE ichiga to'liq sig'adi)
    ctx.save();
    ctx.shadowColor = "rgba(40, 20, 120, 0.28)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    fillCircle(ctx, cx, cy, outer - 1, "#e98c00");
    ctx.restore();

    if (items.length === 0) {
      drawEmptyWheel(ctx, geometry);
      drawRim(ctx, geometry, null);
    } else {
      drawSlices(ctx, geometry, items, rotationRef.current);
      drawRim(ctx, geometry, blinkStep);
      drawHub(ctx, geometry, items.length >= 2 ? "Aylantir" : "Hatify");
      drawPointer(ctx, geometry, pointerKickRef.current);
    }

    ctx.restore();
  }, [items, renderSize]);

  // Aylanish paytida oyna o'lchami o'zgarsa ham animatsiya eng so'nggi chizuvchini ishlatadi
  const drawWheelRef = useRef(drawWheel);

  // `isDark`: bo'sh g'ildirak ranglari mavzuga bog'liq, almashganda qayta chiziladi
  useEffect(() => {
    drawWheelRef.current = drawWheel;
    drawWheel();
  }, [drawWheel, isDark]);

  // Shrift kech yuklansa, yozuvlar o'z shriftida qayta chiziladi
  useEffect(() => {
    document.fonts?.ready.then(() => {
      if (isMountedRef.current) drawWheelRef.current();
    });
  }, []);

  const getWinnerIndex = useCallback(
    (rotation) => {
      const count = items.length;
      if (count === 0) return -1;
      const sliceAngle = (2 * Math.PI) / count;
      const pointerAngle = (3 * Math.PI) / 2;
      let relative = (pointerAngle - rotation) % (2 * Math.PI);
      if (relative < 0) relative += 2 * Math.PI;
      return Math.floor(relative / sliceAngle) % count;
    },
    [items.length],
  );

  const spin = useCallback(() => {
    if (disabled || isSpinningRef.current || items.length === 0) return;

    isSpinningRef.current = true;
    if (onSpinStart) onSpinStart();

    const reduceMotion = prefersReducedMotion();

    const startRotation = rotationRef.current;
    const extraSpins = (13 + Math.random() * 3) * 2 * Math.PI;
    const randomOffset = Math.random() * 2 * Math.PI;
    const targetDelta = extraSpins + randomOffset;
    const duration = 15000;
    const startTime = performance.now();

    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

    const animate = (now) => {
      if (!isMountedRef.current) return;
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = easeOutCubic(progress);

      const currentRot = startRotation + targetDelta * eased;
      rotationRef.current = currentRot;

      // Tick sound & subtle pointer deflection on slice change
      const currentIdx = getWinnerIndex(currentRot);
      if (currentIdx !== lastTickSliceRef.current) {
        lastTickSliceRef.current = currentIdx;
        if (!reduceMotion) {
          pointerKickRef.current = -0.22;
        }
        sfx.playTick(progress > 0.82);
      } else {
        pointerKickRef.current *= 0.84;
      }

      drawWheelRef.current();

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(animate);
      } else {
        animFrameRef.current = null;
        pointerKickRef.current = 0;
        isSpinningRef.current = false;
        drawWheelRef.current();
        const winnerIndex = getWinnerIndex(currentRot);
        const winner = items[winnerIndex];
        if (onSpinEnd) {
          onSpinEnd(winner, winnerIndex);
        }
      }
    };

    animFrameRef.current = requestAnimationFrame(animate);
  }, [disabled, items, onSpinStart, onSpinEnd, getWinnerIndex]);

  useImperativeHandle(
    ref,
    () => ({
      spin,
      isSpinning: () => isSpinningRef.current,
      getCurrentWinnerIndex: () => getWinnerIndex(rotationRef.current),
    }),
    [spin, getWinnerIndex],
  );

  const handleCanvasClick = () => {
    if (disabled || items.length < 2) return;
    if (onCenterClick) {
      onCenterClick();
    } else {
      spin();
    }
  };

  return (
    <div
      ref={wrapperRef}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        userSelect: "none",
        width: "100%",
        maxWidth: `${size}px`,
      }}
    >
      <canvas
        ref={canvasRef}
        onClick={handleCanvasClick}
        aria-label="Aylanuvchi baraban g'ildiragi"
        style={{
          display: "block",
          width: "100%",
          maxWidth: `${size}px`,
          height: "auto",
          aspectRatio: "1 / 1",
          cursor: !disabled && items.length >= 2 ? "pointer" : "default",
        }}
      />
    </div>
  );
});

export default SpinWheel;
