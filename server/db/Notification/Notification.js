import mongoose from "mongoose";

/** Admin Telegram bot orqali saytdagi qo'ng'iroqcha (bildirishnomalar)ga yuboradigan e'lon. */
const notificationSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    text: {
      type: String,
      default: "",
      trim: true,
      maxlength: 600,
    },
    // Qaysi admin yuborgani (Telegram ID) — faqat ichki hisob uchun, mijozga yuborilmaydi
    createdBy: {
      type: String,
      default: "",
    },
  },
  { timestamps: true },
);

notificationSchema.index({ createdAt: -1 });

const Notification = mongoose.model("Notification", notificationSchema);
export default Notification;
