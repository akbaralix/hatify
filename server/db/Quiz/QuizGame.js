import mongoose from "mongoose";

const questionSchema = new mongoose.Schema({
  type: { type: String, enum: ["quiz", "true_false"], default: "quiz" },
  text: { type: String, required: true },
  options: [{ type: String, required: true }], // 2-4 ta variant
  correctIndex: { type: Number, required: true }, // 0-3
  timeLimit: { type: Number, default: 20 }, // soniyalar
  points: { type: Number, default: 100 },
  explanation: { type: String, default: "" },
});

const quizGameSchema = new mongoose.Schema(
  {
    host: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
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
        validator: (arr) => arr.length >= 5 && arr.length <= 25,
        message: "Savollar soni 5 dan 25 tagacha bo'lishi kerak",
      },
    },
    isPublic: { type: Boolean, default: true },
    playCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// "Mening viktorinalarim" va profil sahifasi
quizGameSchema.index({ host: 1, createdAt: -1 });
// Ommaviy sahifa: ochiq viktorinalar mashhurlik bo'yicha
quizGameSchema.index({ isPublic: 1, playCount: -1, createdAt: -1 });

export default mongoose.model("QuizGame", quizGameSchema);
