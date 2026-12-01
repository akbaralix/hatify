import mongoose from "mongoose";

export const VALID_SLIDE_THEMES = [
  "hatify-purple",
  "dark-pro",
  "warm-cream",
  "emerald",
  "graphite",
];

export const VALID_SLIDE_LAYOUTS = [
  "cover",
  "cards",
  "stats",
  "split",
  "process",
  "comparison",
  "conclusion",
];

export const VALID_IMAGE_KEYS = [
  "tech",
  "strategy",
  "science",
  "education",
  "studio",
  "indigo",
  "cosmic",
  "library",
];

const slideCardSchema = new mongoose.Schema(
  {
    title: { type: String, default: "", maxlength: 200 },
    desc: { type: String, default: "", maxlength: 800 },
  },
  { _id: false },
);

const slideStatSchema = new mongoose.Schema(
  {
    value: { type: String, default: "", maxlength: 60 },
    label: { type: String, default: "", maxlength: 140 },
    desc: { type: String, default: "", maxlength: 500 },
  },
  { _id: false },
);

const slideStepSchema = new mongoose.Schema(
  {
    step: { type: String, default: "", maxlength: 20 },
    title: { type: String, default: "", maxlength: 200 },
    desc: { type: String, default: "", maxlength: 800 },
  },
  { _id: false },
);

const slideColumnSchema = new mongoose.Schema(
  {
    title: { type: String, default: "", maxlength: 200 },
    points: { type: [String], default: [] },
  },
  { _id: false },
);

const slideItemSchema = new mongoose.Schema(
  {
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
    imageKeyword: { type: String, default: "", maxlength: 200 },
    imageKey: { type: String, default: "", maxlength: 40 },
    imageUrl: { type: String, default: "", maxlength: 1000 },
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
      default: "hatify-purple",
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
