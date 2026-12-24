import { isDbConnected } from "../db/db.js";
import QuizGame from "../db/Quiz/QuizGame.js";
import GameSession from "../db/Quiz/GameSession.js";
import { findMemorySessionByPin } from "../db/memoryStore.js";
import { isValidObjectId } from "../utils/validators.js";
import { FUSE_RANGES } from "../services/bomb/bombGame.js";
import { createBombRoom, findBombRoomByPin } from "../socket/bombSocket.js";
import { findPlayableQuiz, generatePin } from "./quizController.js";

const PIN_ATTEMPTS = 10;

/** PIN jonli viktorinalar bilan umumiy: o'yinchi qaysi o'yin ekanini bilmasdan bitta joyga yozadi. */
async function isPinTaken(pin) {
  if (findBombRoomByPin(pin)) return true;
  if (!isDbConnected()) return Boolean(findMemorySessionByPin(pin));
  return Boolean(await GameSession.exists({ pin, status: { $ne: "ended" } }));
}

/** POST /api/bomb/rooms { quizId, speed } — viktorina savollari bilan yangi "Bomba" xonasi. */
export async function createRoom(req, res) {
  try {
    const dbOnline = isDbConnected();
    const quizId = String(req.body?.quizId || "");
    const quiz =
      quizId && (!dbOnline || isValidObjectId(quizId)) ? await findPlayableQuiz(quizId, req.user._id, dbOnline) : null;
    if (!quiz) return res.status(404).json({ error: "Viktorina topilmadi" });

    let pin = null;
    for (let i = 0; i < PIN_ATTEMPTS && !pin; i++) {
      const candidate = generatePin();
      if (!(await isPinTaken(candidate))) pin = candidate;
    }
    if (!pin) return res.status(500).json({ error: "Noyob o'yin kodi yaratib bo'lmadi, qayta urining" });

    const room = createBombRoom({
      hostId: req.user._id,
      pin,
      quizTitle: quiz.title,
      speed: Object.hasOwn(FUSE_RANGES, req.body?.speed) ? req.body.speed : "normal",
      questions: quiz.questions.map((q) => ({
        text: String(q.text),
        type: q.type || (q.options.length === 2 ? "true_false" : "quiz"),
        options: [...q.options].map(String),
        correctIndex: q.correctIndex,
      })),
    });
    if (dbOnline) {
      QuizGame.updateOne({ _id: quiz._id }, { $inc: { playCount: 1 } }).catch((err) =>
        console.error("playCount yangilanmadi:", err?.message || err),
      );
    }
    return res.status(201).json({ success: true, roomId: room.id, pin });
  } catch (err) {
    console.error("bomb createRoom error:", err);
    return res.status(500).json({ error: "Server xatosi" });
  }
}
