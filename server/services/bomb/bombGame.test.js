import test from "node:test";
import assert from "node:assert/strict";
import {
  BombGame,
  COUNTDOWN_MS,
  HOLDER_OFFLINE_MS,
  MAX_PLAYERS,
  PLAYER_OFFLINE_MS,
  WRONG_LOCK_MS,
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
const rightChoice = (game, bomb) => bomb.question.order.indexOf(game.questions[bomb.question.index].correctIndex);
const submit = (game, bomb, choice, now) =>
  game.answer(bomb.holderId, { bombId: bomb.id, qid: bomb.question.qid, choice }, now);

test("bombalar soni o'yinchilar soniga qarab", () => {
  assert.deepEqual([1, 2, 8, 9, 30, 60].map(bombCountFor), [0, 1, 1, 2, 4, 6]);
});

test("bitta o'yinchi bilan boshlanmaydi", () => {
  assert.equal(makeGame(1, { start: false }).start(0), false);
});

test("to'g'ri javob bombani boshqaga o'tkazadi, darhol bergan odamga qaytmaydi", () => {
  const game = makeGame(4);
  const [bomb] = game.bombs;
  const first = bomb.holderId;
  const res = submit(game, bomb, rightChoice(game, bomb), T0);
  assert.equal(res.correct, true);
  assert.equal(res.events[0].type, "pass");
  assert.notEqual(bomb.holderId, first);
  submit(game, bomb, rightChoice(game, bomb), T0 + 1);
  assert.notEqual(bomb.holderId, first);
});

test("xato javob: bomba qoladi, savol almashadi va qisqa blok", () => {
  const game = makeGame(4);
  const [bomb] = game.bombs;
  const holder = bomb.holderId;
  const { qid, index } = bomb.question;
  const res = submit(game, bomb, (rightChoice(game, bomb) + 1) % 4, T0);
  assert.equal(res.correct, false);
  assert.equal(bomb.holderId, holder);
  assert.notEqual(bomb.question.index, index);
  assert.equal(game.answer(holder, { bombId: bomb.id, qid, choice: 0 }, T0).code, "CLOSED", "eski savolga javob o'tmaydi");
  assert.equal(submit(game, bomb, 0, T0 + 10).code, "LOCKED");
  assert.equal(submit(game, bomb, rightChoice(game, bomb), T0 + WRONG_LOCK_MS).ok, true);
});

test("bombasi yo'q o'yinchi javob bera olmaydi; portlash vaqti o'tgan javob ham o'tmaydi", () => {
  const game = makeGame(4);
  const [bomb] = game.bombs;
  const other = game.alive().find((p) => p.id !== bomb.holderId);
  assert.equal(game.answer(other.id, { bombId: bomb.id, qid: bomb.question.qid, choice: 0 }, T0).ok, false);
  assert.equal(submit(game, bomb, rightChoice(game, bomb), bomb.explodesAt).code, "CLOSED");
});

test("portlagan o'yinchi qolganlarning ro'yxatida ko'rinmaydi, o'zi esa o'rnini biladi", () => {
  const game = makeGame(4);
  const [bomb] = game.bombs;
  const victim = bomb.holderId;
  const events = game.tick(bomb.explodesAt);
  assert.equal(events.find((e) => e.type === "explode").playerId, victim);
  assert.ok(!game.publicState(0).players.some((p) => p.id === victim));
  assert.deepEqual([game.meState(victim).alive, game.meState(victim).place], [false, 4]);
  assert.equal(game.questionFor(victim, 0), null);
});

test("mijozga portlash vaqti va to'g'ri javob yuborilmaydi", () => {
  const game = makeGame(4);
  const json = JSON.stringify([game.publicState(T0), game.questionFor(game.bombs[0].holderId, T0)]);
  assert.ok(!/explodesAt|hotAt|correctIndex|"order"|extensions/.test(json));
  assert.ok(!("options" in game.publicState(T0).bombs[0]), "variantlar faqat bomba egasiga");
});

test("bomba uzilgan o'yinchidan boshqaga o'tadi, qaytmasa o'yinchi chiqariladi", () => {
  const game = makeGame(4);
  const [bomb] = game.bombs;
  bomb.explodesAt = bomb.hotAt = T0 + 1e6;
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
  game.tick(game.bombs[0].explodesAt);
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
      const holders = game.bombs.map((b) => b.holderId);
      assert.equal(new Set(holders).size, holders.length);
      assert.ok(holders.every((id) => game.players.get(id).alive));
      for (const bomb of [...game.bombs]) {
        if (rng() < 0.3) submit(game, bomb, rng() < 0.7 ? rightChoice(game, bomb) : 1, now);
      }
      // Vaqti-vaqti bilan kimdir o'zi chiqib ketadi
      if (rng() < 0.01) game.removePlayer(game.alive()[0].id, now);
    }
    assert.equal(game.status, "ended", `${count} kishilik o'yin tugadi`);
    assert.equal(game.alive().length, 1);
    assert.equal(game.winnerId, game.alive()[0].id);
    const places = game.results().map((r) => r.place);
    assert.equal(new Set(places).size, places.length);
    assert.equal(places[0], 1);
    assert.ok(now < 20 * 60 * 1000, `${count} kishi: ${Math.round(now / 1000)} s`);
  }
});
