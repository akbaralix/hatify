import { sfx } from "../../../utils/soundEffects.js";

/** Oq shovqin (portlash va shamol tovushi uchun), past chastotali filtr bilan. */
function noise(now, { duration, from, to, volume }) {
  const { ctx } = sfx;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(from, now);
  filter.frequency.exponentialRampToValueAtTime(to, now + duration);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(now);
}

export const bombSounds = {
  tick: (stage) =>
    sfx.play((now) =>
      sfx.tone({
        type: stage === 2 ? "square" : "triangle",
        frequency: [620, 760, 980][stage],
        endFrequency: [380, 460, 620][stage],
        startTime: now,
        duration: 0.06,
        volume: [0.1, 0.14, 0.13][stage],
      }),
    ),
  pass: () => sfx.play((now) => noise(now, { duration: 0.35, from: 900, to: 4200, volume: 0.12 })),
  explode: () =>
    sfx.play((now) => {
      noise(now, { duration: 1.1, from: 5200, to: 90, volume: 0.7 });
      sfx.tone({ type: "sine", frequency: 150, endFrequency: 32, startTime: now, duration: 0.8, volume: 0.7 });
    }),
  countdown: (last) =>
    sfx.play((now) => sfx.tone({ type: "triangle", frequency: last ? 880 : 520, startTime: now, duration: 0.22, volume: 0.25 })),
  correct: () => sfx.playCorrect(),
  wrong: () => sfx.playWrong(),
  join: () => sfx.playJoin(),
  win: () => sfx.playFanfare(),
};

export const TICK_MS = [950, 520, 230];
