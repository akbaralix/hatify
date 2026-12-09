import mongoose from "mongoose";
import { STUDY_PLACES } from "../../config/constants.js";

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
    studyPlace: {
      type: String,
      enum: STUDY_PLACES,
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
    isPro: {
      type: Boolean,
      default: false,
    },
    proUntil: {
      type: Date,
      default: null,
    },
    // Saytdagi 🔔 bildirishnomalar: shu vaqtgacha joylanganlari o'qilgan hisoblanadi
    notificationsSeenAt: {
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
