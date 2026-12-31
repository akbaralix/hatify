import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { io as connect } from "socket.io-client";
import { JWT_SECRET } from "../config/env.js";
import GameSession from "../db/Quiz/GameSession.js";
import { clearSessionTimers, initSocketIO } from "./gameSocket.js";
import { discardLiveSession, getLiveSession } from "./liveSessionStore.js";

const { ObjectId } = mongoose.Types;
const HOST = new ObjectId();
const next = (socket, event) => new Promise((resolve) => socket.once(event, resolve));

/** Bazasiz jonli o'yin: extra — ulanmagan qo'shimcha o'yinchilar (katta o'yin yo'lini tekshirish uchun). */
async function openGame(t, extra = 0) {
  const _id = new ObjectId();
  const sessionId = String(_id);
  const questions = [{ text: "2 + 2?", options: ["4", "5"], correctIndex: 0, timeLimit: 30, points: 1000 }];
  const players = Array.from({ length: extra }, (_, i) => ({ _id: new ObjectId(), name: `Bot ${i}`, playerToken: `t${i}`, connected: false, score: 0, answers: [] }));
  const doc = { _id, host: HOST, pin: "123456", status: "waiting", currentQuestion: -1, players, quizSnapshot: { title: "Sinov", questions } };
  t.mock.method(GameSession, "findById", () => ({ lean: async () => doc }));
  t.mock.method(GameSession.collection, "updateOne", async () => {});
  const session = await getLiveSession(sessionId);

  const server = http.createServer();
  const io = new Server(server);
  initSocketIO(io);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await io.close();
    clearSessionTimers(sessionId);
    discardLiveSession(sessionId);
  });

  const open = async (userId) => {
    const token = userId && jwt.sign({ userId: String(userId) }, JWT_SECRET);
    const socket = connect(`http://127.0.0.1:${server.address().port}`, { transports: ["websocket"], forceNew: true, reconnection: false, auth: { token } });
    t.after(() => socket.close());
    await next(socket, "connect");
    return socket;
  };
  const join = async (data) => {
    const socket = await open();
    const log = [];
    socket.onAny((event, payload) => log.push({ event, payload }));
    const reply = next(socket, "player:joined");
    socket.emit("player:join", { sessionId, playerToken: "", ...data });
    return { socket, log, joined: await reply };
  };
  const answer = async ({ socket, joined }, chosenIndex) => {
    const reply = next(socket, "player:answer:ok");
    socket.emit("player:answer", { sessionId, playerId: joined.playerId, playerToken: joined.playerToken, questionIndex: 0, chosenIndex });
    return reply;
  };
  const host = await open(HOST);
  host.emit("host:join", { sessionId });
  await next(host, "host:joined");
  const startQuestion = () => {
    session.status = "question";
    session.currentQuestion = 0;
    session.questionStartedAt = new Date();
    session.questionEndsAt = new Date(Date.now() + 30_000);
  };
  return { session, sessionId, host, join, answer, startQuestion };
}

for (const [size, extra] of [["kichik", 0], ["katta", 60]]) {
  test(`${size} o'yin: natija faqat savol yopilganda ma'lum bo'ladi`, { timeout: 15_000 }, async (t) => {
    const { session, join, answer, startQuestion } = await openGame(t, extra);
    const ali = await join({ name: "Ali" });
    const vali = await join({ name: "Vali" });
    startQuestion();

    assert.deepEqual(await answer(ali, 0), { questionIndex: 0 }, "to'g'ri javobga faqat tasdiq");
    assert.deepEqual(await answer(ali, 0), { questionIndex: 0 }, "takroriy javobga ham");

    // Qayta ulanish: ball, tarix va myAnswer orqali ham bilinmaydi
    const again = await join({ playerId: ali.joined.playerId, playerToken: ali.joined.playerToken, name: "Ali" });
    assert.equal(again.joined.hasAnswered, true);
    assert.equal(again.joined.chosenIndex, 0);
    assert.equal(again.joined.score, 0);
    assert.equal(again.joined.myAnswer, null);
    assert.deepEqual(again.joined.myAnswerHistory, []);
    assert.doesNotMatch(JSON.stringify(again.joined), /isCorrect|pointsEarned|correctIndex/);

    const ended = [next(again.socket, "question:ended"), next(vali.socket, "question:ended")];
    assert.deepEqual(await answer(vali, 1), { questionIndex: 0 }, "noto'g'ri javobga ham xuddi shu tasdiq");
    await Promise.all(ended);
    assert.equal(session.status, "answer");

    for (const [player, isCorrect, rank] of [[again, true, 1], [vali, false, 2]]) {
      const names = player.log.map((e) => e.event);
      const at = names.lastIndexOf("player:answer:ok");
      const { payload } = player.log[at];
      assert.ok(at < names.indexOf("question:ended"), "natija question:ended dan oldin keladi");
      assert.equal(payload.isCorrect, isCorrect);
      assert.equal(payload.pointsEarned > 0, isCorrect);
      assert.equal(payload.score, payload.pointsEarned);
      assert.equal(payload.rank, rank);
    }
  });
}

test("boshlovchi savolni vaqtidan oldin yopadi, boshqa hech kim yopa olmaydi", { timeout: 15_000 }, async (t) => {
  const { session, sessionId, host, join, answer, startQuestion } = await openGame(t);
  const skip = (socket, questionIndex) => socket.emitWithAck("host:skip-question", { sessionId, questionIndex });
  const ali = await join({ name: "Ali" });
  const vali = await join({ name: "Vali" });

  assert.deepEqual(await skip(host, 0), { ok: false, resync: true }, "savol hali boshlanmagan");
  startQuestion();
  session.players.find((p) => p.name === "Vali").streak = 3;
  await answer(ali, 0);

  assert.equal((await skip(vali.socket, 0)).ok, false, "o'yinchi yopa olmaydi");
  assert.deepEqual(await skip(host, 1), { ok: false, resync: true }, "boshqa savol raqami");
  assert.equal(session.status, "question");

  const ended = next(vali.socket, "question:ended");
  assert.deepEqual(await skip(host, 0), { ok: true });
  assert.equal((await ended).correctIndex, 0);
  assert.equal(session.status, "answer");
  const [first, second] = ["Ali", "Vali"].map((name) => session.players.find((p) => p.name === name));
  assert.ok(first.score > 0, "berilgan javob hisoblanadi");
  assert.deepEqual([second.score, second.streak, second.answers.length], [0, 0, 0]);

  assert.deepEqual(await skip(host, 0), { ok: false, resync: true }, "ikkinchi bosish");
});
