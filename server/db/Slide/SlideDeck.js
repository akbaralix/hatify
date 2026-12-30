import mongoose from "mongoose";

/** Andozalar (src/pages/slayd/slideTemplates.js bilan bir xil). */
export const SLIDE_TEMPLATES = [
  "blocks-violet",
  "business-blue",
  "strategy-blue",
  "blocks-teal",
  "business-green",
  "strategy-red",
];

/** Andozalardan oldingi uslublar: eski taqdimotlarda va yangilanmagan sahifalarda uchraydi. */
const LEGACY_SLIDE_THEMES = [
  "hatify-purple",
  "dark-pro",
  "warm-cream",
  "emerald",
  "graphite",
  "ocean",
  "sunset",
  "midnight-violet",
  "academic",
  "rose",
];

export const VALID_SLIDE_THEMES = [...SLIDE_TEMPLATES, ...LEGACY_SLIDE_THEMES];

export const VALID_SLIDE_LAYOUTS = [
  "cover",
  "agenda",
  "cards",
  "stats",
  "split",
  "process",
  "comparison",
  "conclusion",
];

const slideCardSchema = new mongoose.Schema(
  {
    icon: { type: String, default: "", maxlength: 40 },
    title: { type: String, default: "", maxlength: 200 },
    desc: { type: String, default: "", maxlength: 800 },
  },
  { _id: false },
);

const slideStatSchema = new mongoose.Schema(
  {
    icon: { type: String, default: "", maxlength: 40 },
    value: { type: String, default: "", maxlength: 60 },
    label: { type: String, default: "", maxlength: 140 },
    desc: { type: String, default: "", maxlength: 500 },
  },
  { _id: false },
);

const slideStepSchema = new mongoose.Schema(
  {
    icon: { type: String, default: "", maxlength: 40 },
    step: { type: String, default: "", maxlength: 20 },
    title: { type: String, default: "", maxlength: 200 },
    desc: { type: String, default: "", maxlength: 800 },
  },
  { _id: false },
);

const slideColumnSchema = new mongoose.Schema(
  {
    icon: { type: String, default: "", maxlength: 40 },
    title: { type: String, default: "", maxlength: 200 },
    points: { type: [String], default: [] },
  },
  { _id: false },
);

const slideItemSchema = new mongoose.Schema(
  {
    icon: { type: String, default: "", maxlength: 40 },
    id: { type: mongoose.Schema.Types.Mixed },
    layout: {
      type: String,
      enum: VALID_SLIDE_LAYOUTS,
      default: "split",
    },
    badge: { type: String, default: "", maxlength: 120 },
    title: { type: String, default: "", maxlength: 300 },
    subtitle: { type: String, default: "", maxlength: 600 },
    bullets: { type: [String], default: [] },
    cards: { type: [slideCardSchema], default: [] },
    stats: { type: [slideStatSchema], default: [] },
    steps: { type: [slideStepSchema], default: [] },
    columns: { type: [slideColumnSchema], default: [] },
    quote: { type: String, default: "", maxlength: 800 },
  },
  { _id: false },
);

const slideDeckSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    themeId: {
      type: String,
      enum: VALID_SLIDE_THEMES,
      default: SLIDE_TEMPLATES[0],
    },
    slideCount: { type: Number, default: 0 },
    slides: {
      type: [slideItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1 && arr.length <= 30,
        message: "Slaydlar soni 1 dan 30 tagacha bo'lishi kerak",
      },
    },
  },
  { timestamps: true },
);

slideDeckSchema.index({ owner: 1, updatedAt: -1 });

export default mongoose.model("SlideDeck", slideDeckSchema);
