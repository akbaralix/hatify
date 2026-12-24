/**
 * "Bomba" o'yini qoidalari — sof modul (tarmoq, baza va taymersiz; vaqt va tasodif tashqaridan beriladi).
 *
 * Qoida: o'yinchilar bombani bir-biriga o'zlari otadi, bomba esa vaqt o'tgan sari qizarib boradi.
 * Kimning qo'lida portlasa, o'sha odamga bitta savol chiqadi: topsa — o'yinda qoladi, topolmasa yoki
 * ulgurmasa — chiqadi (qolganlarga ko'rinmaydi, o'zi tomosha qiladi). Oxirgi qolgan o'yinchi — g'olib.
 *
 * Portlash vaqti (`explodesAt`) mijozga yuborilmaydi — faqat qizarish darajasi (`heat`, 0..1).
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 60;
export const COUNTDOWN_MS = 4200;
/** Savol hal bo'lgach yangi bomba shuncha vaqtdan so'ng chiqadi (animatsiya tugashi uchun). */
export const RESPAWN_MS = 2500;
/** Bomba uchib yetib kelguncha uni qayta otib bo'lmaydi. */
export const CATCH_MS = 700;
/** Bomba havoda portlamasin: otilgach kamida shuncha vaqt bor (bitta bombada ko'pi bilan 3 marta). */
export const MIN_FUSE_AFTER_THROW_MS = 1200;
const MAX_EXTENSIONS = 3;
/** Savol muddati; har omon qolganda qisqaradi — bilimdon sinfda ham o'yin tugaydi. */
export const TRIAL_MS = 15000;
const TRIAL_STEP_MS = 3000;
const TRIAL_MIN_MS = 6000;
/** Portlash animatsiyasi savol vaqtidan olinmaydi. */
const TRIAL_GRACE_MS = 1500;
const PLAYERS_PER_BOMB = 5;
const MAX_BOMBS = 8;
const HEAT_STEPS = 10;
const HOT_HEAT = 0.5;
const CRITICAL_HEAT = 0.8;
/** Bombasi bor o'yinchi uzilsa, bomba shuncha kutib boshqaga o'tadi. */
export const HOLDER_OFFLINE_MS = 3000;
/** O'yin davomida shuncha vaqt qaytmagan o'yinchi chiqarib yuboriladi. */
export const PLAYER_OFFLINE_MS = 25000;

/** Bomba necha soniyada portlashi: [eng kami, eng ko'pi]. */
export const FUSE_RANGES = Object.freeze({
  fast: [8000, 15000],
  normal: [12000, 24000],
  slow: [20000, 40000],
});

export function bombCountFor(aliveCount) {
  if (aliveCount < 2) return 0;
  return Math.min(MAX_BOMBS, Math.floor(aliveCount / 2), Math.ceil(aliveCount / PLAYERS_PER_BOMB));
}

export class BombGame {
  constructor({ questions, speed = "normal", rng = Math.random }) {
    this.questions = questions;
    this.speed = FUSE_RANGES[speed] ? speed : "normal";
    this.rng = rng;
    this.players = new Map();
    this.seq = 0;
    this.toLobby();
  }

  // ================= Yordamchilar =================
  pick(list) {
    return list[Math.min(list.length - 1, Math.floor(this.rng() * list.length))];
  }

  alive() {
    return [...this.players.values()].filter((p) => p.alive);
  }

  bombOf(playerId) {
    return this.bombs.find((b) => b.holderId === playerId) || null;
  }

  trialOf(playerId) {
    return this.trials.find((t) => t.playerId === playerId) || null;
  }

  /** Bombani qabul qila oladiganlar: o'yinda, qo'lida bomba yo'q va savolga javob bermayapti. */
  free() {
    return this.alive().filter((p) => !this.bombOf(p.id) && !this.trialOf(p.id));
  }

  // ================= Lobbi =================
  toLobby() {
    this.status = "lobby";
    this.countdownEndsAt = 0;
    this.bombs = [];
    this.trials = [];
    this.spawnAt = [];
    this.winnerId = null;
    this.total = 0;
    this.usage = this.questions.map(() => 0);
    for (const [id, p] of this.players) {
      if (!p.connected) this.players.delete(id);
      else Object.assign(p, freshStats(), { alive: true });
    }
  }

  uniqueName(name, exceptId = null) {
    const taken = new Set(
      [...this.players.values()].filter((p) => p.id !== exceptId).map((p) => p.name.toLowerCase()),
    );
    if (!taken.has(name.toLowerCase())) return name;
    let n = 2;
    while (taken.has(`${name} ${n}`.toLowerCase())) n += 1;
    return `${name} ${n}`;
  }

  /** O'yin boshlanib bo'lgan bo'lsa, o'yinchi tomoshabin bo'lib kiradi va keyingi o'yinda qatnashadi. */
  addPlayer({ id, name, avatar }) {
    if (this.players.size >= MAX_PLAYERS) return null;
    const player = {
      id,
      name: this.uniqueName(name),
      avatar,
      connected: true,
      offlineSince: 0,
      ...freshStats(),
      alive: this.status === "lobby",
      late: this.status !== "lobby",
    };
    this.players.set(id, player);
    return player;
  }

  setConnected(playerId, connected, now) {
    const p = this.players.get(playerId);
    if (!p) return;
    p.connected = connected;
    p.offlineSince = connected ? 0 : now;
  }

  // ================= O'yin =================
  start(now) {
    if (this.status !== "lobby" || this.alive().length < MIN_PLAYERS) return false;
    this.status = "countdown";
    this.countdownEndsAt = now + COUNTDOWN_MS;
    this.total = this.alive().length;
    return true;
  }

  /** O'yinchi hali ko'rmagan savollardan eng kam ishlatilgani; hammasini ko'rgan bo'lsa — qaytadan. */
  drawQuestion(player) {
    let pool = this.questions.map((_, i) => i).filter((i) => !player.seen.has(i));
    if (pool.length === 0) {
      player.seen.clear();
      pool = this.questions.map((_, i) => i);
    }
    const least = Math.min(...pool.map((i) => this.usage[i]));
    const index = this.pick(pool.filter((i) => this.usage[i] === least));
    this.usage[index] += 1;
    player.seen.add(index);

    const q = this.questions[index];
    const order = q.options.map((_, i) => i);
    // To'g'ri/Noto'g'ri tartibi o'zgarmaydi, qolganlarida variantlar har safar aralashadi
    if (q.type !== "true_false") {
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.min(i, Math.floor(this.rng() * (i + 1)));
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
    this.seq += 1;
    return { qid: this.seq, index, order };
  }

  giveBomb(bomb, player, now) {
    bomb.holderId = player.id;
    bomb.throwableAt = now + CATCH_MS;
    if (bomb.explodesAt - now < MIN_FUSE_AFTER_THROW_MS && bomb.extensions < MAX_EXTENSIONS) {
      bomb.extensions += 1;
      bomb.explodesAt = now + MIN_FUSE_AFTER_THROW_MS;
    }
  }

  spawnBomb(now) {
    const free = this.free();
    const online = free.filter((p) => p.connected);
    const target = online.length ? this.pick(online) : free.length ? this.pick(free) : null;
    if (!target) return null;
    const [min, max] = FUSE_RANGES[this.speed];
    this.seq += 1;
    const bomb = {
      id: `b${this.seq}`,
      holderId: null,
      startedAt: now,
      explodesAt: now + min + this.rng() * (max - min),
      heatStep: 0,
      extensions: 0,
      throwableAt: 0,
    };
    this.bombs.push(bomb);
    this.giveBomb(bomb, target, now);
    return { type: "spawn", bombId: bomb.id, to: target.id };
  }

  /** O'yinchi bombani tanlagan odamiga otadi. */
  throwBomb(playerId, { bombId, targetId }, now) {
    const bomb = this.bombs.find((b) => b.id === bombId);
    if (this.status !== "playing" || !bomb || bomb.holderId !== playerId || now >= bomb.explodesAt) {
      return { ok: false, code: "CLOSED", events: [] };
    }
    if (now < bomb.throwableAt) return { ok: false, code: "LOCKED", waitMs: bomb.throwableAt - now, events: [] };
    const target = this.free().find((p) => p.id === targetId && p.connected);
    if (!target) return { ok: false, code: "BUSY", events: [] };
    this.giveBomb(bomb, target, now);
    return { ok: true, events: [{ type: "pass", bombId, from: playerId, to: target.id, reason: "throw" }] };
  }

  /** Egasi chiqib ketgan yoki uzilgan bomba tasodifiy onlayn o'yinchiga o'tadi. */
  passBomb(bomb, now, reason) {
    const online = this.free().filter((p) => p.connected);
    if (online.length === 0) return null;
    const from = bomb.holderId;
    const target = this.pick(online);
    this.giveBomb(bomb, target, now);
    return { type: "pass", bombId: bomb.id, from, to: target.id, reason };
  }

  /** `type`: "out" — savolga javob topolmadi, "leave" — o'yindan chiqib ketdi. */
  eliminate(player, type) {
    player.place = this.alive().length;
    player.alive = false;
    this.trials = this.trials.filter((t) => t.playerId !== player.id);
    return { type, playerId: player.id, name: player.name, place: player.place };
  }

  /** Bomba portladi: egasiga bitta savol. */
  explode(bomb, now) {
    const player = this.players.get(bomb.holderId);
    const limitMs = Math.max(TRIAL_MIN_MS, TRIAL_MS - player.correct * TRIAL_STEP_MS);
    this.bombs = this.bombs.filter((b) => b !== bomb);
    this.trials.push({
      id: bomb.id,
      playerId: player.id,
      question: this.drawQuestion(player),
      limitMs,
      endsAt: now + TRIAL_GRACE_MS + limitMs,
    });
    return { type: "explode", bombId: bomb.id, playerId: player.id, name: player.name };
  }

  correctText(trial) {
    const q = this.questions[trial.question.index];
    return q.options[q.correctIndex];
  }

  /** O'yinchi o'yindan butunlay chiqdi (o'zi yoki boshlovchi chiqardi). */
  removePlayer(playerId, now) {
    const player = this.players.get(playerId);
    if (!player) return [];
    const events = [];
    if (player.alive && (this.status === "playing" || this.status === "countdown")) {
      events.push(this.eliminate(player, "leave"));
      this.releaseBomb(playerId, now, events);
      this.players.delete(playerId);
      this.finishIfDone(events);
      if (this.status === "playing") this.fillBombs(now, RESPAWN_MS);
    } else {
      this.players.delete(playerId);
    }
    return events;
  }

  releaseBomb(playerId, now, events) {
    const bomb = this.bombOf(playerId);
    if (!bomb) return;
    const passed = this.passBomb(bomb, now, "left");
    if (passed) events.push(passed);
    else this.bombs = this.bombs.filter((b) => b !== bomb);
  }

  finishIfDone(events) {
    if (this.status !== "playing" && this.status !== "countdown") return;
    const alive = this.alive();
    if (alive.length > 1) return;
    this.status = "ended";
    this.bombs = [];
    this.trials = [];
    this.spawnAt = [];
    this.winnerId = alive[0]?.id || null;
    if (alive[0]) alive[0].place = 1;
    events.push({ type: "end", winnerId: this.winnerId });
  }

  answer(playerId, { qid, choice }, now) {
    const player = this.players.get(playerId);
    const trial = this.trialOf(playerId);
    if (this.status !== "playing" || !trial || trial.question.qid !== qid || now >= trial.endsAt) {
      return { ok: false, code: "CLOSED", events: [] };
    }
    const { index, order } = trial.question;
    if (!Number.isInteger(choice) || choice < 0 || choice >= order.length) {
      return { ok: false, code: "INVALID", events: [] };
    }
    const correctChoice = order.indexOf(this.questions[index].correctIndex);
    const correct = choice === correctChoice;
    const answer = this.correctText(trial);
    const events = [];
    if (correct) {
      player.correct += 1;
      this.trials = this.trials.filter((t) => t !== trial);
      events.push({ type: "saved", playerId, name: player.name, answer });
    } else {
      player.wrong += 1;
      events.push({ ...this.eliminate(player, "out"), answer });
      this.finishIfDone(events);
    }
    if (this.status === "playing") this.fillBombs(now, RESPAWN_MS);
    return { ok: true, correct, correctChoice, events };
  }

  /** Vaqti kelgan hamma narsani bajaradi va sodir bo'lgan hodisalarni qaytaradi. */
  tick(now) {
    const events = [];
    if (this.status === "countdown" && now >= this.countdownEndsAt) {
      this.status = "playing";
      events.push({ type: "start" });
      this.fillBombs(now, 0);
    }
    if (this.status !== "playing") return events;

    for (const player of this.alive()) {
      if (player.connected || !player.offlineSince) continue;
      if (now - player.offlineSince >= PLAYER_OFFLINE_MS) {
        events.push(this.eliminate(player, "leave"));
        this.releaseBomb(player.id, now, events);
        this.finishIfDone(events);
        if (this.status !== "playing") return events;
      } else if (now - player.offlineSince >= HOLDER_OFFLINE_MS) {
        const bomb = this.bombOf(player.id);
        const passed = bomb && this.passBomb(bomb, now, "offline");
        if (passed) events.push(passed);
      }
    }

    for (const trial of [...this.trials]) {
      if (now < trial.endsAt) continue;
      const answer = this.correctText(trial);
      events.push({ ...this.eliminate(this.players.get(trial.playerId), "out"), answer, late: true });
      this.finishIfDone(events);
      if (this.status !== "playing") return events;
    }

    for (const bomb of [...this.bombs]) {
      if (now >= bomb.explodesAt) {
        events.push(this.explode(bomb, now));
        continue;
      }
      const step = Math.floor(((now - bomb.startedAt) / (bomb.explodesAt - bomb.startedAt)) * HEAT_STEPS);
      if (step > bomb.heatStep) {
        bomb.heatStep = step;
        events.push({ type: "heat", bombId: bomb.id });
      }
    }

    this.fillBombs(now, RESPAWN_MS);
    const due = this.spawnAt.filter((t) => t <= now);
    this.spawnAt = this.spawnAt.filter((t) => t > now);
    for (let i = 0; i < due.length && this.bombs.length < bombCountFor(this.alive().length); i++) {
      const spawned = this.spawnBomb(now);
      if (spawned) events.push(spawned);
    }
    return events;
  }

  fillBombs(now, delay) {
    const missing = bombCountFor(this.alive().length) - this.bombs.length - this.trials.length - this.spawnAt.length;
    for (let i = 0; i < missing; i++) this.spawnAt.push(now + delay + i * 500);
  }

  /** Keyingi `tick` qachon kerak (ms, mutlaq) yoki null. */
  nextWakeAt(now) {
    if (this.status === "countdown") return this.countdownEndsAt;
    if (this.status !== "playing") return null;
    const times = [...this.spawnAt, ...this.trials.map((t) => t.endsAt)];
    for (const b of this.bombs) {
      // +1 ms: yaxlitlash tufayli bosqich boshlanmasdan uyg'onib qolmaslik uchun
      const nextHeatAt = b.startedAt + ((b.explodesAt - b.startedAt) * (b.heatStep + 1)) / HEAT_STEPS + 1;
      times.push(Math.min(nextHeatAt, b.explodesAt));
      const holder = this.players.get(b.holderId);
      if (holder && !holder.connected) {
        // Bomba o'tkaziladigan odam hozircha yo'q bo'lsa, har soniyada qayta uriniladi (to'xtovsiz emas)
        times.push(Math.max(holder.offlineSince + HOLDER_OFFLINE_MS, now + 1000 * Number(now >= holder.offlineSince + HOLDER_OFFLINE_MS)));
      }
    }
    for (const p of this.alive()) if (!p.connected) times.push(p.offlineSince + PLAYER_OFFLINE_MS);
    return times.length ? Math.min(...times) : null;
  }

  // ================= Mijozga yuboriladigan ko'rinishlar =================
  /** Hammaga: chiqib ketganlar ro'yxatda yo'q, to'g'ri javob va portlash vaqti ham yo'q. */
  publicState(now) {
    const ended = this.status === "ended";
    return {
      status: this.status,
      now,
      countdownEndsAt: this.countdownEndsAt,
      total: this.total,
      winnerId: this.winnerId,
      bombs: this.bombs.map((b) => {
        const heat = b.heatStep / HEAT_STEPS;
        return { id: b.id, holderId: b.holderId, heat, stage: heat >= CRITICAL_HEAT ? 2 : heat >= HOT_HEAT ? 1 : 0 };
      }),
      trials: this.trials.map((t) => ({
        id: t.id,
        playerId: t.playerId,
        ...this.questionView(t),
        limitMs: t.limitMs,
        endsAt: t.endsAt,
      })),
      players: this.alive().map(({ id, name, avatar, connected }) => ({ id, name, avatar, connected })),
      ...(ended ? { results: this.results() } : {}),
    };
  }

  results() {
    return [...this.players.values()]
      .filter((p) => p.place)
      .sort((a, b) => a.place - b.place)
      .map(({ id, name, avatar, place, correct, wrong }) => ({ id, name, avatar, place, correct, wrong }));
  }

  /** Yangilanmagan (eski) sahifalar uchun: savol o'yinchining o'ziga alohida ham yuboriladi. */
  questionFor(playerId) {
    const trial = this.trialOf(playerId);
    return trial ? { id: trial.id, ...this.questionView(trial) } : null;
  }

  /** Savol ko'rinishi: to'g'ri javobsiz. */
  questionView(trial) {
    const q = this.questions[trial.question.index];
    return {
      qid: trial.question.qid,
      text: q.text,
      type: q.type,
      options: trial.question.order.map((i) => q.options[i]),
    };
  }

  meState(playerId) {
    const p = this.players.get(playerId);
    if (!p) return null;
    const { id, name, avatar, alive, late, place, correct, wrong } = p;
    return { id, name, avatar, alive, late, place, correct, wrong };
  }
}

function freshStats() {
  return { alive: true, late: false, place: 0, correct: 0, wrong: 0, seen: new Set() };
}
