import {
  useEffect,
  useRef,
  forwardRef,
  useImperativeHandle,
  useCallback,
} from "react";
import { sfx } from "../../../utils/soundEffects.js";
import { WHEEL_COLORS } from "./barabanUtils.js";
import { prefersReducedMotion } from "../../../utils/motion.js";
import { useTheme } from "../../../theme/theme.js";

/** Yuqoridagi ko'rsatkich; `kickAngle` — sektor almashganda biroz silkinishi. */
function drawPointer(ctx, cx, cy, radius, kickAngle = 0) {
  const pivotY = cy - radius - 8;
  const pointerLen = 28;
  const pointerHalfW = 12;

  ctx.save();
  ctx.translate(cx, pivotY);
  ctx.rotate(kickAngle);

  // Subtle drop shadow
  ctx.shadowColor = "rgba(15, 23, 42, 0.28)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;

  // Pointer body
  ctx.beginPath();
  ctx.moveTo(0, pointerLen);
  ctx.lineTo(-pointerHalfW, 2);
  ctx.quadraticCurveTo(0, -6, pointerHalfW, 2);
  ctx.closePath();

  const pointerGrad = ctx.createLinearGradient(0, -4, 0, pointerLen);
  pointerGrad.addColorStop(0, "#EF4444");
  pointerGrad.addColorStop(1, "#B91C1C");
  ctx.fillStyle = pointerGrad;
  ctx.fill();

  ctx.shadowColor = "transparent";
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#FFFFFF";
  ctx.stroke();

  // Metallic pivot pin
  ctx.beginPath();
  ctx.arc(0, 4, 4.5, 0, 2 * Math.PI);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#991B1B";
  ctx.stroke();

  ctx.restore();
}

/** Ismlar hali qo'shilmagan holatdagi bezakli bo'sh g'ildirak. */
function drawEmptyWheel(ctx, cx, cy, radius) {
  // Ranglar mavzudan olinadi: qorong'i rejimda oq doira ko'zni qamashtirmasin
  const theme = getComputedStyle(document.documentElement);
  const color = (token) => theme.getPropertyValue(token).trim();

  // Decorative empty wheel state
  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.08)";
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color("--bg-subtle");
  ctx.fill();
  ctx.restore();

  // Subtle dashed inner ring
  ctx.beginPath();
  ctx.setLineDash([6, 6]);
  ctx.arc(cx, cy, radius - 16, 0, 2 * Math.PI);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = color("--border-color");
  ctx.stroke();
  ctx.setLineDash([]);

  // Outer rim
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.lineWidth = 8;
  ctx.strokeStyle = color("--border-color");
  ctx.stroke();

  // Center hub
  ctx.beginPath();
  ctx.arc(cx, cy, 28, 0, 2 * Math.PI);
  ctx.fillStyle = color("--bg-card");
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = color("--border-color");
  ctx.stroke();

  ctx.fillStyle = color("--text-secondary");
  ctx.font = '500 14px Poppins, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("Ismlar qo‘shing", cx, cy + 56);
}

/** Rangli sektorlar va ularning radial yozuvlari. */
function drawSlices(ctx, { cx, cy, radius, items, rotation }) {
  const count = items.length;
  // Outer ambient shadow under wheel
  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.16)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 7, 0, 2 * Math.PI);
  ctx.fillStyle = "#1E293B";
  ctx.fill();
  ctx.restore();

  const sliceAngle = (2 * Math.PI) / count;

  // Slices
  for (let i = 0; i < count; i += 1) {
    const startAngle = rotation + i * sliceAngle;
    const endAngle = startAngle + sliceAngle;
    const baseColor = WHEEL_COLORS[i % WHEEL_COLORS.length];

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, startAngle, endAngle);
    ctx.closePath();
    ctx.fillStyle = baseColor;
    ctx.fill();

    // Subtle radial lighting overlay for studio depth
    const sheen = ctx.createRadialGradient(cx, cy, 24, cx, cy, radius);
    sheen.addColorStop(0, "rgba(255, 255, 255, 0.16)");
    sheen.addColorStop(0.65, "rgba(255, 255, 255, 0)");
    sheen.addColorStop(1, "rgba(15, 23, 42, 0.14)");
    ctx.fillStyle = sheen;
    ctx.fill();

    // Crisp slice divider
    ctx.lineWidth = count > 24 ? 1.2 : 2;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.stroke();

    // Radial label
    const midAngle = startAngle + sliceAngle / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(midAngle);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    const fontSize =
      count > 24 ? 10.5 : count > 16 ? 12 : count > 10 ? 13.5 : 15;
    ctx.font = `600 ${fontSize}px Poppins, sans-serif`;

    const rawText =
      typeof items[i] === "object" ? items[i].name : String(items[i]);
    let text = rawText;
    const maxTextWidth = radius - 52;
    while (ctx.measureText(text).width > maxTextWidth && text.length > 3) {
      text = `${text.slice(0, -2)}…`;
    }

    ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(text, radius - 22, 0);
    ctx.restore();
  }
}

/** Tashqi hoshiya va sektor chegaralaridagi qoziqchalar. */
function drawRim(ctx, { cx, cy, radius, count, rotation }) {
  const sliceAngle = (2 * Math.PI) / count;
  // Outer metallic slate bezel
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 4, 0, 2 * Math.PI);
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#1E293B";
  ctx.stroke();

  // Inner bright rim accent
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
  ctx.stroke();

  // Perimeter pegs on slice boundaries (classic prize wheel craftsmanship)
  for (let i = 0; i < count; i += 1) {
    const pegAngle = rotation + i * sliceAngle;
    const pegX = cx + Math.cos(pegAngle) * (radius + 4);
    const pegY = cy + Math.sin(pegAngle) * (radius + 4);
    ctx.beginPath();
    ctx.arc(pegX, pegY, count > 24 ? 2.2 : 3, 0, 2 * Math.PI);
    ctx.fillStyle = "#F8FAFC";
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#475569";
    ctx.stroke();
  }
}

/** Markaziy tugma (bosilganda aylantiradi). */
function drawHub(ctx, cx, cy, label) {
  // Center Hub Cap
  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.22)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 36, 0, 2 * Math.PI);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, 36, 0, 2 * Math.PI);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#E2E8F0";
  ctx.stroke();

  const hubGrad = ctx.createLinearGradient(cx - 28, cy - 28, cx + 28, cy + 28);
  hubGrad.addColorStop(0, "#6161FF");
  hubGrad.addColorStop(1, "#5555DF");
  ctx.beginPath();
  ctx.arc(cx, cy, 28, 0, 2 * Math.PI);
  ctx.fillStyle = hubGrad;
  ctx.fill();

  // Center hub text
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '700 9.5px Poppins, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, cx, cy + 0.5);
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
  const canvasRef = useRef(null);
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

  const drawWheel = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const backingSize = Math.round(size * dpr);
    if (canvas.width !== backingSize || canvas.height !== backingSize) {
      canvas.width = backingSize;
      canvas.height = backingSize;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2 + 4; // small top headroom for pointer
    const radius = size / 2 - 24;

    const count = items.length;
    if (count === 0) {
      drawEmptyWheel(ctx, cx, cy, radius);
      ctx.restore();
      return;
    }

    const rotation = rotationRef.current;
    drawSlices(ctx, { cx, cy, radius, items, rotation });
    drawRim(ctx, { cx, cy, radius, count, rotation });
    drawHub(ctx, cx, cy, count >= 2 && !disabled ? "AYLANTIR" : "HATIFY");
    drawPointer(ctx, cx, cy, radius, pointerKickRef.current);

    ctx.restore();
  }, [items, size, disabled]);

  // `isDark`: bo'sh g'ildirak ranglari mavzuga bog'liq, almashganda qayta chiziladi
  useEffect(() => {
    drawWheel();
  }, [drawWheel, isDark]);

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

      drawWheel();

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(animate);
      } else {
        animFrameRef.current = null;
        pointerKickRef.current = 0;
        isSpinningRef.current = false;
        drawWheel();
        const winnerIndex = getWinnerIndex(currentRot);
        const winner = items[winnerIndex];
        if (onSpinEnd) {
          onSpinEnd(winner, winnerIndex);
        }
      }
    };

    animFrameRef.current = requestAnimationFrame(animate);
  }, [disabled, items, onSpinStart, onSpinEnd, drawWheel, getWinnerIndex]);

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
