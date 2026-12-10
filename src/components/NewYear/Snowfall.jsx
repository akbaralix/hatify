import { useEffect, useRef } from "react";
import { useTheme } from "../../theme/theme.js";
import "./NewYear.css";

const MAX_DPR = 2;
const AREA_PER_FLAKE = 13000; // px² — qor siyrak bo'lishi uchun
const MAX_FLAKES = 150;
const MIN_FLAKES = 18;
const CRYSTAL_RATIO = 0.25; // katta, aylanib tushadigan qor parchalari ulushi

function random(min, max) {
  return min + Math.random() * (max - min);
}

function createFlake(width, height, spawnAbove = false) {
  const isCrystal = Math.random() < CRYSTAL_RATIO;
  const radius = isCrystal ? random(4.5, 7.5) : random(1, 3);
  return {
    x: random(0, width),
    y: spawnAbove ? random(-height * 0.2, -10) : random(0, height),
    radius,
    isCrystal,
    // Katta parchalar biroz tezroq tushadi — chuqurlik hissi uchun
    speed: random(14, 26) + radius * 5,
    swayAmp: random(8, 26),
    swayFreq: random(0.25, 0.7),
    phase: random(0, Math.PI * 2),
    rotation: random(0, Math.PI * 2),
    spin: random(-0.6, 0.6),
    opacity: isCrystal ? random(0.55, 0.85) : random(0.35, 0.9),
  };
}

function drawCrystal(ctx, flake, color) {
  const r = flake.radius;
  ctx.save();
  ctx.translate(flake.drawX, flake.y);
  ctx.rotate(flake.rotation);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, r / 5);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    ctx.rotate(Math.PI / 3);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    // Har bir "shox"dagi kichik novdalar
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(r * 0.28, -r * 0.78);
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(-r * 0.28, -r * 0.78);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Yengil qor yog'ishi (canvas). Sahifa ustida, bosishlarga xalaqit bermaydi.
 * tone: "auto" — mavzuga qarab (yorug' fonda ko'kimtir, qorong'ida oq);
 *       "night" — doim oq (to'q fonli ekranlar uchun).
 */
function Snowfall({ tone = "auto", density = 1, className = "" }) {
  const canvasRef = useRef(null);
  const { isDark } = useTheme();
  const rgb = tone === "night" || isDark ? "255, 255, 255" : "126, 160, 220";

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx) return undefined;

    let width = 0;
    let height = 0;
    let flakes = [];
    let rafId = 0;
    let lastTs = 0;
    let elapsed = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const target = Math.round(
        Math.min(
          MAX_FLAKES,
          Math.max(MIN_FLAKES, (width * height) / AREA_PER_FLAKE),
        ) * density,
      );
      if (flakes.length > target) flakes.length = target;
      while (flakes.length < target) flakes.push(createFlake(width, height));
    };

    const frame = (ts) => {
      // Kadrlar orasidagi vaqt — har qanday ekran chastotasida bir xil tezlik
      const dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0;
      lastTs = ts;
      elapsed += dt;

      ctx.clearRect(0, 0, width, height);
      for (const flake of flakes) {
        flake.y += flake.speed * dt;
        flake.rotation += flake.spin * dt;
        flake.drawX =
          flake.x +
          Math.sin(elapsed * flake.swayFreq + flake.phase) * flake.swayAmp;

        if (flake.y - flake.radius > height) {
          Object.assign(flake, createFlake(width, height, true));
          flake.drawX = flake.x;
        }

        const color = `rgba(${rgb}, ${flake.opacity})`;
        if (flake.isCrystal) {
          drawCrystal(ctx, flake, color);
        } else {
          ctx.beginPath();
          ctx.fillStyle = color;
          ctx.arc(flake.drawX, flake.y, flake.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      rafId = requestAnimationFrame(frame);
    };

    resize();
    rafId = requestAnimationFrame(frame);

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    // Yashirin tabda kadr vaqti to'planib qolmasligi uchun
    const handleVisibility = () => {
      lastTs = 0;
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [rgb, density]);

  return (
    <canvas
      ref={canvasRef}
      className={`ny-snowfall ${className}`.trim()}
      aria-hidden="true"
    />
  );
}

export default Snowfall;
