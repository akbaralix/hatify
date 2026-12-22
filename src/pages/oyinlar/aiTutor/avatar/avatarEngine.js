/**
 * Hatify AI ustozining jonli animatsiya "dvigateli" (requestAnimationFrame, ~60 FPS).
 *
 * React har kadrda qayta chizilmaydi: dvigatel SVG elementlarining atributlarini to'g'ridan-to'g'ri
 * yangilaydi. Lab harakati tasodifiy emas — u ustoz ovozining haqiqiy signalidan (AnalyserNode)
 * olinadi: ovoz balandligi (RMS) og'iz ochilishini, spektr tarkibi esa unli shaklini
 * (yumaloq "o/u", keng "e/i", "s/sh" tishlar) belgilaydi. Audio chiqish kechikishi
 * (outputLatency) hisobga olinadi — og'iz eshitilayotgan tovush bilan bir vaqtda harakatlanadi.
 *
 * Ko'z qisish, nigoh, bosh va tana harakatlari yumshoq "prujina"lar va bir-biriga karrali
 * bo'lmagan sinuslar yig'indisi bilan quriladi — takrorlanuvchi "robot" harakati bo'lmaydi.
 */

// Logo koordinatalaridagi yuz nuqtalari (hatifyAvatar.js dagi maskot bilan bir xil)
export const FACE = Object.freeze({
  eyeL: { cx: 835, cy: 1000 },
  eyeR: { cx: 1270, cy: 935 },
  mouth: { cx: 1058, cy: 1296 },
  pivot: { x: 830, y: 1440 },
});

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

/** Silliq "shovqin": karrali bo'lmagan chastotali sinuslar yig'indisi (-1..1). */
function noise(t, seed = 0) {
  return (
    (Math.sin(t * 1.0 + seed) +
      0.55 * Math.sin(t * 2.13 + seed * 1.7 + 1.3) +
      0.35 * Math.sin(t * 0.47 + seed * 2.3 + 4.1)) /
    1.9
  );
}

/** Kritik so'nadigan prujina (overshoot'siz) yoki biroz "tirik" prujina (damping < 1). */
function makeSpring(value, stiffness = 120, damping = 1) {
  return { value, velocity: 0, target: value, stiffness, damping };
}

function stepSpring(s, dt) {
  const k = s.stiffness;
  const c = 2 * Math.sqrt(k) * s.damping;
  const a = k * (s.target - s.value) - c * s.velocity;
  s.velocity += a * dt;
  s.value += s.velocity * dt;
  return s.value;
}

/** Ovoz signali uchun asimmetrik silliqlash: tez ochiladi, sekinroq yopiladi. */
function follow(current, target, dt, attack, release) {
  const tau = target > current ? attack : release;
  return current + (target - current) * (1 - Math.exp(-dt / tau));
}

/** Og'iz shakli: markaz, kenglik, ochiqlik, tabassum (burchaklar ko'tarilishi). */
export function mouthPath({ cx, cy, width, open, smile, skew = 0 }) {
  const half = width / 2;
  const cornerY = cy - smile * 26;
  const lx = cx - half + skew;
  const rx = cx + half + skew;
  // Yuqori lab: yopiq holatda tabassum yoyi, ochilganda biroz ko'tariladi
  const topY = cy + smile * 10 - open * 0.28;
  const bottomY = cy + smile * 20 + open;
  return (
    `M${lx.toFixed(1)} ${cornerY.toFixed(1)}` +
    `C${(lx + half * 0.5).toFixed(1)} ${topY.toFixed(1)} ${(rx - half * 0.5).toFixed(1)} ${topY.toFixed(1)} ${rx.toFixed(1)} ${cornerY.toFixed(1)}` +
    `C${(rx - half * 0.38).toFixed(1)} ${bottomY.toFixed(1)} ${(lx + half * 0.38).toFixed(1)} ${bottomY.toFixed(1)} ${lx.toFixed(1)} ${cornerY.toFixed(1)}Z`
  );
}

/** Ovoz tahlilchisi: RMS va 4 ta chastota guruhi (0..1). */
function createVoiceProbe() {
  let time = null;
  let freq = null;
  let analyserRef = null;
  return (analyser) => {
    if (!analyser) return null;
    if (analyserRef !== analyser) {
      analyserRef = analyser;
      time = new Float32Array(analyser.fftSize);
      freq = new Uint8Array(analyser.frequencyBinCount);
    }
    analyser.getFloatTimeDomainData(time);
    let sum = 0;
    for (let i = 0; i < time.length; i++) sum += time[i] * time[i];
    const rms = Math.sqrt(sum / time.length);
    analyser.getByteFrequencyData(freq);
    const hz = analyser.context.sampleRate / analyser.fftSize;
    const band = (lo, hi) => {
      const a = Math.max(1, Math.floor(lo / hz));
      const b = Math.min(freq.length - 1, Math.ceil(hi / hz));
      let s = 0;
      for (let i = a; i <= b; i++) s += freq[i];
      return s / ((b - a + 1) * 255);
    };
    return {
      rms,
      low: band(150, 700),
      mid: band(700, 2200),
      high: band(2200, 4500),
      sib: band(4500, 9000),
    };
  };
}

/**
 * @param {object} els  SVG elementlari (ref'lar): root, shadow, eyeL, eyeR, cheekL, cheekR,
 *   mouthInner, mouthTeeth, mouthTongue, mouthLine, voiceRing, listenRing
 * @param {{ reducedMotion?: boolean }} options
 */
export function createAvatarEngine(els, { reducedMotion = false } = {}) {
  const input = {
    activity: "idle", // idle | speaking | listening | thinking | connecting
    mood: "neutral", // neutral | happy | supportive | curious
    getAnalyser: () => null,
    getOutputLatency: () => 0,
    getMicLevel: () => 0,
  };

  const probe = createVoiceProbe();
  const history = []; // { t, open, round, wide, teeth }
  const motion = reducedMotion ? 0.25 : 1;

  const st = {
    open: 0,
    round: 0,
    wide: 0,
    teeth: 0,
    energy: 0,
    envelope: 0,
    lastPeak: 0,
    mic: 0,
    blink: 0,
    blinkPhase: -1,
    nextBlink: 1.2 + Math.random() * 2,
    doubleBlink: false,
    nextSaccade: 0.8,
    gazeBaseX: 0,
    gazeBaseY: 0,
    gazeX: makeSpring(0, 260, 0.85),
    gazeY: makeSpring(0, 260, 0.85),
    squint: makeSpring(0, 90),
    eyeScale: makeSpring(1, 120),
    browL: makeSpring(0, 110),
    smile: makeSpring(0.28, 70),
    mouthSkew: makeSpring(0, 70),
    tilt: makeSpring(0, 40, 0.7),
    bob: makeSpring(0, 160, 0.45),
    lean: makeSpring(1, 60),
    bounce: makeSpring(0, 210, 0.32),
    lastMood: "neutral",
    lastActivity: "idle",
    time: Math.random() * 100,
  };

  let raf = 0;
  let last = 0;
  let running = false;

  function blinkCurve(p) {
    // 0..1 faza: yopilish 32%, yopiq 15%, ochilish 53%
    if (p < 0.32) return p / 0.32;
    if (p < 0.47) return 1;
    return 1 - (p - 0.47) / 0.53;
  }

  function updateVoice(dt, now) {
    const analyser = input.activity === "speaking" ? input.getAnalyser() : null;
    const v = analyser ? probe(analyser) : null;
    let target = { open: 0, round: 0, wide: 0, teeth: 0 };
    if (v) {
      const open = Math.pow(clamp((v.rms - 0.008) / 0.17), 0.72);
      const total = v.low + v.mid + v.high + 0.0001;
      const round = clamp(((v.low - v.mid * 0.85) / total) * 2.2) * clamp(open * 2.5);
      const wide = clamp(((v.mid * 0.7 + v.high - v.low * 0.6) / total) * 1.8) * clamp(open * 3);
      const teeth = clamp((v.sib * 3.2 - 0.18) * (1.15 - open)) ;
      target = { open, round, wide, teeth };
    }
    // Kechikish chizig'i: eshitilish vaqtiga moslash
    history.push({ t: now, ...target });
    const delay = clamp(input.getOutputLatency() || 0, 0, 0.35);
    while (history.length > 2 && history[1].t <= now - delay) history.shift();
    const frame = history[0];
    st.open = follow(st.open, frame.open, dt, 0.028, 0.075);
    st.round = follow(st.round, frame.round, dt, 0.05, 0.1);
    st.wide = follow(st.wide, frame.wide, dt, 0.05, 0.1);
    st.teeth = follow(st.teeth, frame.teeth, dt, 0.03, 0.09);
    st.energy = follow(st.energy, frame.open, dt, 0.08, 0.35);

    // Bo'g'in urg'usi: ovoz o'ramasining keskin o'sishi — boshni yengil "silkitadi"
    const env = frame.open;
    if (env - st.envelope > 0.22 && now - st.lastPeak > 0.22) {
      st.bob.velocity -= 120 * motion * env;
      st.lastPeak = now;
      // Gap oralig'idagi pauzada ko'z qisish ehtimoli tabiiyroq
    }
    if (st.envelope > 0.25 && env < 0.05 && st.blinkPhase < 0 && Math.random() < 0.08) {
      st.nextBlink = 0;
    }
    st.envelope = env;
  }

  function updateBlink(dt) {
    if (st.blinkPhase >= 0) {
      st.blinkPhase += dt / 0.2;
      if (st.blinkPhase >= 1) {
        st.blinkPhase = -1;
        st.blink = 0;
        if (st.doubleBlink) {
          st.doubleBlink = false;
          st.nextBlink = 0.12;
        } else {
          const base = input.activity === "speaking" ? 2.6 : input.activity === "listening" ? 4.2 : 3.4;
          st.nextBlink = base * (0.55 + Math.random() * 0.9);
        }
      } else {
        st.blink = blinkCurve(st.blinkPhase);
      }
      return;
    }
    st.nextBlink -= dt;
    if (st.nextBlink <= 0) {
      st.blinkPhase = 0;
      st.doubleBlink = Math.random() < 0.14;
    }
  }

  function updateGaze(dt, t) {
    const { activity, mood } = input;
    st.nextSaccade -= dt;
    if (st.nextSaccade <= 0) {
      if (activity === "thinking" || activity === "connecting") {
        // O'ylayotganda nigoh yuqoriga va yon tomonga
        st.gazeBaseX = -0.55 + (Math.random() - 0.5) * 0.35;
        st.gazeBaseY = -0.65 + (Math.random() - 0.5) * 0.2;
        st.nextSaccade = 0.9 + Math.random() * 1.4;
      } else if (activity === "listening") {
        // Tinglayotganda ko'z bilan aloqa: deyarli markazda, mikro sakkadalar
        st.gazeBaseX = (Math.random() - 0.5) * 0.16;
        st.gazeBaseY = (Math.random() - 0.5) * 0.12;
        st.nextSaccade = 0.7 + Math.random() * 1.6;
      } else if (activity === "speaking") {
        // Gapirayotganda: asosan suhbatdoshga, ba'zan fikr yig'ish uchun bir lahza chetga
        const glance = Math.random() < 0.18;
        st.gazeBaseX = glance ? (Math.random() < 0.5 ? -0.45 : 0.4) : (Math.random() - 0.5) * 0.22;
        st.gazeBaseY = glance ? -0.25 + Math.random() * 0.2 : (Math.random() - 0.5) * 0.14;
        st.nextSaccade = glance ? 0.45 + Math.random() * 0.5 : 0.9 + Math.random() * 1.8;
      } else {
        const wander = Math.random() < 0.3;
        st.gazeBaseX = wander ? (Math.random() - 0.5) * 0.9 : (Math.random() - 0.5) * 0.2;
        st.gazeBaseY = wander ? (Math.random() - 0.5) * 0.5 : (Math.random() - 0.5) * 0.12;
        st.nextSaccade = 1.2 + Math.random() * 2.6;
      }
    }
    let gx = st.gazeBaseX;
    let gy = st.gazeBaseY;
    if (mood === "supportive") gy += 0.18;
    if (mood === "curious") gy -= 0.12;
    st.gazeX.target = gx + noise(t * 0.6, 3) * 0.03;
    st.gazeY.target = gy + noise(t * 0.5, 7) * 0.025;
  }

  function updateExpression(t) {
    const { activity, mood } = input;
    // Kayfiyat almashganda yengil "reaksiya" impulsi
    if (mood !== st.lastMood) {
      if (mood === "happy") st.bounce.velocity += 7 * motion;
      if (mood === "curious") st.tilt.velocity += 30 * motion;
      st.lastMood = mood;
    }
    if (activity !== st.lastActivity) {
      if (activity === "listening") st.bob.velocity += 40 * motion;
      st.lastActivity = activity;
    }

    let smile = 0.28;
    let squint = 0;
    let eyeScale = 1;
    let brow = 0;
    let skew = 0;
    let tilt = noise(t * 0.17, 11) * 1.6;
    let lean = 1;

    if (activity === "listening") {
      eyeScale = 1.05;
      smile = 0.32;
      lean = 1.012 + st.mic * 0.02;
      tilt += 1.5;
    } else if (activity === "thinking" || activity === "connecting") {
      squint = 0.18;
      smile = 0.05;
      skew = 26;
      tilt -= 4;
    } else if (activity === "speaking") {
      eyeScale = 1 + st.energy * 0.05;
      smile = 0.22 + st.energy * 0.12;
      tilt += noise(t * 0.9, 5) * 2.2 * (0.4 + st.energy);
    }

    if (mood === "happy") {
      smile = activity === "speaking" ? 0.85 : 1;
      squint = 0.55;
      tilt += 2;
    } else if (mood === "supportive") {
      smile = 0.45;
      squint = 0.12;
      eyeScale *= 0.98;
      tilt += 3.5;
    } else if (mood === "curious") {
      brow = 1;
      eyeScale *= 1.06;
      smile = Math.max(smile, 0.2);
      tilt -= 5;
    }

    st.smile.target = smile;
    st.squint.target = squint;
    st.eyeScale.target = eyeScale;
    st.browL.target = brow;
    st.mouthSkew.target = skew;
    st.tilt.target = tilt * motion;
    st.lean.target = lean;
  }

  function render(t) {
    const breathe = Math.sin(t * (TAU / 3.8)) * 0.009 * motion;
    const sway = noise(t * 0.12, 19) * 6 * motion;
    const bob = st.bob.value + Math.sin(t * (TAU / 3.8) + 0.6) * 5 * motion;
    const bounce = st.bounce.value;
    const scale = st.lean.value * (1 + bounce * 0.05);
    const sy = scale * (1 + breathe - bounce * 0.02);
    const sx = scale * (1 - breathe * 0.4 + bounce * 0.015);
    const { x: px, y: py } = FACE.pivot;
    els.root?.setAttribute(
      "transform",
      `translate(${(sway).toFixed(2)} ${(bob - bounce * 30).toFixed(2)}) rotate(${st.tilt.value.toFixed(2)} ${px} ${py}) translate(${px} ${py}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(${-px} ${-py})`,
    );
    if (els.shadow) {
      const lift = clamp(-(bob - bounce * 30) / 60, -0.3, 0.6);
      els.shadow.setAttribute("rx", (250 * (1 - lift * 0.25)).toFixed(1));
      els.shadow.setAttribute("opacity", (0.2 * (1 - lift * 0.5)).toFixed(3));
    }

    const gx = st.gazeX.value * 46;
    const gy = st.gazeY.value * 34;
    const squint = st.squint.value;
    const blink = st.blink;
    const eyeScaleY = Math.max(0.06, st.eyeScale.value * (1 - blink * 0.94) * (1 - squint * 0.35));
    const eyeScaleX = st.eyeScale.value * (1 + blink * 0.04);
    const brow = st.browL.value;
    const eye = (el, { cx, cy }, extraY) => {
      if (!el) return;
      el.setAttribute(
        "transform",
        `translate(${gx.toFixed(2)} ${(gy - squint * 18).toFixed(2)}) translate(${cx} ${cy}) scale(${eyeScaleX.toFixed(4)} ${(eyeScaleY * extraY).toFixed(4)}) translate(${-cx} ${-cy})`,
      );
    };
    eye(els.eyeL, FACE.eyeL, 1 + brow * 0.08);
    eye(els.eyeR, FACE.eyeR, 1);

    // Quvonch: ko'z ostidan "yonoq" ko'tarilib, ko'zlar kulib turgan yoy shakliga kiradi.
    // Tinch holatda yonoqlar ko'zdan pastda — logodagi ko'z shakli to'liq ko'rinadi.
    els.cheekL?.setAttribute("cy", (FACE.eyeL.cy + 450 - squint * 380 + gy).toFixed(1));
    els.cheekR?.setAttribute("cy", (FACE.eyeR.cy + 425 - squint * 355 + gy).toFixed(1));
    els.cheekL?.setAttribute("cx", (FACE.eyeL.cx + gx).toFixed(1));
    els.cheekR?.setAttribute("cx", (FACE.eyeR.cx + gx).toFixed(1));

    // Og'iz
    const open = st.open;
    const smile = st.smile.value;
    const width = 178 * (1 + st.wide * 0.3 - st.round * 0.36) + smile * 28;
    // Og'iz tana chetidan chiqib ketmasligi uchun eng katta ochilish cheklangan
    const openPx = Math.min(122, open * 128 * (1 - st.wide * 0.25) + st.round * open * 20 + st.teeth * 10);
    const geom = {
      cx: FACE.mouth.cx + gx * 0.35,
      cy: FACE.mouth.cy + gy * 0.25,
      width,
      open: openPx,
      smile,
      skew: st.mouthSkew.value,
    };
    const d = mouthPath(geom);
    els.mouthInner?.setAttribute("d", d);
    els.mouthClip?.setAttribute("d", d);
    els.mouthLine?.setAttribute("d", d);
    // Tishlar: yuqori lab ostida ingichka oq tasma ("s", "sh" va keng ochilishda)
    const teethVisible = clamp(st.teeth * 1.4 + (open > 0.35 ? (open - 0.35) * 0.8 : 0) + (input.mood === "happy" && open > 0.12 ? 0.5 : 0));
    els.mouthTeeth?.setAttribute("opacity", teethVisible.toFixed(3));
    // Yuqori lab o'rtasi ≈ cy + smile − 0.21·ochiqlik, pastki lab ≈ cy + 8.5·smile + 0.75·ochiqlik
    // (kub Bezye egri chizig'ining t=0.5 nuqtasi); tish va til og'iz shakli bilan kesiladi.
    els.mouthTeeth?.setAttribute(
      "transform",
      `translate(${geom.cx.toFixed(1)} ${(geom.cy + smile - openPx * 0.21).toFixed(1)}) scale(${(width / 178).toFixed(3)} 1)`,
    );
    els.mouthTongue?.setAttribute("opacity", clamp((open - 0.3) * 2.2).toFixed(3));
    els.mouthTongue?.setAttribute(
      "transform",
      `translate(${geom.cx.toFixed(1)} ${(geom.cy + smile * 8.5 + openPx * 0.7).toFixed(1)}) scale(${(width / 178).toFixed(3)} ${(0.6 + open * 0.4).toFixed(3)})`,
    );

    // Ovoz va tinglash halqalari
    els.voiceRing?.setAttribute("opacity", clamp(st.energy * 1.6).toFixed(3));
    els.voiceRing?.setAttribute("transform", `translate(500 500) scale(${(1 + st.energy * 0.045).toFixed(4)}) translate(-500 -500)`);
    els.listenRing?.setAttribute("opacity", clamp(st.mic * 2.2).toFixed(3));
    els.listenRing?.setAttribute("transform", `translate(500 500) scale(${(1 + st.mic * 0.05).toFixed(4)}) translate(-500 -500)`);
  }

  function frame(now) {
    if (!running) return;
    const tSec = now / 1000;
    const dt = Math.min(0.05, last ? tSec - last : 1 / 60);
    last = tSec;
    st.time += dt;
    st.mic = follow(st.mic, clamp(input.getMicLevel() || 0), dt, 0.05, 0.25);

    updateVoice(dt, tSec);
    updateBlink(dt);
    updateGaze(dt, st.time);
    updateExpression(st.time);
    for (const key of ["gazeX", "gazeY", "squint", "eyeScale", "browL", "smile", "mouthSkew", "tilt", "bob", "lean", "bounce"]) {
      stepSpring(st[key], dt);
    }
    render(st.time);
    raf = requestAnimationFrame(frame);
  }

  // Tab yashirin yoki avatar ekrandan tashqarida bo'lsa kadr chizilmaydi (batareya va CPU tejaladi)
  let offscreen = false;
  function sync() {
    if (document.hidden || offscreen) stop();
    else start();
  }

  function start() {
    if (running) return;
    running = true;
    last = 0;
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  document.addEventListener("visibilitychange", sync);
  const target = els.root?.ownerSVGElement || els.root;
  const observer =
    typeof IntersectionObserver === "function" && target
      ? new IntersectionObserver((entries) => {
          offscreen = !entries.some((entry) => entry.isIntersecting);
          sync();
        })
      : null;
  if (observer) observer.observe(target);
  sync();

  return {
    set(next) {
      Object.assign(input, next);
    },
    destroy() {
      stop();
      document.removeEventListener("visibilitychange", sync);
      observer?.disconnect();
    },
    /** Testlar va oldindan ko'rish uchun: bitta kadrni sinxron chizish */
    renderOnce() {
      render(st.time);
    },
  };
}

export { lerp, clamp };
