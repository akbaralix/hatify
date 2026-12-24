/**
 * Internet uzilgandagi tovush: uzilishda pasayuvchi ikki nota, kutish davomida har bir necha soniyada
 * mayin "tik", aloqa tiklanganda ko'tariluvchi ikki nota. O'quvchi ekranga qaramasa ham nima
 * bo'layotganini tushunadi. Internet yo'q paytda ham chalinishi uchun fayl emas, Web Audio ishlatiladi.
 */

const PULSE_MS = 3200;
const LOST = [
  [587.33, 0],
  [392, 0.2],
];
const WAITING = [
  [440, 0],
  [523.25, 0.22],
];
const RESTORED = [
  [523.25, 0],
  [783.99, 0.14],
];

export function createOutageSound(ctx) {
  const out = ctx.createGain();
  out.connect(ctx.destination);
  let timer = 0;
  let active = false;

  function play(notes, level) {
    // To'xtatilgan kontekstda notalar yig'ilib, keyin birdan chalinib ketardi
    if (ctx.state !== "running") return;
    for (const [frequency, offset] of notes) {
      const at = ctx.currentTime + 0.02 + offset;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = frequency;
      env.gain.setValueAtTime(0.0001, at);
      env.gain.exponentialRampToValueAtTime(level, at + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
      osc.connect(env);
      env.connect(out);
      osc.onended = () => env.disconnect();
      osc.start(at);
      osc.stop(at + 0.45);
    }
  }

  return {
    isActive: () => active,
    start() {
      if (active) return;
      active = true;
      play(LOST, 0.16);
      timer = setInterval(() => play(WAITING, 0.06), PULSE_MS);
    },
    /** @param {{ restored?: boolean }} opts  restored — aloqa tiklandi (quvnoq yakun) */
    stop({ restored = false } = {}) {
      if (!active) return;
      active = false;
      clearInterval(timer);
      if (restored) play(RESTORED, 0.14);
    },
    setVolume(value) {
      out.gain.setTargetAtTime(Math.max(0, Math.min(1, value)), ctx.currentTime, 0.02);
    },
    destroy() {
      this.stop();
      out.disconnect();
    },
  };
}
