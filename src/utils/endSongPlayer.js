// G'oliblar e'loni musiqasi ("Game end song"). Web Audio orqali chalinadi: qo'shiq oxiriga
// yetganda boshidan (g'oliblar chiqadigan qismdan) qaytmaydi — LOOP_START..LOOP_END oralig'i
// sampl aniqligida choksiz aylanadi. HTML <audio> bilan sakrash eshitiladigan uzilish beradi.

import gameEndSong from "../assets/sounds/Game end song.mp3";

/**
 * Ulanish nuqtalari (soniya). Ikkalasi ham 120 BPM to'rida zarbga tushadi va ulardan keyingi
 * to'lqin shakli ~88% mos keladi — shuning uchun 74.27 s dan 30.27 s ga o'tish sezilmaydi.
 */
const LOOP_START = 30.27;
const LOOP_END = 74.27;
const VOLUME = 0.9;

class EndSongPlayer {
  constructor() {
    this.ctx = null;
    this.buffer = null;
    this.loading = null;
    this.source = null;
    this.gain = null;
    this.startedAt = 0; // ctx vaqti: qo'shiqning 0-soniyasi shu paytga to'g'ri keladi
    this.pausedAt = 0; // to'xtatilgan payt (qo'shiq ichidagi soniya)
    this.playing = false;
  }

  getContext() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    return this.ctx;
  }

  /** Faylni oldindan yuklab, dekodlab qo'yadi (o'yin davomida, e'longacha). */
  preload() {
    if (this.buffer) return Promise.resolve(this.buffer);
    if (this.loading) return this.loading;
    const ctx = typeof window !== "undefined" ? this.getContext() : null;
    if (!ctx) return Promise.reject(new Error("Web Audio yo'q"));
    this.loading = fetch(gameEndSong)
      .then((res) => res.arrayBuffer())
      .then(
        (data) =>
          new Promise((resolve, reject) => {
            // Eski Safari faqat callback ko'rinishini qo'llaydi
            const p = ctx.decodeAudioData(data, resolve, reject);
            if (p && typeof p.then === "function") p.then(resolve, reject);
          }),
      )
      .then((buffer) => {
        this.buffer = buffer;
        return buffer;
      })
      .catch((err) => {
        this.loading = null;
        throw err;
      });
    return this.loading;
  }

  /** Qo'shiq ichidagi joriy soniya (aylanish hisobga olingan). */
  get currentTime() {
    if (!this.playing || !this.ctx) return this.pausedAt;
    let t = this.ctx.currentTime - this.startedAt;
    if (t >= LOOP_END) t = LOOP_START + ((t - LOOP_START) % (LOOP_END - LOOP_START));
    return t;
  }

  get isPlaying() {
    return this.playing;
  }

  stopSource() {
    if (!this.source) return;
    this.source.onended = null;
    try {
      this.source.stop();
    } catch {
      // allaqachon to'xtagan
    }
    this.source.disconnect();
    this.source = null;
  }

  /**
   * `offsetSec` dan chala boshlaydi. Musiqa haqiqatan yangray boshlaganda resolve bo'ladi,
   * brauzer ruxsat bermasa yoki fayl yuklanmasa — reject.
   */
  async play(offsetSec = 0) {
    const ctx = this.getContext();
    if (!ctx) throw new Error("Web Audio yo'q");
    const buffer = await this.preload();
    if (ctx.state === "suspended") await ctx.resume();
    if (ctx.state !== "running") throw new Error("Audio bloklangan");

    this.stopSource();
    if (!this.gain) {
      this.gain = ctx.createGain();
      this.gain.gain.value = VOLUME;
      this.gain.connect(ctx.destination);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = LOOP_START;
    source.loopEnd = Math.min(LOOP_END, buffer.duration);
    source.connect(this.gain);
    const offset = Math.max(0, Math.min(offsetSec, source.loopEnd - 0.01));
    source.start(0, offset);
    this.source = source;
    this.startedAt = ctx.currentTime - offset;
    this.playing = true;
  }

  pause() {
    if (!this.playing) return;
    this.pausedAt = this.currentTime;
    this.stopSource();
    this.playing = false;
  }

  /** To'xtagan joyidan davom ettiradi. */
  resume() {
    return this.play(this.pausedAt);
  }

  /** Chalinayotgan bo'lsa shu joyga o'tadi. */
  seek(sec) {
    if (this.playing) return this.play(sec);
    this.pausedAt = sec;
    return Promise.resolve();
  }

  stop() {
    this.stopSource();
    this.playing = false;
    this.pausedAt = 0;
  }
}

export const endSong = new EndSongPlayer();
