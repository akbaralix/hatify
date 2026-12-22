/**
 * Ustoz ovozi: Gemini Live'dan kelgan 24 kHz PCM16 bo'laklarini uzluksiz (gapless) ijro etadi.
 *
 * Zanjir: manba → analyser (lab sinxroni uchun) → gain (ovoz balandligi) → karnay.
 * Analyser gain'dan oldin turadi — ovoz pasaytirilsa ham avatar og'zi to'g'ri harakatlanadi.
 * Oxirgi to'liq javob xotirada saqlanadi ("qayta eshitish" tugmasi uchun).
 */

export const OUTPUT_SAMPLE_RATE = 24000;
const START_LEAD_S = 0.05; // birinchi bo'lak oldidan kichik bufer (tarmoq tebranishiga qarshi)
const MAX_REPLAY_SECONDS = 120;

export function createPlayback(ctx, { onActiveChange } = {}) {
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.15;
  const gain = ctx.createGain();
  analyser.connect(gain);
  gain.connect(ctx.destination);

  const sources = new Set();
  let nextTime = 0;
  let active = false;
  let turnChunks = [];
  let turnSamples = 0;
  let lastTurn = null;
  let drainWaiters = [];

  function setActive(value) {
    if (active === value) return;
    active = value;
    onActiveChange?.(value);
    if (!value) {
      const waiters = drainWaiters;
      drainWaiters = [];
      waiters.forEach((w) => w());
    }
  }

  function schedule(float32, { record = true } = {}) {
    if (!float32.length) return;
    const buffer = ctx.createBuffer(1, float32.length, OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(float32, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(analyser);
    const now = ctx.currentTime;
    if (nextTime < now + 0.01) nextTime = now + START_LEAD_S;
    src.start(nextTime);
    nextTime += buffer.duration;
    sources.add(src);
    src.onended = () => {
      sources.delete(src);
      try {
        src.disconnect();
      } catch {
        /* uzilgan */
      }
      if (!sources.size) setActive(false);
    };
    setActive(true);
    if (record && turnSamples < MAX_REPLAY_SECONDS * OUTPUT_SAMPLE_RATE) {
      turnChunks.push(float32);
      turnSamples += float32.length;
    }
  }

  return {
    analyser,
    /** @param {ArrayBuffer} pcm16 */
    enqueue(pcm16) {
      const int16 = new Int16Array(pcm16);
      const f32 = new Float32Array(int16.length);
      for (let i = 0; i < int16.length; i++) f32[i] = int16[i] / 32768;
      schedule(f32);
    },
    /** Ustoz javobi tugadi — uni "qayta eshitish" uchun saqlaymiz. */
    endTurn() {
      if (!turnSamples) return;
      const all = new Float32Array(turnSamples);
      let offset = 0;
      for (const c of turnChunks) {
        all.set(c, offset);
        offset += c.length;
      }
      lastTurn = all;
      turnChunks = [];
      turnSamples = 0;
    },
    /** Darhol jim bo'lish (o'quvchi gapni bo'ldi yoki "to'xtat" bosildi). */
    flush() {
      for (const src of sources) {
        try {
          src.onended = null;
          src.stop();
          src.disconnect();
        } catch {
          /* allaqachon to'xtagan */
        }
      }
      sources.clear();
      nextTime = 0;
      // Bo'lingan javobning eshitilgan qismi ham qayta eshitishga yaroqli
      if (turnSamples) this.endTurn();
      setActive(false);
    },
    hasReplay() {
      return Boolean(lastTurn?.length);
    },
    replay() {
      if (!lastTurn?.length) return false;
      this.flush();
      schedule(lastTurn, { record: false });
      return true;
    },
    setVolume(value) {
      gain.gain.setTargetAtTime(Math.max(0, Math.min(1, value)), ctx.currentTime, 0.02);
    },
    isActive() {
      return active;
    },
    /** Navbatdagi barcha ovoz ijro etilib bo'lguncha kutish (eng ko'pi bilan timeoutMs). */
    drain(timeoutMs = 20000) {
      if (!active) return Promise.resolve();
      return new Promise((resolve) => {
        const timer = setTimeout(resolve, timeoutMs);
        drainWaiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    },
    /** Navbatda qolgan ovoz davomiyligi, soniya. */
    queuedSeconds() {
      return Math.max(0, nextTime - ctx.currentTime);
    },
    destroy() {
      this.flush();
      try {
        analyser.disconnect();
        gain.disconnect();
      } catch {
        /* uzilgan */
      }
    },
  };
}

/** Lab sinxroni uchun: eshitiladigan ovoz analyser'dan qancha kechikadi. */
export function getOutputLatency(ctx) {
  if (!ctx) return 0;
  return (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
}
