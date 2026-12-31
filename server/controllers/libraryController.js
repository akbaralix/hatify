import QuizGame from "../db/Quiz/QuizGame.js";
import { PlanLimitError, createQuizWithinLimit } from "../services/planService.js";
import { drawQuestions } from "../utils/quizSnapshot.js";
import { createMicroCache } from "../utils/microCache.js";
import { buildSearchRegex, isValidObjectId } from "../utils/validators.js";

const SERVER_ERROR = "Server xatosi";
const PAGE_SIZE = 24;
const MAX_PAGE = 500;
const LEVELS = ["maktab", "institut"];

/** To'plam deyarli o'zgarmaydi va hamma uchun bir xil — bazaga har ochilishda murojaat qilinmaydi. */
const pagesCache = createMicroCache({ ttlMs: 60 * 1000, maxEntries: 300 });
const filtersCache = createMicroCache({ ttlMs: 10 * 60 * 1000, maxEntries: 1 });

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
    if (level) filter["library.level"] = level;
    if (subject) filter["library.subject"] = subject;
    if (grade) {
      // Sinfi ko'rsatilmagan maktab viktorinasi (masalan, bayroqlar) hamma sinfga mos
      filter["library.level"] = "maktab";
      filter["library.grade"] = { $in: [grade, null] };
    }
    if (q) {
      const regex = buildSearchRegex(q);
      filter.$or = [{ title: regex }, { "library.subject": regex }];
    }

    const key = JSON.stringify([level, subject, grade, q.toLowerCase(), page]);
    const result = await pagesCache.get(key, async () => {
      const [games, total] = await Promise.all([
        QuizGame.find(filter)
          .select("title description gameMode questionCount drawCount playCount library")
          // rank fan ichida hisoblanadi — filtrsiz ro'yxatda fanlar aralash, avval maktab chiqadi
          .sort({ "library.rank": 1, "library.level": -1, _id: 1 })
          .skip((page - 1) * PAGE_SIZE)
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
            _id: { level: "$library.level", subject: "$library.subject", grade: "$library.grade" },
            count: { $sum: 1 },
          },
        },
      ]);
      return rows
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
