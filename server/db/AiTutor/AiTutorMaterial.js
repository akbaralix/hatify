import mongoose from "mongoose";

/**
 * AI Tutor sessiyasiga yuklangan bitta o'quv materiali (PDF / PPTX / PPT).
 *
 * - Asl fayl (va PPTX dan ajratilgan rasmlar) MongoDB GridFS'da ("aiTutorFiles" bucket).
 * - units — hujjat mazmuni: PPTX/PPT uchun har bir slayd matni (yuklashda ajratiladi),
 *   PDF uchun sahifalar bo'yicha mazmun (Gemini tahlilida ajratiladi).
 */
export const MATERIAL_KINDS = Object.freeze(["pdf", "pptx", "ppt"]);

const unitSchema = new mongoose.Schema(
  {
    n: { type: Number, required: true }, // 1 dan boshlanadigan slayd / sahifa raqami
    title: { type: String, default: "" },
    text: { type: String, default: "" },
  },
  { _id: false },
);

const imageSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    unit: { type: Number, default: 0 },
    fileId: { type: mongoose.Schema.Types.ObjectId, default: null },
    mimeType: { type: String, default: "" },
    size: { type: Number, default: 0 },
  },
  { _id: false },
);

const aiTutorMaterialSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    session: { type: mongoose.Schema.Types.ObjectId, ref: "AiTutorSession", required: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    kind: { type: String, enum: MATERIAL_KINDS, required: true },
    mimeType: { type: String, default: "" },
    size: { type: Number, default: 0 },
    sha256: { type: String, default: "" },
    // GridFS'dagi asl fayl (saqlash o'chirilgan bo'lsa yoki tahlildan keyin o'chirilsa — null)
    fileId: { type: mongoose.Schema.Types.ObjectId, default: null },
    unitType: { type: String, enum: ["page", "slide"], required: true },
    unitCount: { type: Number, default: 0 },
    units: { type: [unitSchema], default: [] },
    images: { type: [imageSchema], default: [] },
    textChars: { type: Number, default: 0 },
    warnings: { type: [String], default: [] },
  },
  { timestamps: true },
);

aiTutorMaterialSchema.index({ session: 1, createdAt: 1 });

export default mongoose.model("AiTutorMaterial", aiTutorMaterialSchema);
