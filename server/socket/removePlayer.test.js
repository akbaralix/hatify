import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { io as connect } from "socket.io-client";
import { JWT_SECRET } from "../config/env.js";
import GameSession from "../db/Quiz/GameSession.js";
import QuizGame from "../db/Quiz/QuizGame.js";
import { clearSessionTimers, initSocketIO } from "./gameSocket.js";
import { discardLiveSession, flushAllLiveSessions, getLiveSession } from "./liveSessionStore.js";

const { ObjectId } = mongoose.Types;
const HOST = new ObjectId();
const next = (socket, event) => new Promise((resolve) => socket.once(event, resolve));

/** Bazasiz kutish zali: haqiqiy socket server, boshlovchi va mehmon o'yinchilar. previous — oldingi, tugagan o'yindagilar. */
async function openLobby(t, players = [], previous = []) {
  const _id = new ObjectId();
  const sessionId = String(_id);
  const questions = [{ text: "2 + 2?", options: ["4", "5"], correctIndex: 0 }];
  const doc = { _id, quiz: new ObjectId(), host: HOST, pin: "123456", status: "waiting", currentQuestion: -1, players, quizSnapshot: { title: "Sinov", questions } };
  const previousDoc = { ...doc, _id: new ObjectId(), status: "ended", players: previous, nextSession: { sessionId: _id, pin: doc.pin, linkedAt: new Date() } };
  const previousId = String(previousDoc._id);
  const writes = [];
  t.mock.method(GameSession, "findById", (id) => ({ lean: async () => (String(id) === previousId ? previousDoc : doc) }));
  t.mock.method(GameSession.collection, "updateOne", async (_filter, { $set }) => writes.push($set));
  const session = await getLiveSession(sessionId);
  await getLiveSession(previousId);

  const server = http.createServer();
  const io = new Server(server);
  initSocketIO(io);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  // O'yin keshda va taymerlarda qolsa, test jarayoni tugamay osilib qoladi
  t.after(async () => {
    await io.close();
    for (const id of [sessionId, previousId]) {
      clearSessionTimers(id);
      discardLiveSession(id);
    }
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
    const reply = Promise.race([next(socket, "player:joined"), next(socket, "player:join:error")]);
    socket.emit("player:join", { sessionId, playerToken: "", ...data });
    return { socket, ...(await reply) };
  };
  const remove = (socket, playerId) => socket.emitWithAck("host:remove-player", { sessionId, playerId });

  const host = await open(HOST);
  host.emit("host:join", { sessionId });
  await next(host, "host:joined");
  return { session, previousId, writes, host, open, join, remove, names: () => session.players.map((p) => p.name) };
}

test("boshlovchi o'yinchini lobbidan chiqaradi", { timeout: 10_000 }, async (t) => {
  const { session, host, join, remove, names, writes } = await openLobby(t);
  const ali = await join({ name: "Ali" });
  await join({ name: "Vali" });
  await flushAllLiveSessions();

  const told = next(ali.socket, "player:removed");
  const left = next(host, "player:left");
  assert.deepEqual(await remove(host, ali.playerId), { ok: true });
  assert.match((await told).msg, /chiqardi/);
  assert.deepEqual(await left, { playerId: ali.playerId, totalPlayers: 1 });
  await flushAllLiveSessions();
  assert.deepEqual(writes.at(-1).players.map((p) => p.name), ["Vali"], "bazaga ham yoziladi");

  const saved = { playerId: ali.playerId, playerToken: ali.playerToken, name: "Ali" };
  assert.equal((await join(saved)).code, "REMOVED_BY_HOST", "eski ma'lumoti bilan o'zi qaytib kirmaydi");
  const again = await join({ name: "Alijon" });
  assert.notEqual(again.playerId, ali.playerId, "ismini qaytadan yozib kira oladi");
  assert.deepEqual(names(), ["Vali", "Alijon"]);

  await remove(host, again.playerId);
  session.isLocked = true;
  assert.equal((await join({ name: "Alijon" })).code, "ROOM_LOCKED", "qulflangan xonaga ism yozib ham kira olmaydi");
});

test("chiqarilgan paytda telefoni uzilgan bo'lsa ham qaytib kirib qolmaydi", { timeout: 10_000 }, async (t) => {
  const { host, join, remove, names } = await openLobby(t);
  const { socket, playerId, playerToken } = await join({ name: "Ali" });
  socket.close();
  assert.deepEqual(await remove(host, playerId), { ok: true });
  assert.equal((await join({ playerId, playerToken, name: "Ali" })).code, "REMOVED_BY_HOST");
  assert.deepEqual(names(), []);
});

test("boshlovchidan boshqa hech kim o'yinchini chiqara olmaydi", { timeout: 10_000 }, async (t) => {
  const { open, join, remove, names } = await openLobby(t);
  const ali = await join({ name: "Ali" });
  const vali = await join({ name: "Vali" });
  const others = { "boshqa o'yinchi": vali.socket, mehmon: await open(), "begona akkaunt": await open(new ObjectId()) };
  for (const [who, socket] of Object.entries(others)) {
    assert.equal((await remove(socket, ali.playerId)).ok, false, who);
  }
  assert.deepEqual(names(), ["Ali", "Vali"]);
});

test("o'yin boshlangach o'yinchi chiqarilmaydi", { timeout: 10_000 }, async (t) => {
  const { session, host, join, remove, names } = await openLobby(t);
  const { playerId } = await join({ name: "Ali" });
  session.status = "question";
  assert.equal((await remove(host, playerId)).ok, false);
  assert.deepEqual(names(), ["Ali"]);
});

test("tokensiz eski o'yinchi chiqarilsa, yangi o'yinchilar bemalol kira oladi", { timeout: 10_000 }, async (t) => {
  const old = { _id: new ObjectId(), name: "Eski", playerToken: "", answers: [] };
  const { host, join, remove, names } = await openLobby(t, [old]);
  await remove(host, String(old._id));
  await join({ name: "Ali" });
  assert.deepEqual(names(), ["Ali"]);
});

test("oldingi o'yindan o'tgan o'yinchi chiqarilsa, eski ismi bilan qaytib kirmaydi", { timeout: 10_000 }, async (t) => {
  const old = { _id: new ObjectId(), name: "Yomon ism", playerToken: "eski-token", answers: [] };
  const { session, previousId, host, join, remove, names } = await openLobby(t, [], [old]);
  const carryFrom = { sessionId: previousId, playerId: String(old._id), playerToken: old.playerToken };
  session.isLocked = true;
  const { playerId } = await join({ name: "", carryFrom });
  assert.deepEqual(names(), ["Yomon ism"], "keyingi o'yinga qulflangan xonaga ham o'zi o'tadi");

  await remove(host, playerId);
  assert.equal((await join({ name: "Ali", carryFrom })).code, "REMOVED_BY_HOST");
  assert.deepEqual(names(), []);
});

test("o'ynalgan soni lobbi ochilganda emas, o'yin boshlanganda bir marta oshadi", { timeout: 10_000 }, async (t) => {
  const counted = [];
  t.mock.method(QuizGame, "updateOne", async (filter, update) => counted.push([String(filter._id), update]));
  const { session, host, join } = await openLobby(t);
  const start = () => host.emitWithAck("host:start", { sessionId: String(session._id) });
  assert.equal((await start()).ok, false, "o'yinchisiz boshlanmaydi");
  await join({ name: "Ali" });
  assert.equal(counted.length, 0);
  assert.deepEqual(await start(), { ok: true });
  assert.equal((await start()).ok, false, "ikkinchi bosish");
  assert.deepEqual(counted, [[String(session.quiz._id), { $inc: { playCount: 1 } }]]);
  assert.ok(session.quiz._id);
});
