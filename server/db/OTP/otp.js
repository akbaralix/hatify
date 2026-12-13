import mongoose from "mongoose";

const loginSessionSchema = new mongoose.Schema(
  {
    token: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    tokenHash: {
      type: String,
      index: true,
    },
    // Brauzerdagi maxfiy kalitning SHA-256 xeshi. Havoladagi token yolg'iz o'zi
    // login natijasini olish uchun yetmaydi — kalit faqat sessiyani boshlagan brauzerda bo'ladi.
    secretHash: {
      type: String,
      default: "",
    },
    // Botda havolani ochgan (lekin hali tasdiqlamagan) Telegram hisob — boshqasi ishlata olmaydi
    pendingTelegramId: {
      type: String,
      default: null,
    },
    // Botdagi tasdiqlash xabarida ko'rsatiladi: "Windows · Chrome"
    requestDevice: {
      type: String,
      default: "",
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    telegramId: {
      type: String,
      default: null,
    },
    telegramUsername: {
      type: String,
      default: "",
    },
    telegramFirstName: {
      type: String,
      default: "",
    },
    telegramLastName: {
      type: String,
      default: "",
    },
    // Google bilan kirgan yangi foydalanuvchi: ro'yxatdan o'tish shu sessiya orqali yakunlanadi
    googleId: {
      type: String,
      default: null,
    },
    googleEmail: {
      type: String,
      default: "",
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    verified: {
      type: Boolean,
      default: false,
    },
    isClaimed: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  },
);

// Auto-delete expired sessions from MongoDB
loginSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const OTP = mongoose.model("OTP", loginSessionSchema);
export default OTP;
