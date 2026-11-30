import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    telegramId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    username: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
      lowercase: true,
    },
    telegramUsername: {
      type: String,
      default: "",
    },
    firstName: {
      type: String,
      required: true,
      trim: true,
    },
    lastName: {
      type: String,
      required: true,
      trim: true,
    },
    profilePic: {
      type: String,
      required: true,
      trim: true,
      default: "",
    },
    coverImage: {
      type: String,
      trim: true,
      default: "cosmic-waves",
    },
    studyPlace: {
      type: String,
      enum: ["institut", "maktab", "ustoz"],
      required: true,
    },
    course: {
      type: String,
    },
    bio: {
      type: String,
      default: "",
    },
    xp: {
      type: Number,
      default: 0,
    },
    rank: {
      type: Number,
      default: 1,
    },

    solvedQuizzes: {
      type: Number,
      default: 0,
    },
    recentQuizSessions: {
      type: [String],
      default: [],
    },
    lastActiveAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    readingBook: {
      bookId: { type: String, default: "" },
      title: { type: String, default: "" },
      author: { type: String, default: "" },
      img: { type: String, default: "" },
      pages: { type: Number, default: 0 },
      currentPage: { type: Number, default: 1 },
      updatedAt: { type: Date, default: Date.now },
    },
    finishedBooks: [
      {
        bookId: { type: String, default: "" },
        title: { type: String, default: "" },
        author: { type: String, default: "" },
        img: { type: String, default: "" },
        pages: { type: Number, default: 0 },
        finishedAt: { type: Date, default: Date.now },
      },
    ],
    isPro: {
      type: Boolean,
      default: false,
    },
    proUntil: {
      type: Date,
      default: null,
    },
  },

  { timestamps: true },
);

export function hasActivePro(user) {
  if (!user || user.isPro !== true) return false;
  if (!user.proUntil) return true;
  const untilMs = new Date(user.proUntil).getTime();
  return Number.isFinite(untilMs) && untilMs > Date.now();
}

const User = mongoose.model("User", userSchema);

export default User;
