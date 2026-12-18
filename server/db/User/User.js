import mongoose from "mongoose";
import { STUDY_PLACES } from "../../config/constants.js";

const userSchema = new mongoose.Schema(
  {
    // Kirish usullari: Telegram va/yoki Google. Hisobda kamida bittasi bo'ladi;
    // bo'lmaganini maydon umuman yozilmaydi (null emas) — noyob indekslar sparse.
    telegramId: {
      type: String,
    },
    googleId: {
      type: String,
    },
    // Google tasdiqlagan pochta (faqat Google bilan kirganlarda)
    email: {
      type: String,
      trim: true,
      lowercase: true,
    },
    username: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
      lowercase: true,
    },
    firstName: {
      type: String,
      required: true,
      trim: true,
    },
    // Familiya ixtiyoriy
    lastName: {
      type: String,
      default: "",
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
    // Admin panel tomonidan bloklash: bloklangan hisob bilan hech qanday API ishlamaydi
    isBanned: {
      type: Boolean,
      default: false,
    },
    bannedReason: {
      type: String,
      default: "",
      maxlength: 200,
    },
    bannedAt: {
      type: Date,
      default: null,
    },
    // Saytdagi 🔔 bildirishnomalar: shu vaqtgacha joylanganlari o'qilgan hisoblanadi
    notificationsSeenAt: {
      type: Date,
      default: null,
    },
  },

  // Indekslar ulanishda migrateUserIndexes (db.js) orqali yaratiladi: eski sparse bo'lmagan
  // telegramId indeksini avval almashtirish kerak, aks holda avtomatik yaratish to'qnashadi
  { timestamps: true, autoIndex: false },
);

userSchema.index({ telegramId: 1 }, { unique: true, sparse: true });
userSchema.index({ googleId: 1 }, { unique: true, sparse: true });
// Reyting (GET /api/ratings) va foydalanuvchi o'rni (calculateUserRank) shu tartibda saralaydi.
// Indekssiz har bir /me va reyting so'rovi butun kolleksiyani skanerlardi (100k+ foydalanuvchida sekin).
userSchema.index({ xp: -1, solvedQuizzes: -1, createdAt: 1 });

export function hasActivePro(user) {
  if (!user || user.isPro !== true) return false;
  if (!user.proUntil) return true;
  const untilMs = new Date(user.proUntil).getTime();
  return Number.isFinite(untilMs) && untilMs > Date.now();
}

const User = mongoose.model("User", userSchema);

export default User;
