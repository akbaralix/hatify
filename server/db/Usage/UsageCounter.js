import mongoose from "mongoose";

/**
 * Tarif limitlari hisoblagichi: bitta foydalanuvchi + bitta tur + bitta davr = bitta yozuv.
 * _id shu uchlikdan tuziladi ("<userId>:aiQuiz:2026-12-28"), shuning uchun takroriy yozuv bo'lmaydi.
 */
const usageCounterSchema = new mongoose.Schema(
  {
    _id: { type: String },
    count: { type: Number, default: 0 },
    // Davr tugagach yozuv keraksiz — MongoDB o'zi o'chiradi. Umumiy (muddatsiz) limitda maydon yo'q
    expiresAt: { type: Date },
  },
  { versionKey: false },
);

usageCounterSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model("UsageCounter", usageCounterSchema);
