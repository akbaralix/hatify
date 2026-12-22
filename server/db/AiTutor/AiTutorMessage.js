import mongoose from "mongoose";

/**
 * AI Tutor ovozli darsining yozuvi: ustoz (Gemini Live chiqish transkripsiyasi), o'quvchi
 * (kirish transkripsiyasi yoki yozilgan savol) va tizim belgilari. Har bir gap — alohida
 * hujjat: uzun suhbat bitta hujjatni cheksiz kattalashtirmaydi.
 */
export const MESSAGE_ROLES = Object.freeze(["tutor", "student", "system"]);

const aiTutorMessageSchema = new mongoose.Schema(
  {
    session: { type: mongoose.Schema.Types.ObjectId, ref: "AiTutorSession", required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: MESSAGE_ROLES, required: true },
    text: { type: String, required: true, maxlength: 4000 },
    mode: { type: String, enum: ["voice", "text", "system"], default: "voice" },
    phase: { type: String, default: "" },
    sectionIndex: { type: Number, default: null },
    questionId: { type: String, default: "" },
    at: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

aiTutorMessageSchema.index({ session: 1, at: 1 });

export default mongoose.model("AiTutorMessage", aiTutorMessageSchema);
