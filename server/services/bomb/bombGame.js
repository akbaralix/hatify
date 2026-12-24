/**
 * "Bomba" o'yini qoidalari — sof modul (tarmoq, baza va taymersiz; vaqt va tasodif tashqaridan beriladi).
 *
 * Qoida: bomba kimda bo'lsa, unga savol tushadi. To'g'ri javob — bomba boshqa o'yinchiga uchadi,
 * xato javob — qisqa kutish va yangi savol. Bomba kimda portlasa, u darhol chiqadi: qolganlarning
 * ro'yxatidan yo'qoladi va o'yinni tomoshabin sifatida ko'radi. Oxirgi qolgan o'yinchi — g'olib.
 *
 * Portlash vaqti (`explodesAt`) mijozga hech qachon yuborilmaydi — faqat bosqich (0, 1, 2).
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 60;
export const COUNTDOWN_MS = 4200;
export const WRONG_LOCK_MS = 2500;
/** Portlashdan keyin yangi bomba shuncha vaqtdan so'ng chiqadi (animatsiya tugashi uchun). */
export const RESPAWN_MS = 2800;
/** Bombani yangi olgan o'yinchida savolni o'qishga kamida shuncha vaqt bo'ladi. */
export const MIN_HOLD_MS = 6000;
/** Yuqoridagi yengillik bitta bombada ko'pi bilan shuncha marta — bomba cheksiz aylanmasin. */
const MAX_EXTENSIONS = 3;
const PLAYERS_PER_BOMB = 8;
const MAX_BOMBS = 6;
const HOT_FRACTION = 0.5;
const CRITICAL_MS = 5000;
/** Bombasi bor o'yinchi uzilsa, bomba shuncha kutib boshqaga o'tadi. */
export const HOLDER_OFFLINE_MS = 3000;
/** O'yin davomida shuncha vaqt qaytmagan o'yinchi chiqarib yuboriladi. */
export const PLAYER_OFFLINE_MS = 25000;

/** Bomba necha soniyada portlashi: [eng kami, eng ko'pi]. */
export const FUSE_RANGES = Object.freeze({
  fast: [12000, 24000],
  normal: [18000, 38000],
  slow: [30000, 60000],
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

  // ================= Lobbi =================
  toLobby() {
    this.status = "lobby";
    this.countdownEndsAt = 0;
    this.bombs = [];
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

  /** O'yinchi hali ko'rmagan savollardan eng kam ishlatilgani; hammasini ko'rgan bo'lsa — hozirgisidan boshqasi. */
  drawQuestion(player, exceptIndex = -1) {
    let pool = this.questions.map((_, i) => i).filter((i) => !player.seen.has(i));
    if (pool.length === 0) {
      player.seen.clear();
      pool = this.questions.map((_, i) => i).filter((i) => i !== exceptIndex);
      if (pool.length === 0) pool = [0];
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
    bomb.lastHolderId = bomb.holderId;
    bomb.holderId = player.id;
    bomb.lockedUntil = 0;
    bomb.question = this.drawQuestion(player);
    if (bomb.explodesAt - now < MIN_HOLD_MS && bomb.extensions < MAX_EXTENSIONS) {
      bomb.extensions += 1;
      bomb.explodesAt = now + MIN_HOLD_MS;
    }
  }

  /** Bomba kimga o'tadi: bombasi yo'q, imkon bo'lsa onlayn va hozirgina bergan odam emas. */
  nextHolder(bomb) {
    const free = this.alive().filter((p) => p.id !== bomb.holderId && !this.bombOf(p.id));
    const online = free.filter((p) => p.connected);
    if (online.length === 0) return null;
    const fresh = online.filter((p) => p.id !== bomb.lastHolderId);
    return this.pick(fresh.length ? fresh : online);
  }

  spawnBomb(now) {
    const free = this.alive().filter((p) => !this.bombOf(p.id));
    const online = free.filter((p) => p.connected);
    const target = online.length ? this.pick(online) : free.length ? this.pick(free) : null;
    if (!target) return null;
    const [min, max] = FUSE_RANGES[this.speed];
    const fuse = min + this.rng() * (max - min);
    this.seq += 1;
    const bomb = {
      id: `b${this.seq}`,
      holderId: null,
      lastHolderId: null,
      explodesAt: now + fuse,
      hotAt: now + fuse * HOT_FRACTION,
      stage: 0,
      extensions: 0,
      lockedUntil: 0,
      question: null,
    };
    this.bombs.push(bomb);
    this.giveBomb(bomb, target, now);
    return { type: "spawn", bombId: bomb.id, to: target.id };
  }

  passBomb(bomb, now, reason) {
    const target = this.nextHolder(bomb);
    if (!target) return null;
    const from = bomb.holderId;
    this.giveBomb(bomb, target, now);
    return { type: "pass", bombId: bomb.id, from, to: target.id, reason };
  }

  eliminate(player, reason) {
    player.place = this.alive().length;
    player.alive = false;
    return { type: reason === "bomb" ? "explode" : "leave", playerId: player.id, name: player.name, place: player.place };
  }

  /** O'yinchi o'yindan butunlay chiqdi (o'zi yoki boshlovchi chiqardi). */
  removePlayer(playerId, now) {
    const player = this.players.get(playerId);
    if (!player) return [];
    const events = [];
    if (player.alive && (this.status === "playing" || this.status === "countdown")) {
      events.push(this.eliminate(player, "left"));
      this.releaseBomb(playerId, now, events);
      this.players.delete(playerId);
      this.finishIfDone(events);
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
    this.spawnAt = [];
    this.winnerId = alive[0]?.id || null;
    if (alive[0]) alive[0].place = 1;
    events.push({ type: "end", winnerId: this.winnerId });
  }

  answer(playerId, { bombId, qid, choice }, now) {
    const player = this.players.get(playerId);
    const bomb = this.bombs.find((b) => b.id === bombId);
    if (this.status !== "playing" || !player?.alive || !bomb || bomb.holderId !== playerId || bomb.question.qid !== qid) {
      return { ok: false, code: "CLOSED", events: [] };
    }
    // Taymer hali ishlamagan bo'lsa ham portlash vaqti o'tgan — javob qabul qilinmaydi
    if (now >= bomb.explodesAt) return { ok: false, code: "CLOSED", events: [] };
    if (now < bomb.lockedUntil) return { ok: false, code: "LOCKED", events: [] };
    const { index, order } = bomb.question;
    if (!Number.isInteger(choice) || choice < 0 || choice >= order.length) {
      return { ok: false, code: "INVALID", events: [] };
    }

    const correctChoice = order.indexOf(this.questions[index].correctIndex);
    const correct = choice === correctChoice;
    if (!correct) {
      player.wrong += 1;
      bomb.lockedUntil = now + WRONG_LOCK_MS;
      bomb.question = this.drawQuestion(player, index);
      return { ok: true, correct, correctChoice, events: [{ type: "wrong", bombId, playerId }] };
    }
    player.correct += 1;
    const passed = this.passBomb(bomb, now, "answer");
    // Boshqa hech kim onlayn emas — bomba qo'lda qoladi, yangi savol beriladi
    if (!passed) bomb.question = this.drawQuestion(player, index);
    return { ok: true, correct, correctChoice, events: passed ? [passed] : [] };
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
        events.push(this.eliminate(player, "left"));
        this.releaseBomb(player.id, now, events);
        this.finishIfDone(events);
        if (this.status !== "playing") return events;
      } else if (now - player.offlineSince >= HOLDER_OFFLINE_MS) {
        const bomb = this.bombOf(player.id);
        const passed = bomb && this.passBomb(bomb, now, "offline");
        if (passed) events.push(passed);
      }
    }

    for (const bomb of [...this.bombs]) {
      if (now >= bomb.explodesAt) {
        this.bombs = this.bombs.filter((b) => b !== bomb);
        events.push({ ...this.eliminate(this.players.get(bomb.holderId), "bomb"), bombId: bomb.id });
        this.finishIfDone(events);
        if (this.status !== "playing") return events;
        continue;
      }
      const stage = bomb.explodesAt - now <= CRITICAL_MS ? 2 : now >= bomb.hotAt ? 1 : 0;
      if (stage > bomb.stage) {
        bomb.stage = stage;
        events.push({ type: "stage", bombId: bomb.id, stage });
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
    const missing = bombCountFor(this.alive().length) - this.bombs.length - this.spawnAt.length;
    for (let i = 0; i < missing; i++) this.spawnAt.push(now + delay + i * 500);
  }

  /** Keyingi `tick` qachon kerak (ms, mutlaq) yoki null. */
  nextWakeAt(now) {
    if (this.status === "countdown") return this.countdownEndsAt;
    if (this.status !== "playing") return null;
    const times = [...this.spawnAt];
    for (const b of this.bombs) {
      if (b.stage < 1) times.push(b.hotAt);
      if (b.stage < 2) times.push(b.explodesAt - CRITICAL_MS);
      times.push(b.explodesAt);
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
      bombs: this.bombs.map((b) => ({
        id: b.id,
        holderId: b.holderId,
        stage: b.stage,
        text: this.questions[b.question.index].text,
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

  /** Faqat bombani ushlab turgan o'yinchiga: savol va variantlar. */
  questionFor(playerId, now) {
    const bomb = this.status === "playing" ? this.bombOf(playerId) : null;
    if (!bomb) return null;
    const q = this.questions[bomb.question.index];
    return {
      bombId: bomb.id,
      qid: bomb.question.qid,
      text: q.text,
      type: q.type,
      options: bomb.question.order.map((i) => q.options[i]),
      lockMs: Math.max(0, bomb.lockedUntil - now),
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
