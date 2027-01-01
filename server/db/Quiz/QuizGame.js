import mongoose from "mongoose";
import { QUESTION_IMAGE_RE } from "../../utils/quizRules.js";

const questionSchema = new mongoose.Schema({
  type: { type: String, enum: ["quiz", "true_false"], default: "quiz" },
  text: { type: String, required: true },
  options: [{ type: String, required: true }], // 2-4 ta variant
  correctIndex: { type: Number, required: true }, // 0-3
  timeLimit: { type: Number, default: 20 }, // soniyalar
  points: { type: Number, default: 100 },
  explanation: { type: String, default: "" },
  // Savol rasmi — faqat saytning o'zidagi fayl (hozircha davlat bayroqlari)
  image: { type: String, match: QUESTION_IMAGE_RE },
});

/** Hatify to'plamiga tegishli viktorina belgisi. `rank` — fan ichidagi tartib. */
const librarySchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    level: { type: String, enum: ["maktab", "institut"], required: true },
    // Ikkinchi daraja: viktorina maktab ro'yxatida ham, institutnikida ham chiqadi
    alsoLevel: { type: String, enum: ["maktab", "institut"] },
    // Kartadagi belgi (bo'lmasa o'yin turining belgisi)
    icon: { type: String, enum: ["flag"] },
    subject: { type: String, required: true },
    grade: { type: Number, min: 1, max: 11 },
    rank: { type: Number, default: 0 },
    // Boshlash oynasi uchun: bazadagi savollar soni va mavzuga mos vaqt (soniya)
    size: { type: Number },
    timeLimit: { type: Number },
    paired: { type: Boolean }, // bitta bilim bir necha shaklda so'raladi (qarang: drawQuestions)
  },
  { _id: false },
);

const quizGameSchema = new mongoose.Schema(
  {
    host: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      // To'plamdagi viktorinaning egasi yo'q: uni foydalanuvchi o'zgartira ham, o'chira ham olmaydi
      required() {
        return !this.library;
      },
    },
    title: { type: String, required: true, maxlength: 100 },
    description: { type: String, default: "" },
    gameMode: {
      type: String,
      enum: ["quiz", "true_false", "mixed"],
      default: "quiz",
    },
    questionCount: { type: Number, default: 0 },
    questions: {
      type: [questionSchema],
      validate: {
        validator(arr) {
          return arr.length >= 5 && (arr.length <= 25 || this?.drawCount > 0);
        },
        message: "Savollar soni 5 dan 25 tagacha bo'lishi kerak",
      },
    },
    // Katta savollar to'plami: har o'yinga shulardan nechtasi tasodifiy olinadi (questionCount bilan teng)
    drawCount: { type: Number, min: 5, max: 25 },
    isPublic: { type: Boolean, default: true },
    playCount: { type: Number, default: 0 },
    library: { type: librarySchema, default: undefined },
  },
  { timestamps: true },
);

// "Mening viktorinalarim" va profil sahifasi
quizGameSchema.index({ host: 1, createdAt: -1 });
// Ommaviy sahifa: ochiq viktorinalar mashhurlik bo'yicha
quizGameSchema.index({ isPublic: 1, playCount: -1, createdAt: -1 });

// Hatify to'plami: qayta yuklash dublikat yaratmaydi
quizGameSchema.index(
  { "library.key": 1 },
  { unique: true, partialFilterExpression: { "library.key": { $exists: true } } },
);

export default mongoose.model("QuizGame", quizGameSchema);
