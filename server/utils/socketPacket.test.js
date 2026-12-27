import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { Server } from "socket.io";
import { io as connect } from "socket.io-client";
import { normalizeSocketPacket } from "./socketPacket.js";
import { initPresenceSocket } from "../services/analyticsService.js";
import { initSocketIO } from "../socket/gameSocket.js";

test("paket har doim [hodisa, obyekt, ack?] shakliga keltiriladi", () => {
  const ack = () => {};
  const payload = { sessionId: "1" };
  assert.deepEqual(normalizeSocketPacket(["e", payload, ack]), ["e", payload, ack]);
  assert.deepEqual(normalizeSocketPacket(["e", payload]), ["e", payload]);
  for (const bad of [null, undefined, "matn", 5, true, [1]]) {
    assert.deepEqual(normalizeSocketPacket(["e", bad]), ["e", {}]);
    assert.deepEqual(normalizeSocketPacket(["e", bad, ack]), ["e", {}, ack]);
  }
  assert.deepEqual(normalizeSocketPacket(["e"]), ["e", {}]);
  assert.deepEqual(normalizeSocketPacket(["e", ack]), ["e", {}, ack], "faqat ack yuborilgan");
  assert.deepEqual(normalizeSocketPacket(["e", payload, "ortiqcha"]), ["e", payload]);
});

test("buzuq paket yuborgan mehmon jonli o'yin serverini to'xtata olmaydi", async (t) => {
  const httpServer = createServer();
  const io = new Server(httpServer);
  initPresenceSocket(io);
  initSocketIO(io);
  httpServer.listen(0, "127.0.0.1");
  await once(httpServer, "listening");
  const client = connect(`http://127.0.0.1:${httpServer.address().port}`, {
    transports: ["websocket"],
    reconnection: false,
  });
  t.after(() => {
    client.close();
    io.close();
  });
  await new Promise((resolve) => client.once("connect", resolve));

  const events = ["presence:update", "presence:heartbeat", "send_reaction", "player:join", "player:answer", "host:join", "host:start"];
  for (const event of events) {
    for (const payload of [null, "matn", 5, [1]]) client.emit(event, payload);
  }
  // Handler xato tashlasa jarayon shu javobgacha yetib kelmaydi
  const reply = await client.timeout(3000).emitWithAck("host:start");
  assert.equal(reply.ok, false);
});
