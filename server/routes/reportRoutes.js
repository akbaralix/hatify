import express from "express";
import mongoose from "mongoose";
import { authMiddleware } from "../middleware/authMiddleware.js";
import GameSession from "../db/Quiz/GameSession.js";
import { hasActivePro } from "../db/User/User.js";
import { buildGameReport, buildReportWorkbook } from "../services/gameReport.js";
import { isValidObjectId } from "../utils/validators.js";

/** O'yin tarixi va hisobotlar (/api/reports): faqat o'yinni o'tkazgan boshlovchi ko'radi. */
const router = express.Router();
const PAGE_SIZE = 20;
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

router.use(authMiddleware, (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// Tugagan, kamida bitta savoli o'ynalgan o'yinlar (juda eski yozuvlarda savollar nusxasi yo'q)
const finishedGames = (hostId) => ({
  host: hostId,
  status: "ended",
  currentQuestion: { $gte: 0 },
  "players.0": { $exists: true },
  "quizSnapshot.questions.0": { $exists: true },
});

/** GET /api/reports?before=<id> — eng yangisidan, 20 tadan. */
router.get("/", async (req, res) => {
  const { before } = req.query;
  const filter = finishedGames(req.user._id);
  if (typeof before === "string" && isValidObjectId(before)) {
    filter._id = { $lt: new mongoose.Types.ObjectId(before) };
  }
  // O'yinchilar javoblari og'ir — ro'yxatga faqat sonlari olinadi
  const rows = await GameSession.aggregate([
    { $match: filter },
    { $sort: { _id: -1 } },
    { $limit: PAGE_SIZE + 1 },
    {
      $project: {
        title: "$quizSnapshot.title",
        playedAt: "$startedAt",
        playerCount: { $size: "$players" },
      },
    },
  ]);
  const page = rows.slice(0, PAGE_SIZE);
  res.json({
    success: true,
    games: page.map((g) => ({
      id: String(g._id),
      title: g.title || "Viktorina",
      playedAt: g.playedAt,
      playerCount: g.playerCount,
    })),
    nextBefore: rows.length > PAGE_SIZE ? String(page.at(-1)._id) : null,
  });
});

/** O'yinni topib req.report ga qo'yadi; begona yoki tugamagan o'yin — 404. */
async function loadReport(req, res, next) {
  const session = isValidObjectId(req.params.id)
    ? await GameSession.findOne({ ...finishedGames(req.user._id), _id: req.params.id }).lean()
    : null;
  if (!session) return res.status(404).json({ error: "O'yin hisoboti topilmadi." });
  req.report = buildGameReport(session);
  return next();
}

router.get("/:id", loadReport, (req, res) => {
  res.json({ success: true, report: req.report });
});

function requirePro(req, res, next) {
  if (hasActivePro(req.user)) return next();
  return res.status(403).json({
    code: "PRO_REQUIRED",
    error: "Hisobotni Excel'da yuklab olish Pro obunada ochiladi. Saytda ko'rish hammaga bepul.",
  });
}

router.get("/:id/excel", requirePro, loadReport, async (req, res) => {
  const file = await buildReportWorkbook(req.report);
  res.set({ "Content-Type": XLSX_MIME, "Content-Disposition": 'attachment; filename="hisobot.xlsx"' });
  res.send(file);
});

export default router;
