// Web Audio API yordamida har qanday brauzerda to'g'ridan-to'g'ri chalinadigan tovush effektlari

import gongSound from "../assets/sounds/gong.mp3";

const SILENT_GAIN = 0.001;

class SoundEffects {
  constructor() {
    this.ctx = null;
    this.isMuted = false;
    this.gongAudio = null;
  }

  // gong.mp3 ni oldindan yuklab qo'yadi — birinchi savol tugaganda kechikmasin
  preloadGong() {
    if (this.gongAudio || typeof Audio === "undefined") return;
    this.gongAudio = new Audio(gongSound);
    this.gongAudio.preload = "auto";
    this.gongAudio.volume = 0.8;
  }

  init() {
    if (!this.ctx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        this.ctx = new AudioContext();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    return this.isMuted;
  }

  /**
   * Ovoz o'chirilmagan va AudioContext mavjud bo'lsa `compose(now)` ni chaqiradi.
   * Tovush — faqat bezak, shuning uchun har qanday Web Audio xatosi e'tiborsiz qoldiriladi.
   */
  play(compose) {
    if (this.isMuted) return;
    try {
      this.init();
      if (!this.ctx) return;
      compose(this.ctx.currentTime);
    } catch {
      // Brauzer audio ijroni bloklagan bo'lishi mumkin
    }
  }

  /**
   * Bitta nota: ovoz balandligi `volume` dan jimlikkacha so'nadi.
   * `endFrequency` berilsa chastota `rampDuration` davomida o'zgaradi (glide).
   */
  tone({
    type,
    frequency,
    startTime,
    duration,
    volume,
    endFrequency,
    rampDuration = duration,
    linearRamp = false,
  }) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, startTime);
    if (endFrequency !== undefined) {
      const rampEnd = startTime + rampDuration;
      if (linearRamp) {
        osc.frequency.linearRampToValueAtTime(endFrequency, rampEnd);
      } else {
        osc.frequency.exponentialRampToValueAtTime(endFrequency, rampEnd);
      }
    }

    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(SILENT_GAIN, startTime + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration);
  }

  /** Bir xil tembrdagi notalarni `step` soniya oraliq bilan ketma-ket chaladi (arpedjio). */
  arpeggio(now, { type, frequencies, step, duration, volume }) {
    frequencies.forEach((frequency, idx) => {
      this.tone({ type, frequency, startTime: now + idx * step, duration, volume });
    });
  }

  // O'yinchi qo'shilganda (Soft pop)
  playJoin() {
    this.play((now) =>
      this.tone({
        type: "sine",
        frequency: 440,
        endFrequency: 880,
        rampDuration: 0.12,
        startTime: now,
        duration: 0.15,
        volume: 0.2,
      }),
    );
  }

  // Taymer chertishi (Tick)
  playTick(urgent = false) {
    this.play((now) =>
      this.tone({
        type: urgent ? "sawtooth" : "sine",
        frequency: urgent ? 880 : 520,
        endFrequency: urgent ? 440 : 260,
        startTime: now,
        duration: 0.08,
        volume: urgent ? 0.25 : 0.12,
      }),
    );
  }

  // O'yin boshlanganda (Start beep chord)
  playStart() {
    this.play((now) =>
      this.arpeggio(now, {
        type: "triangle",
        frequencies: [392, 523.25, 659.25, 783.99],
        step: 0.1,
        duration: 0.4,
        volume: 0.25,
      }),
    );
  }

  // To'g'ri javob (Cheerful rising chime)
  playCorrect() {
    this.play((now) =>
      this.arpeggio(now, {
        type: "sine",
        frequencies: [523.25, 659.25, 783.99, 1046.5],
        step: 0.08,
        duration: 0.35,
        volume: 0.28,
      }),
    );
  }

  // Noto'g'ri javob (Buzzer)
  playWrong() {
    this.play((now) =>
      this.tone({
        type: "sawtooth",
        frequency: 180,
        endFrequency: 110,
        linearRamp: true,
        startTime: now,
        duration: 0.35,
        volume: 0.3,
      }),
    );
  }

  // Podiumda 3- va 2-o'rin e'lon qilinganda (qisqa "ta-da"; 2-o'rin biroz balandroq)
  playPodiumReveal(place = 3) {
    const base = place === 2 ? 587.33 : 523.25;
    this.play((now) =>
      this.arpeggio(now, {
        type: "triangle",
        frequencies: [base, base * 1.25, base * 1.5],
        step: 0.07,
        duration: 0.45,
        volume: 0.24,
      }),
    );
  }

  // 1-o'rin oldidan baraban sadosi: tez zarblar tobora kuchayib boradi
  playDrumroll(durationSec = 2) {
    const step = 0.055;
    const count = Math.max(1, Math.floor(durationSec / step));
    this.play((now) => {
      for (let i = 0; i < count; i++) {
        const progress = i / count;
        this.tone({
          type: "triangle",
          frequency: 96 + (i % 2) * 14,
          endFrequency: 58,
          startTime: now + i * step,
          duration: 0.05,
          volume: 0.07 + progress * 0.23,
        });
      }
    });
  }

  // Savol yakunlandi (hamma javob berdi yoki vaqt tugadi) — gong.mp3
  playGong() {
    if (this.isMuted) return;
    try {
      this.preloadGong();
      if (!this.gongAudio) return;
      this.gongAudio.currentTime = 0;
      this.gongAudio.play()?.catch(() => {});
    } catch {
      // Brauzer audio ijroni bloklagan bo'lishi mumkin
    }
  }

  // G'oliblik / Podium Fanfarlari (Victory chord)
  playFanfare() {
    const notes = [
      { f: 523.25, t: 0, d: 0.18 },
      { f: 523.25, t: 0.2, d: 0.18 },
      { f: 523.25, t: 0.4, d: 0.18 },
      { f: 659.25, t: 0.6, d: 0.4 },
      { f: 587.33, t: 1.05, d: 0.2 },
      { f: 659.25, t: 1.3, d: 0.2 },
      { f: 783.99, t: 1.55, d: 0.8 },
    ];
    this.play((now) => {
      for (const { f, t, d } of notes) {
        this.tone({
          type: "triangle",
          frequency: f,
          startTime: now + t,
          duration: d,
          volume: 0.3,
        });
      }
    });
  }
}

export const sfx = new SoundEffects();
