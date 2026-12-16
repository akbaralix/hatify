import mongoose from "mongoose";
import { ACTIVE_SESSION_STATUSES } from "../../config/constants.js";

export const ACTIVE_PIN_INDEX_NAME = "pin_active_unique";

const playerSchema = new mongoose.Schema({
  socketId: String,
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  playerToken: { type: String, default: "" },
  name: { type: String, required: true },
  profilePic: { type: String, default: "" },
  score: { type: Number, default: 0 },
  // Ketma-ket to'g'ri javoblar seriyasi (avval sxemada yo'q edi va saqlanmay qolardi)
  streak: { type: Number, default: 0 },
  connected: { type: Boolean, default: true },
  lastSeenAt: { type: Date, default: Date.now },
  answers: [
    {
      questionIndex: Number,
      chosenIndex: Number,
      isCorrect: Boolean,
      timeMs: Number, // javob vaqti ms da
      pointsEarned: Number,
      streak: Number,
    },
  ],
  joinedAt: { type: Date, default: Date.now },
  // Oldingi o'yindan "keyingi o'yin" orqali o'tgan bo'lsa: "<eskiSessionId>:<eskiPlayerId>"
  carriedFrom: { type: String, default: "" },
});

const gameSessionSchema = new mongoose.Schema(
  {
    quiz: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QuizGame",
      required: true,
    },
    // O'yin boshlangan paytdagi viktorina nusxasi (title, host, questions).
    // O'yin davomida viktorina tahrirlansa yoki o'chirilsa ham o'yin buzilmaydi.
    quizSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    host: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    pin: { type: String, required: true }, // 6 raqamli
    status: {
      type: String,
      enum: ["waiting", "active", "question", "answer", "ended"],
      default: "waiting",
    },
    currentQuestion: { type: Number, default: -1 },
    countdownEndsAt: { type: Date, default: null },
    questionStartedAt: { type: Date, default: null },
    questionEndsAt: { type: Date, default: null },
    players: [playerSchema],
    reactionsEnabled: { type: Boolean, default: true },
    isLocked: { type: Boolean, default: false },
    // Kahoot uslubi: o'yinchi ekranida savol/variant matnlari yashirilib, faqat shakllar qoladi
    hideTextOnPlayers: { type: Boolean, default: false },
    backgroundTheme: { type: String, default: "default" },
    startedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    // Host shu o'yin tugagach boshlagan keyingi o'yin — o'yinchilar unga avtomatik o'tadi
    nextSession: {
      type: new mongoose.Schema(
        { sessionId: String, pin: String, quizTitle: String, linkedAt: Date },
        { _id: false },
      ),
      default: null,
    },
  },
  // Indekslar ulanishda migrateGameSessionIndexes (db.js) orqali yaratiladi
  { timestamps: true, autoIndex: false },
);

// Faqat faol sessiyalar orasida PIN takrorlanmasligi uchun partial unique indeks.
// partialFilterExpression $ne ni qo'llamaydi (avvalgi indeks umuman yaratilmagan) —
// shuning uchun faol holatlar $in bilan sanaladi (MongoDB 6.0+). Indeks db.js dagi
// migrateGameSessionIndexes orqali yaratiladi va xato bo'lsa logga yoziladi.
gameSessionSchema.index(
  { pin: 1 },
  {
    name: ACTIVE_PIN_INDEX_NAME,
    unique: true,
    partialFilterExpression: { status: { $in: [...ACTIVE_SESSION_STATUSES] } },
  },
);
// Tashlab ketilgan o'yinlarni topish (startStaleSessionSweeper): status + updatedAt
gameSessionSchema.index({ status: 1, updatedAt: 1 });
gameSessionSchema.index({ host: 1, status: 1 });
// Admin statistikasi: oxirgi kunlardagi o'yinlar
gameSessionSchema.index({ createdAt: -1 });

export default mongoose.model("GameSession", gameSessionSchema);
