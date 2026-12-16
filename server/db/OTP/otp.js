import mongoose from "mongoose";

const loginSessionSchema = new mongoose.Schema(
  {
    token: {
      type: String,
      required: true,
      unique: true, // unique o'zi indeks yaratadi — alohida index: true ortiqcha edi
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
    // Indekslar db.js dagi migrateOtpIndexes orqali yaratiladi: eski TTL indeksini
    // (expireAfterSeconds: 0) avval o'zgartirish kerak, aks holda avtomatik yaratish to'qnashadi
    autoIndex: false,
  },
);

/**
 * Muddati o'tgan login sessiyalari darhol emas, shuncha vaqtdan keyin o'chiriladi —
 * admin paneldagi OTP statistikasi (jami, muddati o'tgan, 30 kunlik) shu davr uchun hisoblanadi.
 * Login mantiqi TTL ga tayanmaydi: har bir tekshiruv expiresAt ni o'zi solishtiradi.
 */
export const OTP_RETENTION_SEC = 30 * 24 * 60 * 60;

loginSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: OTP_RETENTION_SEC });

const OTP = mongoose.model("OTP", loginSessionSchema);
export default OTP;
