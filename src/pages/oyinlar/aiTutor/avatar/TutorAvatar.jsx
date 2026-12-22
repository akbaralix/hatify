import { useEffect, useId, useRef } from "react";
import { prefersReducedMotion } from "../../../../utils/motion.js";
import { createAvatarEngine } from "./avatarEngine.js";
import "./TutorAvatar.css";

/**
 * Hatify logosi — jonli virtual ustoz. Logo ko'rinishi (binafsha shisha plitka, oq maskot,
 * "loviya" ko'zlar) o'zgarmaydi; ustiga faqat jonli ko'z qisish, nigoh, mimika, bosh harakati
 * va ovozga sinxron og'iz qo'shiladi.
 *
 * @param {object} props
 * @param {"idle"|"speaking"|"listening"|"thinking"|"connecting"} props.activity
 * @param {"neutral"|"happy"|"supportive"|"curious"} props.mood
 * @param {() => AnalyserNode|null} [props.getAnalyser]  ustoz ovozi tahlilchisi (lab sinxroni)
 * @param {() => number} [props.getOutputLatency]  audio chiqish kechikishi, soniya
 * @param {() => number} [props.getMicLevel]  o'quvchi mikrofon darajasi 0..1
 * @param {"full"|"logo"} [props.face]  "logo" — og'izsiz, aynan logodagi ko'rinish
 * @param {string} [props.label]  ekran o'quvchilari uchun holat matni
 */

// Logo kadri: maskot (≈1420×1220 logo birligi) plitka markaziga joylashtiriladi
const LOGO_FRAME = "translate(124 140) scale(0.452)";
const BODY_PATH =
  "M300 460C360 460 410 530 465 580 510 560 560 380 610 300 640 250 670 220 705 220 780 220 880 320 1000 470 1040 500 1060 470 1065 420 1070 330 1080 285 1130 285 1300 290 1540 560 1540 880 1540 1220 1250 1440 845 1440 420 1440 120 1200 120 830 120 640 200 460 300 460Z";

export default function TutorAvatar({
  activity = "idle",
  mood = "neutral",
  getAnalyser,
  getOutputLatency,
  getMicLevel,
  face = "full",
  label,
  className = "",
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const root = useRef(null);
  const shadow = useRef(null);
  const eyeL = useRef(null);
  const eyeR = useRef(null);
  const cheekL = useRef(null);
  const cheekR = useRef(null);
  const mouthInner = useRef(null);
  const mouthClip = useRef(null);
  const mouthTeeth = useRef(null);
  const mouthTongue = useRef(null);
  const mouthLine = useRef(null);
  const voiceRing = useRef(null);
  const listenRing = useRef(null);
  const engineRef = useRef(null);
  const callbacks = useRef({});

  useEffect(() => {
    callbacks.current = { getAnalyser, getOutputLatency, getMicLevel };
  });

  useEffect(() => {
    const engine = createAvatarEngine(
      {
        root: root.current,
        shadow: shadow.current,
        eyeL: eyeL.current,
        eyeR: eyeR.current,
        cheekL: cheekL.current,
        cheekR: cheekR.current,
        mouthInner: mouthInner.current,
        mouthClip: mouthClip.current,
        mouthTeeth: mouthTeeth.current,
        mouthTongue: mouthTongue.current,
        mouthLine: mouthLine.current,
        voiceRing: voiceRing.current,
        listenRing: listenRing.current,
      },
      { reducedMotion: prefersReducedMotion() },
    );
    engine.set({
      getAnalyser: () => callbacks.current.getAnalyser?.() || null,
      getOutputLatency: () => callbacks.current.getOutputLatency?.() || 0,
      getMicLevel: () => callbacks.current.getMicLevel?.() || 0,
    });
    engineRef.current = engine;
    return () => engine.destroy();
  }, []);

  useEffect(() => {
    engineRef.current?.set({ activity, mood });
  }, [activity, mood]);

  const g = (name) => `${name}-${uid}`;

  return (
    <div
      className={`tutor-avatar tutor-avatar--${activity} tutor-avatar--mood-${mood} ${className}`}
      role="img"
      aria-label={label || "Hatify AI ustoz"}
    >
      <svg viewBox="0 0 1000 1000" className="tutor-avatar__svg" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={g("tile")} x1="0.08" y1="0.95" x2="0.95" y2="0.05">
            <stop offset="0" stopColor="#1f10f2" />
            <stop offset="0.48" stopColor="#5b2ef5" />
            <stop offset="0.82" stopColor="#9a6bf7" />
            <stop offset="1" stopColor="#c9a9fb" />
          </linearGradient>
          <radialGradient id={g("glass")} cx="0.86" cy="0.1" r="0.62">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.62" />
            <stop offset="0.45" stopColor="#ffffff" stopOpacity="0.12" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={g("shadow")}>
            <stop offset="0" stopColor="#12066b" stopOpacity="1" />
            <stop offset="1" stopColor="#12066b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={g("body")} x1="0" y1="220" x2="0" y2="1440" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.7" stopColor="#fbf9ff" />
            <stop offset="1" stopColor="#ece6ff" />
          </linearGradient>
          <linearGradient id={g("eye")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#5c34f6" />
            <stop offset="1" stopColor="#3d1ff0" />
          </linearGradient>
          <clipPath id={g("clip")}>
            <rect x="40" y="40" width="920" height="920" rx="228" />
          </clipPath>
          <clipPath id={g("bodyClip")}>
            <path d={BODY_PATH} />
          </clipPath>
          <clipPath id={g("mouthClip")}>
            <path ref={mouthClip} d="" />
          </clipPath>
        </defs>

        <rect ref={listenRing} className="tutor-avatar__listen-ring" x="22" y="22" width="956" height="956" rx="244" opacity="0" />
        <rect ref={voiceRing} className="tutor-avatar__voice-ring" x="22" y="22" width="956" height="956" rx="244" opacity="0" />

        <rect x="40" y="40" width="920" height="920" rx="228" fill={`url(#${g("tile")})`} />
        <g clipPath={`url(#${g("clip")})`}>
          <rect x="40" y="40" width="920" height="920" fill={`url(#${g("glass")})`} />
          <ellipse ref={shadow} cx="499" cy="806" rx="250" ry="26" fill={`url(#${g("shadow")})`} opacity="0.2" />
          <g ref={root}>
            <g transform={LOGO_FRAME}>
              <path d={BODY_PATH} fill={`url(#${g("body")})`} />
              <g ref={eyeL}>
                <ellipse cx="835" cy="1000" rx="170" ry="248" fill={`url(#${g("eye")})`} transform="rotate(-14 835 1000)" />
                <circle cx="680" cy="1010" r="72" fill={`url(#${g("body")})`} />
              </g>
              <g ref={eyeR}>
                <ellipse cx="1270" cy="935" rx="150" ry="232" fill={`url(#${g("eye")})`} transform="rotate(-8 1270 935)" />
                <circle cx="1122" cy="938" r="64" fill={`url(#${g("body")})`} />
              </g>
              {/* Quvonch / o'ylash: ko'z ostidan ko'tariladigan "yonoqlar" (tana shakli bilan kesilgan) */}
              <g clipPath={`url(#${g("bodyClip")})`}>
                <ellipse ref={cheekL} cx="835" cy="1450" rx="250" ry="190" fill={`url(#${g("body")})`} />
                <ellipse ref={cheekR} cx="1270" cy="1360" rx="225" ry="180" fill={`url(#${g("body")})`} />
              </g>
              {face === "full" && (
                <g className="tutor-avatar__mouth">
                  <path ref={mouthInner} className="tutor-avatar__mouth-inner" d="" />
                  <g clipPath={`url(#${g("mouthClip")})`}>
                    <path
                      ref={mouthTeeth}
                      className="tutor-avatar__mouth-teeth"
                      d="M-80 -12 L80 -12 L80 14 Q0 22 -80 14Z"
                      opacity="0"
                    />
                    <ellipse ref={mouthTongue} className="tutor-avatar__mouth-tongue" cx="0" cy="0" rx="58" ry="34" opacity="0" />
                  </g>
                  <path ref={mouthLine} className="tutor-avatar__mouth-line" d="" />
                </g>
              )}
            </g>
          </g>
        </g>
        <rect x="41" y="41" width="918" height="918" rx="227" className="tutor-avatar__rim" />
      </svg>
    </div>
  );
}
