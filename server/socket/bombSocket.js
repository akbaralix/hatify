/**
 * "Bomba" jonli o'yini xonalari va socket hodisalari (`bomb:*`).
 *
 * Xonalar faqat xotirada: o'yin 5–10 daqiqa davom etadi va natijasi bazaga yozilmaydi.
 * Jonli viktorina kabi bitta server jarayoni uchun mo'ljallangan. Autentifikatsiya va hodisalar
 * limiti (gameSocket.js dagi `io.use` va `socket.use`) shu socketlarga ham tegishli.
 */
import crypto from "node:crypto";
import { BombGame, MAX_PLAYERS, MIN_PLAYERS } from "../services/bomb/bombGame.js";
import { normalizePlayerAvatar, randomHeroAvatar } from "../utils/playerAvatar.js";
import { HOUR_MS, MINUTE_MS } from "../config/constants.js";

const MAX_NAME_LENGTH = 20;
/** Lobbida uzilgan o'yinchi shuncha vaqt ro'yxatda turadi (sahifani yangilash uchun yetarli). */
const LOBBY_OFFLINE_MS = 6000;
const ROOM_MAX_AGE_MS = 3 * HOUR_MS;
/** Hech kim ulanmagan xona shuncha vaqtdan keyin yopiladi. */
const EMPTY_ROOM_TTL_MS = 10 * MINUTE_MS;
const SWEEP_MS = MINUTE_MS;
const LOBBY_BROADCAST_MS = 80;

const rooms = new Map(); // roomId -> room
const roomIdByPin = new Map();
let activeIo = null;

const channel = (roomId) => `bomb:${roomId}`;
const playerChannel = (roomId, playerId) => `bomb:${roomId}:p:${playerId}`;

export function findBombRoomByPin(pin) {
  return rooms.get(roomIdByPin.get(String(pin))) || null;
}

/** Yangi xona. Shu boshlovchining avvalgi bomba xonasi yopiladi (bitta faol o'yin qoidasi). */
export function createBombRoom({ hostId, pin, quizTitle, questions, speed }) {
  for (const room of rooms.values()) if (room.hostId === String(hostId)) closeRoom(room);
  const room = {
    id: crypto.randomUUID(),
    pin,
    hostId: String(hostId),
    quizTitle,
    game: new BombGame({ questions, speed }),
    tokens: new Map(), // playerId -> maxfiy kalit (qayta ulanish uchun)
    timer: null,
    lobbyTimer: null,
    createdAt: Date.now(),
    emptySince: Date.now(),
  };
  rooms.set(room.id, room);
  roomIdByPin.set(pin, room.id);
  return room;
}

function closeRoom(room) {
  if (rooms.get(room.id) !== room) return;
  clearTimeout(room.timer);
  clearTimeout(room.lobbyTimer);
  rooms.delete(room.id);
  roomIdByPin.delete(room.pin);
  activeIo?.to(channel(room.id)).emit("bomb:closed");
  activeIo?.in(channel(room.id)).socketsLeave(channel(room.id));
}

function snapshot(room, now = Date.now()) {
  return { ...room.game.publicState(now), quizTitle: room.quizTitle, pin: room.pin };
}

/** Lobbida ketma-ket qo'shilishlar bitta xabarga yig'iladi (60 kishi × 60 xabar bo'lmasin). */
function broadcastLobby(room) {
  if (room.lobbyTimer) return;
  room.lobbyTimer = setTimeout(() => {
    room.lobbyTimer = null;
    activeIo.to(channel(room.id)).emit("bomb:update", { events: [], state: snapshot(room) });
  }, LOBBY_BROADCAST_MS);
}

/** Hodisalarni hammaga, savollarni esa faqat bomba egalariga yuboradi. */
function broadcast(room, events, now) {
  if (events.length > 0) {
    const state = snapshot(room, now);
    // O'yinchilar ro'yxati faqat kimdir chiqqanda yoki o'yin holati o'zgarganda kerak
    if (!events.some((e) => ["explode", "leave", "start", "end", "reset"].includes(e.type))) delete state.players;
    activeIo.to(channel(room.id)).emit("bomb:update", { events, state });
  }
  const touched = new Set(events.filter((e) => ["spawn", "pass", "wrong"].includes(e.type)).map((e) => e.bombId));
  for (const bomb of room.game.bombs) {
    if (touched.has(bomb.id)) sendQuestion(room, bomb.holderId, now);
  }
}

function sendQuestion(room, playerId, now) {
  const question = room.game.questionFor(playerId, now);
  if (question) activeIo.to(playerChannel(room.id, playerId)).emit("bomb:question", question);
}

function schedule(room) {
  clearTimeout(room.timer);
  room.timer = null;
  const at = room.game.nextWakeAt(Date.now());
  if (at === null) return;
  room.timer = setTimeout(() => {
    const now = Date.now();
    broadcast(room, room.game.tick(now), now);
    schedule(room);
  }, Math.max(10, at - Date.now()));
}

function cleanName(raw) {
  // eslint-disable-next-line no-control-regex
  return String(raw ?? "").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
}

export function initBombSocket(io) {
  activeIo = io;

  io.on("connection", (socket) => {
    /** Socket boshlovchi bo'lgan xona yoki null. */
    const hostRoomOf = () => {
      const room = rooms.get(socket.data.bombHostRoom);
      return room && room.hostId === String(socket.userId) ? room : null;
    };
    const on = (event, handler) =>
      socket.on(event, (payload, ack) => {
        const reply = typeof ack === "function" ? ack : typeof payload === "function" ? payload : () => {};
        try {
          reply(handler(payload && typeof payload === "object" ? payload : {}) || { ok: true });
        } catch (err) {
          console.error(`${event} xatosi:`, err);
          reply({ ok: false, code: "SERVER_ERROR", message: "Serverda xatolik yuz berdi." });
        }
      });

    // ===================== Boshlovchi =====================
    on("bomb:host", ({ roomId }) => {
      const room = rooms.get(String(roomId || ""));
      if (!room || !socket.userId || room.hostId !== String(socket.userId)) {
        return { ok: false, code: "NOT_FOUND", message: "Bu xona topilmadi yoki yopilgan." };
      }
      socket.data.bombHostRoom = room.id;
      socket.join(channel(room.id));
      room.emptySince = 0;
      return { ok: true, state: snapshot(room) };
    });

    on("bomb:start", () => {
      const room = hostRoomOf();
      if (!room) return { ok: false, code: "NOT_FOUND", message: "Xona topilmadi." };
      const now = Date.now();
      if (!room.game.start(now)) {
        return { ok: false, code: "NOT_READY", message: `O'yin uchun kamida ${MIN_PLAYERS} o'yinchi kerak.` };
      }
      activeIo.to(channel(room.id)).emit("bomb:update", { events: [{ type: "countdown" }], state: snapshot(room, now) });
      schedule(room);
    });

    on("bomb:kick", ({ playerId }) => {
      const room = hostRoomOf();
      if (!room || !room.game.players.has(playerId)) return { ok: false, code: "NOT_FOUND" };
      activeIo.to(playerChannel(room.id, playerId)).emit("bomb:kicked");
      activeIo.in(playerChannel(room.id, playerId)).socketsLeave([channel(room.id), playerChannel(room.id, playerId)]);
      dropPlayer(room, playerId);
    });

    on("bomb:again", () => {
      const room = hostRoomOf();
      if (!room || room.game.status !== "ended") return { ok: false, code: "NOT_READY" };
      room.game.toLobby();
      for (const id of room.tokens.keys()) if (!room.game.players.has(id)) room.tokens.delete(id);
      broadcast(room, [{ type: "reset" }], Date.now());
    });

    on("bomb:close", () => {
      const room = hostRoomOf();
      if (room) closeRoom(room);
    });

    // ===================== O'yinchi =====================
    on("bomb:join", ({ pin, name, avatar, playerId, token }) => {
      const room = findBombRoomByPin(pin);
      if (!room) return { ok: false, code: "NOT_FOUND", message: "Bunday kodli o'yin topilmadi yoki tugagan." };
      const now = Date.now();
      let id = typeof playerId === "string" ? playerId : "";
      const known = room.game.players.has(id) && room.tokens.get(id) === token;

      if (known) {
        room.game.setConnected(id, true, now);
      } else {
        const clean = cleanName(name);
        // Saqlangan joy topilmadi (chiqarilgan yoki xona yangilangan) — ism qayta so'raladi
        if (!clean) return { ok: false, code: "NAME_REQUIRED", message: "Ismingizni kiriting." };
        id = crypto.randomUUID();
        if (!room.game.addPlayer({ id, name: clean, avatar: normalizePlayerAvatar(avatar) || randomHeroAvatar() })) {
          return { ok: false, code: "ROOM_FULL", message: `Xona to'la: ko'pi bilan ${MAX_PLAYERS} o'yinchi.` };
        }
        room.tokens.set(id, crypto.randomUUID());
      }

      leaveCurrentRoom(socket, { except: id });
      socket.data.bombPlayer = { roomId: room.id, playerId: id };
      socket.join([channel(room.id), playerChannel(room.id, id)]);
      room.emptySince = 0;
      if (room.game.status === "lobby") broadcastLobby(room);
      else schedule(room);
      return {
        ok: true,
        playerId: id,
        token: room.tokens.get(id),
        me: room.game.meState(id),
        state: snapshot(room, now),
        question: room.game.questionFor(id, now),
      };
    });

    on("bomb:avatar", ({ avatar }) => {
      const { roomId, playerId } = socket.data.bombPlayer || {};
      const room = rooms.get(roomId);
      const player = room?.game.players.get(playerId);
      const clean = normalizePlayerAvatar(avatar);
      if (!player || !clean || room.game.status !== "lobby") return { ok: false, code: "CLOSED" };
      player.avatar = clean;
      broadcastLobby(room);
    });

    on("bomb:answer", ({ bombId, qid, choice }) => {
      const { roomId, playerId } = socket.data.bombPlayer || {};
      const room = rooms.get(roomId);
      if (!room) return { ok: false, code: "CLOSED" };
      const now = Date.now();
      const { events, ...result } = room.game.answer(playerId, { bombId, qid, choice }, now);
      broadcast(room, events, now);
      // Bomba o'tkaziladigan hech kim yo'q bo'lsa hodisa bo'lmaydi, lekin yangi savol kerak
      if (result.correct && events.length === 0) sendQuestion(room, playerId, now);
      schedule(room);
      return result;
    });

    on("bomb:leave", () => {
      const { roomId, playerId } = socket.data.bombPlayer || {};
      const room = rooms.get(roomId);
      socket.data.bombPlayer = null;
      if (!room) return undefined;
      socket.leave(channel(roomId));
      socket.leave(playerChannel(roomId, playerId));
      dropPlayer(room, playerId);
      return undefined;
    });

    socket.on("disconnect", () => {
      leaveCurrentRoom(socket);
      const hosted = rooms.get(socket.data.bombHostRoom);
      if (hosted) markIfEmpty(hosted);
    });
  });

  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      markIfEmpty(room);
      if (now - room.createdAt > ROOM_MAX_AGE_MS || (room.emptySince && now - room.emptySince > EMPTY_ROOM_TTL_MS)) {
        closeRoom(room);
      }
    }
  }, SWEEP_MS);
  sweeper.unref?.();
}

function markIfEmpty(room) {
  const size = activeIo.sockets.adapter.rooms.get(channel(room.id))?.size || 0;
  if (size > 0) room.emptySince = 0;
  else room.emptySince ||= Date.now();
}

function dropPlayer(room, playerId) {
  const now = Date.now();
  const events = room.game.removePlayer(playerId, now);
  room.tokens.delete(playerId);
  if (room.game.status === "lobby") broadcastLobby(room);
  else {
    broadcast(room, events, now);
    schedule(room);
  }
}

/** Socket uzildi yoki boshqa o'yinga o'tdi: o'yinchining boshqa ochiq oynasi bo'lmasa — "uzilgan". */
function leaveCurrentRoom(socket, { except = null } = {}) {
  const current = socket.data.bombPlayer;
  if (!current || current.playerId === except) return;
  socket.data.bombPlayer = null;
  const { roomId, playerId } = current;
  socket.leave(channel(roomId));
  socket.leave(playerChannel(roomId, playerId));
  const room = rooms.get(roomId);
  if (!room || activeIo.sockets.adapter.rooms.get(playerChannel(roomId, playerId))?.size > 0) return;

  room.game.setConnected(playerId, false, Date.now());
  markIfEmpty(room);
  if (room.game.status !== "lobby") {
    schedule(room);
    return;
  }
  setTimeout(() => {
    const player = room.game.players.get(playerId);
    if (player && !player.connected && room.game.status === "lobby") dropPlayer(room, playerId);
  }, LOBBY_OFFLINE_MS).unref?.();
}
