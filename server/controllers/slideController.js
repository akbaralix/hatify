import SlideDeck, {
  SLIDE_TEMPLATES,
  VALID_SLIDE_LAYOUTS,
  VALID_SLIDE_THEMES,
} from "../db/Slide/SlideDeck.js";
import { cleanIcon } from "../utils/slideIcons.js";
import { isValidObjectId } from "../utils/validators.js";

const DECK_NOT_FOUND = "Taqdimot topilmadi";
const MAX_LISTED_DECKS = 50;
const DEFAULT_THEME_ID = SLIDE_TEMPLATES[0];

/** Istalgan qiymatni qirqilgan va uzunligi cheklangan qatorga aylantiradi (null/undefined → ""). */
function cleanStr(val, maxLen = 400) {
  return String(val ?? "").trim().slice(0, maxLen);
}

function normalizeAndValidateSlideDeckPayload(body = {}) {
  const { title, themeId, slides } = body || {};

  if (!Array.isArray(slides) || slides.length < 1 || slides.length > 30) {
    return {
      error: "Taqdimotda kamida 1 ta va ko'pi bilan 30 ta slayd bo'lishi kerak",
    };
  }

  const normalizedSlides = slides.map((s, idx) => {
    const rawLayout = cleanStr(s?.layout, 32);
    const layout = VALID_SLIDE_LAYOUTS.includes(rawLayout)
      ? rawLayout
      : idx === 0
        ? "cover"
        : "split";

    const bullets = Array.isArray(s?.bullets)
      ? s.bullets
          .slice(0, 10)
          .map((b) => cleanStr(b, 400))
          .filter(Boolean)
      : [];

    const cards = Array.isArray(s?.cards)
      ? s.cards.slice(0, 6).map((c) => ({
          icon: cleanIcon(c?.icon),
          title: cleanStr(c?.title, 200),
          desc: cleanStr(c?.desc, 800),
        }))
      : [];

    const stats = Array.isArray(s?.stats)
      ? s.stats.slice(0, 6).map((st) => ({
          icon: cleanIcon(st?.icon),
          value: cleanStr(st?.value, 60),
          label: cleanStr(st?.label, 140),
          desc: cleanStr(st?.desc, 500),
        }))
      : [];

    const steps = Array.isArray(s?.steps)
      ? s.steps.slice(0, 6).map((sp, spIdx) => ({
          step: cleanStr(sp?.step, 20) || String(spIdx + 1).padStart(2, "0"),
          icon: cleanIcon(sp?.icon),
          title: cleanStr(sp?.title, 200),
          desc: cleanStr(sp?.desc, 800),
        }))
      : [];

    const columns = Array.isArray(s?.columns)
      ? s.columns.slice(0, 4).map((col) => ({
          icon: cleanIcon(col?.icon),
          title: cleanStr(col?.title, 200),
          points: Array.isArray(col?.points)
            ? col.points
                .slice(0, 10)
                .map((p) => cleanStr(p, 400))
                .filter(Boolean)
            : [],
        }))
      : [];

    const rawId = s?.id;
    const safeId =
      typeof rawId === "number" && Number.isFinite(rawId)
        ? rawId
        : cleanStr(rawId, 64) || idx + 1;

    return {
      id: safeId,
      layout,
      icon: cleanIcon(s?.icon),
      badge: cleanStr(s?.badge, 120),
      title: cleanStr(s?.title, 300) || `Slayd ${idx + 1}`,
      subtitle: cleanStr(s?.subtitle, 600),
      bullets,
      cards,
      stats,
      steps,
      columns,
      quote: cleanStr(s?.quote, 800),
    };
  });

  const derivedTitle =
    cleanStr(title, 200) ||
    cleanStr(normalizedSlides[0]?.title, 200) ||
    "Taqdimot";

  const rawThemeId = cleanStr(themeId, 40);
  const safeThemeId = VALID_SLIDE_THEMES.includes(rawThemeId)
    ? rawThemeId
    : DEFAULT_THEME_ID;

  return {
    data: {
      title: derivedTitle,
      themeId: safeThemeId,
      slideCount: normalizedSlides.length,
      slides: normalizedSlides,
    },
  };
}

function toDeckSummary(doc) {
  const obj = typeof doc?.toObject === "function" ? doc.toObject() : doc;
  const first = Array.isArray(obj?.slides) && obj.slides[0] ? obj.slides[0] : {};
  return {
    _id: obj._id,
    title: obj.title,
    themeId: obj.themeId,
    slideCount: obj.slideCount ?? obj.slides?.length ?? 0,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
    preview: {
      layout: first.layout || "cover",
      icon: first.icon || "",
      badge: first.badge || "",
      title: first.title || obj.title,
      subtitle: first.subtitle || "",
      bullets: Array.isArray(first.bullets) ? first.bullets : [],
    },
  };
}

export async function getMySlideDecks(req, res) {
  try {
    const docs = await SlideDeck.find({ owner: req.user._id })
      .sort({ updatedAt: -1 })
      .limit(MAX_LISTED_DECKS)
      .select("title themeId slideCount createdAt updatedAt slides")
      .slice("slides", 1)
      .lean();

    return res.json({ decks: docs.map(toDeckSummary) });
  } catch (err) {
    console.error("getMySlideDecks error:", err);
    return res.status(500).json({ error: "Saqlangan slaydlarni olishda xatolik" });
  }
}

export async function getSlideDeckById(req, res) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: DECK_NOT_FOUND });
    }

    const deck = await SlideDeck.findOne({
      _id: req.params.id,
      owner: req.user._id,
    }).lean();

    if (!deck) {
      return res.status(404).json({ error: DECK_NOT_FOUND });
    }

    return res.json({ deck });
  } catch (err) {
    console.error("getSlideDeckById error:", err);
    return res.status(500).json({ error: "Taqdimotni yuklashda xatolik" });
  }
}

export async function createSlideDeck(req, res) {
  try {
    const { error, data } = normalizeAndValidateSlideDeckPayload(req.body);
    if (error) {
      return res.status(400).json({ error });
    }

    const deck = await SlideDeck.create({ owner: req.user._id, ...data });

    return res.status(201).json({
      success: true,
      deck,
      summary: toDeckSummary(deck),
    });
  } catch (err) {
    console.error("createSlideDeck error:", err);
    return res.status(500).json({ error: "Taqdimotni saqlashda xatolik" });
  }
}

export async function updateSlideDeck(req, res) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: DECK_NOT_FOUND });
    }

    const { error, data } = normalizeAndValidateSlideDeckPayload(req.body);
    if (error) {
      return res.status(400).json({ error });
    }

    const deck = await SlideDeck.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      data,
      { returnDocument: "after", runValidators: true },
    );

    if (!deck) {
      return res.status(404).json({ error: DECK_NOT_FOUND });
    }

    return res.json({
      success: true,
      deck,
      summary: toDeckSummary(deck),
    });
  } catch (err) {
    console.error("updateSlideDeck error:", err);
    return res.status(500).json({ error: "Taqdimotni yangilashda xatolik" });
  }
}

export async function deleteSlideDeck(req, res) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: DECK_NOT_FOUND });
    }

    const deleted = await SlideDeck.findOneAndDelete({
      _id: req.params.id,
      owner: req.user._id,
    });

    if (!deleted) {
      return res.status(404).json({ error: DECK_NOT_FOUND });
    }

    return res.json({ success: true });
  } catch (err) {
    console.error("deleteSlideDeck error:", err);
    return res.status(500).json({ error: "Taqdimotni o'chirishda xatolik" });
  }
}
