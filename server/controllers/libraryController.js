import QuizGame from "../db/Quiz/QuizGame.js";
import { PlanLimitError, createQuizWithinLimit } from "../services/planService.js";
import { drawQuestions } from "../utils/quizSnapshot.js";
import { createMicroCache } from "../utils/microCache.js";
import { indexEntry, searchEntries } from "../utils/fuzzySearch.js";
import { isValidObjectId } from "../utils/validators.js";

const SERVER_ERROR = "Server xatosi";
const PAGE_SIZE = 24;
const MAX_PAGE = 500;
const CARD_FIELDS = "title description gameMode questionCount drawCount playCount library";
// rank fan ichida hisoblanadi — filtrsiz ro'yxatda fanlar aralash, avval maktab chiqadi
const LIST_ORDER = { "library.rank": 1, "library.level": -1, _id: 1 };
const LEVELS = ["maktab", "institut"];

/** To'plam deyarli o'zgarmaydi va hamma uchun bir xil — bazaga har ochilishda murojaat qilinmaydi. */
const pagesCache = createMicroCache({ ttlMs: 60 * 1000, maxEntries: 300 });
/** Qidiruv uchun tayyorlangan ro'yxatlar (savollarsiz), filtr bo'yicha. */
const searchCache = createMicroCache({ ttlMs: 60 * 1000, maxEntries: 20 });
const filtersCache = createMicroCache({ ttlMs: 10 * 60 * 1000, maxEntries: 1 });

/** Nom, fan va sinf bo'yicha qidiruv; imlo xatosi bo'lsa ham topadi. */
async function searchLibrary(filterKey, filter, q) {
  const entries = await searchCache.get(filterKey, async () => {
    const quizzes = await QuizGame.find(filter).select(CARD_FIELDS).sort(LIST_ORDER).lean();
    return quizzes.map((quiz) => {
      const { subject, grade, level, alsoLevel } = quiz.library;
      return indexEntry(quiz, [quiz.title, subject, `${grade ? `${grade}-sinf` : ""} ${level} ${alsoLevel ?? ""}`]);
    });
  });
  return searchEntries(entries, q);
}

const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");

// Hatify to'plami ro'yxati (savollarsiz, sahifalab)
export async function getLibraryQuizzes(req, res) {
  try {
    const level = LEVELS.includes(req.query.level) ? req.query.level : "";
    const subject = text(req.query.subject, 60);
    const gradeNumber = Number(req.query.grade);
    const grade = Number.isInteger(gradeNumber) && gradeNumber >= 1 && gradeNumber <= 11 ? gradeNumber : 0;
    const q = text(req.query.q, 80);
    const page = Math.min(Math.max(Math.trunc(Number(req.query.page)) || 1, 1), MAX_PAGE);

    const filter = { "library.key": { $exists: true }, isPublic: true };
    if (level) filter.$and = [{ $or: [{ "library.level": level }, { "library.alsoLevel": level }] }];
    if (subject) filter["library.subject"] = subject;
    if (grade) {
      // Sinfi ko'rsatilmagan maktab viktorinasi (masalan, bayroqlar) hamma sinfga mos
      filter["library.level"] = "maktab";
      filter["library.grade"] = { $in: [grade, null] };
    }

    const filterKey = JSON.stringify([level, subject, grade]);
    const result = await pagesCache.get(JSON.stringify([filterKey, q.toLowerCase(), page]), async () => {
      const start = (page - 1) * PAGE_SIZE;
      if (q) {
        const found = await searchLibrary(filterKey, filter, q);
        const games = found.slice(start, start + PAGE_SIZE);
        return { games, total: found.length, page, hasMore: start + PAGE_SIZE < found.length };
      }
      const [games, total] = await Promise.all([
        QuizGame.find(filter)
          .select(CARD_FIELDS)
          .sort(LIST_ORDER)
          .skip(start)
          .limit(PAGE_SIZE)
          .lean(),
        QuizGame.countDocuments(filter),
      ]);
      return { games, total, page, hasMore: page * PAGE_SIZE < total };
    });
    res.json(result);
  } catch (err) {
    console.error("getLibraryQuizzes error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

// To'plamda qaysi daraja, fan va sinflar borligi: [{ level, subject, grade, count }]
export async function getLibraryFilters(req, res) {
  try {
    const groups = await filtersCache.get("all", async () => {
      const rows = await QuizGame.aggregate([
        { $match: { "library.key": { $exists: true }, isPublic: true } },
        {
          $group: {
            _id: {
              level: "$library.level",
              alsoLevel: "$library.alsoLevel",
              subject: "$library.subject",
              grade: "$library.grade",
            },
            count: { $sum: 1 },
          },
        },
      ]);
      return rows
        .flatMap(({ _id, count }) =>
          [_id.level, _id.alsoLevel].filter(Boolean).map((level) => ({ _id: { ..._id, level }, count })),
        )
        .map(({ _id, count }) => ({ level: _id.level, subject: _id.subject, grade: _id.grade ?? null, count }))
        .sort((a, b) => a.subject.localeCompare(b.subject) || (a.grade ?? 0) - (b.grade ?? 0));
    });
    res.json({ groups });
  } catch (err) {
    console.error("getLibraryFilters error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}

// To'plamdagi viktorinadan o'ziga tahrirlanadigan shaxsiy nusxa olish (tarif limitiga kiradi)
export async function copyLibraryQuiz(req, res) {
  try {
    const source = isValidObjectId(req.params.id)
      ? await QuizGame.findOne({
          _id: req.params.id,
          "library.key": { $exists: true },
          isPublic: true,
        })
          .select("title description gameMode questions drawCount")
          .lean()
      : null;
    if (!source) return res.status(404).json({ error: "Viktorina topilmadi" });

    const { title, description, gameMode } = source;
    const questions = drawQuestions(source);
    const quiz = await createQuizWithinLimit(req.user, {
      title,
      description,
      gameMode,
      questionCount: questions.length,
      questions: questions.map(({ _id, ...question }) => question),
      isPublic: false,
    });
    res.status(201).json({ success: true, quizId: String(quiz._id) });
  } catch (err) {
    if (err instanceof PlanLimitError) {
      return res.status(err.status).json({ code: err.code, error: err.message });
    }
    console.error("copyLibraryQuiz error:", err);
    res.status(500).json({ error: SERVER_ERROR });
  }
}
