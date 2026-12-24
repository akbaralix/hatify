import test from "node:test";
import assert from "node:assert/strict";
import {
  BombGame,
  CATCH_MS,
  COUNTDOWN_MS,
  HOLDER_OFFLINE_MS,
  MAX_PLAYERS,
  PLAYER_OFFLINE_MS,
  RESPAWN_MS,
  TRIAL_MS,
  bombCountFor,
} from "./bombGame.js";

const questions = Array.from({ length: 6 }, (_, i) => ({
  text: `Savol ${i}`,
  type: "quiz",
  options: ["to'g'ri", "b", "c", "d"],
  correctIndex: 0,
}));

/** Takrorlanadigan tasodif (LCG): test har safar bir xil o'tadi. */
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function makeGame(count, { seed = 1, start = true } = {}) {
  const game = new BombGame({ questions, rng: seeded(seed) });
  for (let i = 0; i < count; i++) game.addPlayer({ id: `p${i}`, name: `O'yinchi ${i}`, avatar: "" });
  if (start) {
    assert.equal(game.start(0), true);
    game.tick(COUNTDOWN_MS); // o'yin boshlanadi, bombalar navbatga qo'yiladi
    game.tick(COUNTDOWN_MS + 5000);
  }
  return game;
}
const T0 = COUNTDOWN_MS + 5000;
const rightChoice = (game, trial) => trial.question.order.indexOf(game.questions[trial.question.index].correctIndex);
const submit = (game, trial, choice, now) => game.answer(trial.playerId, { qid: trial.question.qid, choice }, now);
/** Birinchi bombani egasining qo'lida portlatadi. */
function blowUp(game) {
  const [bomb] = game.bombs;
  const now = bomb.explodesAt;
  const events = game.tick(now);
  return { now, events, trial: game.trials[0], victim: bomb.holderId };
}

test("bombalar soni o'yinchilar soniga qarab", () => {
  assert.deepEqual([1, 2, 8, 9, 30, 60].map(bombCountFor), [0, 1, 2, 2, 6, 8]);
});

test("bitta o'yinchi bilan boshlanmaydi", () => {
  assert.equal(makeGame(1, { start: false }).start(0), false);
});

test("o'yinchi bombani tanlagan odamiga otadi", () => {
  const game = makeGame(4);
  const [bomb] = game.bombs;
  const from = bomb.holderId;
  const target = game.free()[1];
  const res = game.throwBomb(from, { bombId: bomb.id, targetId: target.id }, T0);
  assert.deepEqual([res.ok, res.events[0].type, bomb.holderId], [true, "pass", target.id]);
  assert.equal(game.throwBomb(from, { bombId: bomb.id, targetId: target.id }, T0).code, "CLOSED", "bomba endi unda emas");
  const early = game.throwBomb(target.id, { bombId: bomb.id, targetId: from }, T0 + 1);
  assert.deepEqual([early.code, early.waitMs], ["LOCKED", CATCH_MS - 1]);
  assert.equal(game.throwBomb(target.id, { bombId: bomb.id, targetId: from }, T0 + CATCH_MS).ok, true, "qaytarib otsa bo'ladi");
});

test("bandga, o'ziga, uzilganga yoki yo'q odamga otib bo'lmaydi", () => {
  const game = makeGame(9);
  const [a, b] = game.bombs;
  const off = game.free()[0];
  game.setConnected(off.id, false, T0);
  for (const targetId of [b.holderId, a.holderId, off.id, "yo'q", undefined]) {
    assert.equal(game.throwBomb(a.holderId, { bombId: a.id, targetId }, T0).code, "BUSY");
  }
});

test("otishlar bombani cheksiz uzaytirmaydi", () => {
  const game = makeGame(3);
  const [bomb] = game.bombs;
  let now = bomb.explodesAt - 100;
  const limit = now + 10000;
  while (now < bomb.explodesAt && now < limit) {
    game.throwBomb(bomb.holderId, { bombId: bomb.id, targetId: game.free()[0].id }, now);
    now += CATCH_MS;
  }
  assert.ok(now < limit);
});

test("bomba vaqt o'tgan sari qizaradi", () => {
  const game = makeGame(4);
  const [bomb] = game.bombs;
  const heats = [];
  for (let now = T0; now < bomb.explodesAt; now = game.nextWakeAt(now)) {
    game.tick(now);
    heats.push(game.publicState(now).bombs[0].heat);
  }
  assert.deepEqual(heats, [...heats].sort((x, y) => x - y));
  assert.equal(heats.at(-1), 0.9);
});

test("portlaganda darhol chiqmaydi: bitta savol, topsa qoladi", () => {
  const game = makeGame(4);
  const { now, events, trial, victim } = blowUp(game);
  assert.deepEqual(events.map((e) => e.type), ["explode"]);
  assert.equal(trial.playerId, victim);
  assert.equal(game.meState(victim).alive, true);
  assert.equal(game.free().some((p) => p.id === victim), false);
  const other = game.free()[0].id;
  assert.equal(game.answer(other, { qid: trial.question.qid, choice: 0 }, now).code, "CLOSED", "boshqalar javob bera olmaydi");
  const res = submit(game, trial, rightChoice(game, trial), now + 1000);
  assert.deepEqual([res.correct, res.events[0].type, game.alive().length], [true, "saved", 4]);
  assert.ok(game.tick(now + 1000 + RESPAWN_MS).some((e) => e.type === "spawn"), "yangi bomba chiqadi");
});

test("xato javob yoki kechikish — o'yindan chiqadi, qolganlarga ko'rinmaydi", () => {
  for (const late of [false, true]) {
    const game = makeGame(4);
    const { now, trial, victim } = blowUp(game);
    const events = late
      ? game.tick(trial.endsAt)
      : submit(game, trial, (rightChoice(game, trial) + 1) % 4, now + 1000).events;
    const out = events.find((e) => e.type === "out");
    assert.deepEqual([out.playerId, out.place, out.answer], [victim, 4, "to'g'ri"]);
    assert.ok(!game.publicState(0).players.some((p) => p.id === victim));
    assert.deepEqual([game.meState(victim).alive, game.questionFor(victim)], [false, null]);
    assert.equal(submit(game, trial, 0, now + 2000).code, "CLOSED");
  }
});

test("savol paytida o'yinchi chiqib ketsa ham o'yin davom etadi", () => {
  const game = makeGame(4);
  const { now, victim } = blowUp(game);
  game.removePlayer(victim, now + 100);
  assert.deepEqual([game.status, game.trials.length], ["playing", 0]);
  assert.ok(game.tick(game.nextWakeAt(now + 100)).some((e) => e.type === "spawn"));
});

test("har omon qolganda savol vaqti qisqaradi", () => {
  const game = makeGame(4);
  const { trial } = blowUp(game);
  assert.equal(trial.limitMs, TRIAL_MS);
  const again = makeGame(4);
  again.players.get(again.bombs[0].holderId).correct = 2;
  assert.ok(blowUp(again).trial.limitMs < TRIAL_MS);
});

test("mijozga portlash vaqti va to'g'ri javob yuborilmaydi", () => {
  const game = makeGame(4);
  const json = JSON.stringify([game.publicState(T0), blowUp(game).now && [], game.publicState(T0), game.questionFor(game.trials[0].playerId)]);
  assert.ok(!/explodesAt|startedAt|correctIndex|"order"|extensions/.test(json));
  const [shown] = game.publicState(T0).trials;
  assert.deepEqual([shown.options.length, typeof shown.qid], [4, "number"], "savol va variantlar hammaga ko'rinadi");
});

test("bomba uzilgan o'yinchidan boshqaga o'tadi, qaytmasa o'yinchi chiqariladi", () => {
  const game = makeGame(4);
  const [bomb] = game.bombs;
  bomb.explodesAt = T0 + 1e6;
  const gone = bomb.holderId;
  game.setConnected(gone, false, T0);
  assert.ok(game.nextWakeAt(T0) <= T0 + HOLDER_OFFLINE_MS);
  assert.equal(game.tick(T0 + HOLDER_OFFLINE_MS)[0].reason, "offline");
  assert.notEqual(bomb.holderId, gone);
  assert.ok(game.tick(T0 + PLAYER_OFFLINE_MS).some((e) => e.type === "leave" && e.playerId === gone));
});

test("hamma uzilgan bo'lsa taymer to'xtovsiz aylanmaydi", () => {
  const game = makeGame(4);
  for (const p of game.alive()) game.setConnected(p.id, false, T0);
  const now = T0 + HOLDER_OFFLINE_MS;
  game.tick(now);
  assert.ok(game.nextWakeAt(now) > now);
});

test("kech kelgan tomoshabin bo'ladi va keyingi o'yinda qatnashadi", () => {
  const game = makeGame(2);
  const late = game.addPlayer({ id: "late", name: "O'yinchi 0", avatar: "" });
  assert.equal(late.name, "O'yinchi 0 2", "bir xil ism raqam bilan ajratiladi");
  assert.equal(late.alive, false);
  const { now, trial } = blowUp(game);
  submit(game, trial, (rightChoice(game, trial) + 1) % 4, now);
  assert.equal(game.status, "ended");
  assert.ok(!game.results().some((r) => r.id === "late"));
  game.toLobby();
  assert.equal(game.alive().length, 3);
});

test("xona chegarasi", () => {
  const game = makeGame(MAX_PLAYERS, { start: false });
  assert.equal(game.addPlayer({ id: "x", name: "x", avatar: "" }), null);
});

test("to'liq o'yinlar: har doim bitta g'olib, o'rinlar takrorlanmaydi, bomba egalari har xil", () => {
  for (const [seed, count] of [[1, 2], [2, 3], [3, 9], [4, 30], [5, 60], [6, 17]]) {
    const game = makeGame(count, { seed, start: false });
    const rng = seeded(seed + 100);
    let now = 0;
    game.start(now);
    for (let step = 0; step < 20000 && game.status !== "ended"; step++) {
      const wake = game.nextWakeAt(now);
      assert.notEqual(wake, null);
      now = Math.min(Math.max(wake, now + 1), now + 1500);
      game.tick(now);
      if (game.status !== "playing") continue;
      const holders = [...game.bombs.map((b) => b.holderId), ...game.trials.map((t) => t.playerId)];
      assert.equal(new Set(holders).size, holders.length);
      assert.ok(holders.every((id) => game.players.get(id).alive));
      for (const bomb of [...game.bombs]) {
        const targets = game.free();
        if (rng() < 0.5 && targets.length) game.throwBomb(bomb.holderId, { bombId: bomb.id, targetId: targets[Math.floor(rng() * targets.length)].id }, now);
      }
      for (const trial of [...game.trials]) {
        if (rng() < 0.3) submit(game, trial, rng() < 0.6 ? rightChoice(game, trial) : 1, now);
      }
      if (game.status !== "playing") continue;
      // Vaqti-vaqti bilan kimdir o'zi chiqib ketadi
      if (rng() < 0.01) game.removePlayer(game.alive()[0].id, now);
    }
    assert.equal(game.status, "ended", `${count} kishilik o'yin tugadi`);
    assert.equal(game.alive().length, 1);
    assert.equal(game.winnerId, game.alive()[0].id);
    const places = game.results().map((r) => r.place);
    assert.equal(new Set(places).size, places.length);
    assert.equal(places[0], 1);
    if (process.env.SHOW) console.log(count, Math.round(now / 1000));
    assert.ok(now < 25 * 60 * 1000, `${count} kishi: ${Math.round(now / 1000)} s`);
  }
});
