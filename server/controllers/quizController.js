import mongoose from "mongoose";
import { Type } from "@google/genai";
import QuizGame from "../db/Quiz/QuizGame.js";
import GameSession from "../db/Quiz/GameSession.js";
import { isDbConnected } from "../db/db.js";
import {
  createMemoryGameSession,
  createMemoryQuiz,
  deleteMemoryQuizByIdAndHost,
  endMemorySessionsForHost,
  findMemoryQuizById,
  findMemoryQuizByIdAndHost,
  findMemoryQuizzesByHost,
  findMemorySessionById,
  findMemorySessionByPin,
  findMemoryUserById,
  listPublicMemoryQuizzes,
  toggleMemoryQuizVisibility,
  updateMemoryQuizByIdAndHost,
} from "../db/memoryStore.js";
import { clearSessionTimers, endGameByHost } from "../socket/gameSocket.js";
import { createGeminiClient } from "../utils/geminiClient.js";
import { hasActivePro } from "../db/User/User.js";
import { searchTopicImages } from "../services/slideImageService.js";
import {
  QUIZ_CATEGORIES,
  ensureAllOfficialQuizzesInDb,
  ensureOfficialQuizInDb,
  incrementOfficialMemoryPlayCount,
  isOfficialQuizId,
  listOfficialQuizSummaries,
} from "../data/officialQuizzes.js";

function isValidDbId(id) {
  return typeof id === "string" && mongoose.Types.ObjectId.isValid(id);
}

// 6 raqamli noyob PIN yaratish
function generatePin() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function clampInt(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeQuizCategory(raw) {
  if (typeof raw !== "string") return "Umumiy";
  const clean = raw.trim();
  const matched = QUIZ_CATEGORIES.find(
    (c) => c.toLowerCase() === clean.toLowerCase(),
  );
  return matched || "Umumiy";
}

function normalizeAndValidateQuizPayload(body = {}) {
  const { title, description, questions, category, isPublic } = body;

  if (
    typeof title !== "string" ||
    !title.trim() ||
    !Array.isArray(questions) ||
    questions.length < 5 ||
    questions.length > 25
  ) {
    return {
      error: "Sarlavha kiritilishi va 5-25 ta savol bo'lishi shart",
    };
  }

  const normalizedQuestions = [];
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!q || typeof q.text !== "string" || !q.text.trim()) {
      return { error: `${i + 1}-savol matni bo'sh bo'lishi mumkin emas` };
    }

    const qType = q.type === "true_false" ? "true_false" : "quiz";

    if (qType === "true_false") {
      const rawOpts = Array.isArray(q.options) ? q.options : [];
      const optTrue =
        typeof rawOpts[0] === "string" && rawOpts[0].trim()
          ? rawOpts[0].trim().slice(0, 100)
          : "To'g'ri";
      const optFalse =
        typeof rawOpts[1] === "string" && rawOpts[1].trim()
          ? rawOpts[1].trim().slice(0, 100)
          : "Noto'g'ri";

      const rawCorrect = Number(q.correctIndex);
      if (rawCorrect !== 0 && rawCorrect !== 1) {
        return { error: `${i + 1}-savolda To'g'ri yoki Noto'g'ri tanlanmagan` };
      }

      normalizedQuestions.push({
        type: "true_false",
        text: q.text.trim().slice(0, 500),
        options: [optTrue, optFalse],
        correctIndex: rawCorrect,
        timeLimit: clampInt(q.timeLimit, 5, 120, 20),
        points: clampInt(q.points, 50, 1000, 100),
        explanation:
          typeof q.explanation === "string"
            ? q.explanation.trim().slice(0, 500)
            : "",
      });
      continue;
    }

    if (!Array.isArray(q.options)) {
      return { error: `${i + 1}-savol variantlari noto'g'ri formatda` };
    }

    const rawOptions = q.options.map((opt) =>
      typeof opt === "string" ? opt.trim() : String(opt ?? "").trim(),
    );
    const nonEmptyEntries = rawOptions
      .map((opt, idx) => ({ opt, idx }))
      .filter((entry) => entry.opt !== "");

    if (nonEmptyEntries.length < 2 || nonEmptyEntries.length > 4) {
      return {
        error: `${i + 1}-savolda 2 tadan 4 tagacha to'ldirilgan variant bo'lishi kerak`,
      };
    }

    const rawCorrect = Number(q.correctIndex);
    if (!Number.isInteger(rawCorrect)) {
      return { error: `${i + 1}-savolda to'g'ri javob tanlanmagan` };
    }

    let mappedCorrectIndex = nonEmptyEntries.findIndex(
      (entry) => entry.idx === rawCorrect,
    );
    if (mappedCorrectIndex === -1) {
      if (rawCorrect >= 0 && rawCorrect < nonEmptyEntries.length) {
        mappedCorrectIndex = rawCorrect;
      } else {
        return { error: `${i + 1}-savolning to'g'ri javobi noto'g'ri` };
      }
    }

    normalizedQuestions.push({
      type: "quiz",
      text: q.text.trim().slice(0, 500),
      options: nonEmptyEntries.map((entry) => entry.opt.slice(0, 200)),
      correctIndex: mappedCorrectIndex,
      timeLimit: clampInt(q.timeLimit, 5, 120, 20),
      points: clampInt(q.points, 50, 1000, 100),
      explanation:
        typeof q.explanation === "string"
          ? q.explanation.trim().slice(0, 500)
          : "",
    });
  }

  const allTrueFalse = normalizedQuestions.every(
    (item) => item.type === "true_false",
  );
  const someTrueFalse = normalizedQuestions.some(
    (item) => item.type === "true_false",
  );
  const gameMode = allTrueFalse
    ? "true_false"
    : someTrueFalse
      ? "mixed"
      : "quiz";

  const normalizedPayload = {
    title: title.trim().slice(0, 100),
    description:
      typeof description === "string" ? description.trim().slice(0, 500) : "",
    category: normalizeQuizCategory(category),
    gameMode,
    questionCount: normalizedQuestions.length,
    questions: normalizedQuestions,
  };
  if (typeof isPublic === "boolean") {
    normalizedPayload.isPublic = isPublic;
  }

  return {
    data: normalizedPayload,
  };
}

// ===================== QUIZ GAME CRUD =====================

// Yangi viktorina yaratish
export async function createQuizGame(req, res) {
  try {
    const { error, data } = normalizeAndValidateQuizPayload(req.body);
    if (error) {
      return res.status(400).json({ error });
    }

    const quiz = isDbConnected()
      ? await QuizGame.create({
          host: req.user._id,
          ...data,
        })
      : createMemoryQuiz({
          host: req.user._id,
          ...data,
        });

    res.status(201).json({ success: true, quiz });
  } catch (err) {
    console.error("createQuizGame error:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
}

// Foydalanuvchining barcha viktorinalari
export async function getMyQuizGames(req, res) {
  try {
    const games = isDbConnected()
      ? await QuizGame.find({ host: req.user._id, isOfficial: { $ne: true } })
          .sort({ createdAt: -1 })
          .select("-questions")
      : findMemoryQuizzesByHost(req.user._id);
    res.json({ games });
  } catch (err) {
    console.error("getMyQuizGames error:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
}

// Bitta viktorina (savollar bilan) - faqat host uchun
export async function getQuizGameById(req, res) {
  try {
    const dbOnline = isDbConnected();
    if (dbOnline && !isValidDbId(req.params.id)) {
      return res.status(404).json({ error: "Viktorina topilmadi" });
    }
    const quiz = dbOnline
      ? await QuizGame.findOne({
          _id: req.params.id,
          host: req.user._id,
        })
      : findMemoryQuizByIdAndHost(req.params.id, req.user._id);
    if (!quiz) return res.status(404).json({ error: "Viktorina topilmadi" });
    res.json({ quiz });
  } catch (err) {
    console.error("getQuizGameById error:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
}

// Viktorinani yangilash
export async function updateQuizGame(req, res) {
  try {
    const dbOnline = isDbConnected();
    if (dbOnline && !isValidDbId(req.params.id)) {
      return res.status(404).json({ error: "Viktorina topilmadi" });
    }
    const { error, data } = normalizeAndValidateQuizPayload(req.body);
    if (error) {
      return res.status(400).json({ error });
    }

    const quiz = dbOnline
      ? await QuizGame.findOneAndUpdate(
          { _id: req.params.id, host: req.user._id },
          data,
          { returnDocument: "after", runValidators: true },
        )
      : updateMemoryQuizByIdAndHost(req.params.id, req.user._id, data);
    if (!quiz) return res.status(404).json({ error: "Viktorina topilmadi" });
    res.json({ success: true, quiz });
  } catch (err) {
    console.error("updateQuizGame error:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
}

// Viktorinani o'chirish
export async function deleteQuizGame(req, res) {
  try {
    const dbOnline = isDbConnected();
    if (dbOnline && !isValidDbId(req.params.id)) {
      return res.status(404).json({ error: "Viktorina topilmadi" });
    }
    const quiz = dbOnline
      ? await QuizGame.findOneAndDelete({
          _id: req.params.id,
          host: req.user._id,
          isOfficial: { $ne: true },
        })
      : deleteMemoryQuizByIdAndHost(req.params.id, req.user._id);
    if (!quiz) return res.status(404).json({ error: "Viktorina topilmadi" });
    res.json({ success: true });
  } catch (err) {
    console.error("deleteQuizGame error:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
}

// Viktorinaning ommaviylik holatini o'zgartirish (Ommaviy / Shaxsiy)
export async function toggleQuizVisibility(req, res) {
  try {
    const dbOnline = isDbConnected();
    if (dbOnline && !isValidDbId(req.params.id)) {
      return res.status(404).json({ error: "Viktorina topilmadi" });
    }
    if (isOfficialQuizId(req.params.id)) {
      return res
        .status(403)
        .json({ error: "Rasmiy viktorinalarni o'zgartirib bo'lmaydi" });
    }

    const requestedPublic =
      typeof req.body?.isPublic === "boolean" ? req.body.isPublic : undefined;

    if (dbOnline) {
      const existing = await QuizGame.findOne({
        _id: req.params.id,
        host: req.user._id,
        isOfficial: { $ne: true },
      }).select("_id isPublic");
      if (!existing) {
        return res.status(404).json({ error: "Viktorina topilmadi" });
      }
      const nextPublic =
        requestedPublic !== undefined
          ? requestedPublic
          : existing.isPublic === false;
      const updated = await QuizGame.findOneAndUpdate(
        { _id: req.params.id, host: req.user._id, isOfficial: { $ne: true } },
        { isPublic: nextPublic },
        { returnDocument: "after" },
      ).select("-questions");
      return res.json({ success: true, quiz: updated });
    }

    const updatedMem = toggleMemoryQuizVisibility(
      req.params.id,
      req.user._id,
      requestedPublic,
    );
    if (!updatedMem) {
      return res.status(404).json({ error: "Viktorina topilmadi" });
    }
    const { questions: _q, ...safeQuiz } = updatedMem;
    return res.json({ success: true, quiz: safeQuiz });
  } catch (err) {
    console.error("toggleQuizVisibility error:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
}

// Ommaviy viktorinalar (Hatify tanlovi + Jamoa viktorinalari)
export async function getPublicQuizGames(req, res) {
  try {
    const rawCategory =
      typeof req.query?.category === "string" ? req.query.category.trim() : "";
    const category =
      rawCategory && rawCategory.toLowerCase() !== "barchasi"
        ? normalizeQuizCategory(rawCategory)
        : "";
    const rawSearch =
      typeof req.query?.q === "string" ? req.query.q.trim().slice(0, 80) : "";
    const rawMode =
      typeof req.query?.mode === "string" ? req.query.mode.trim() : "";
    const modeFilter = ["quiz", "true_false", "mixed"].includes(rawMode)
      ? rawMode
      : "";

    if (isDbConnected()) {
      await ensureAllOfficialQuizzesInDb(QuizGame);

      const sharedFilter = { isPublic: true };
      if (category) {
        sharedFilter.category = category;
      }
      if (modeFilter) {
        sharedFilter.gameMode = modeFilter;
      }
      if (rawSearch) {
        const searchRegex = new RegExp(escapeRegex(rawSearch), "i");
        sharedFilter.$or = [{ title: searchRegex }, { description: searchRegex }];
      }

      const [officialDocs, communityDocs] = await Promise.all([
        QuizGame.find({ ...sharedFilter, isOfficial: true })
          .select("-questions")
          .sort({ playCount: -1, createdAt: 1 })
          .lean(),
        QuizGame.find({ ...sharedFilter, isOfficial: { $ne: true } })
          .select("-questions")
          .populate(
            "host",
            "firstName lastName username telegramUsername profilePic",
          )
          .sort({ playCount: -1, createdAt: -1 })
          .limit(60)
          .lean(),
      ]);

      const officialGames = officialDocs.map((doc) => ({
        ...doc,
        category: doc.category || "Umumiy",
        isOfficial: true,
        isPublic: true,
        author: {
          name: "Hatify",
          username: "hatify",
        },
      }));

      const communityGames = communityDocs.map((doc) => {
        const hostObj =
          doc.host && typeof doc.host === "object" ? doc.host : null;
        const fullName = hostObj
          ? `${hostObj.firstName || ""} ${hostObj.lastName || ""}`.trim()
          : "";
        const username = (
          hostObj?.username ||
          hostObj?.telegramUsername ||
          ""
        ).replace(/^@/, "");
        return {
          ...doc,
          host: hostObj?._id || doc.host,
          category: doc.category || "Umumiy",
          isOfficial: false,
          isPublic: true,
          author: {
            _id: hostObj?._id || null,
            name: fullName || (username ? `@${username}` : "Hatify a'zosi"),
            username,
            profilePic: hostObj?.profilePic || "",
          },
        };
      });

      return res.json({
        officialGames,
        communityGames,
        categories: ["Barchasi", ...QUIZ_CATEGORIES],
      });
    }

    const matchesQuery = (item) => {
      if (category && (item.category || "Umumiy") !== category) return false;
      if (modeFilter && item.gameMode !== modeFilter) return false;
      if (rawSearch) {
        const needle = rawSearch.toLowerCase();
        const titleHit = (item.title || "").toLowerCase().includes(needle);
        const descHit = (item.description || "").toLowerCase().includes(needle);
        if (!titleHit && !descHit) return false;
      }
      return true;
    };

    const officialGames = listOfficialQuizSummaries().filter(matchesQuery);
    const communityGames = listPublicMemoryQuizzes().filter(matchesQuery);

    return res.json({
      officialGames,
      communityGames,
      categories: ["Barchasi", ...QUIZ_CATEGORIES],
    });
  } catch (err) {
    console.error("getPublicQuizGames error:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
}

// ===================== AI QUIZ GENERATOR =====================

export async function generateAiQuiz(req, res) {
  try {
    const ai = createGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          "Serverda Gemini API kaliti sozlanmagan. Iltimos, Secrets bo'limidan GEMINI_API_KEY ni tekshiring.",
      });
    }

    const {
      topic,
      count = 8,
      difficulty = "o'rtacha",
      timeLimit = 20,
      questionFormat = "quiz",
    } = req.body || {};

    const cleanTopic = typeof topic === "string" ? topic.trim() : "";
    if (!cleanTopic) {
      return res.status(400).json({ error: "Iltimos, mavzu nomini kiriting" });
    }

    const safeCount = clampInt(count, 5, 25, 8);
    const safeTimeLimit = clampInt(timeLimit, 5, 120, 20);
    const safeFormat = ["quiz", "true_false", "mixed"].includes(questionFormat)
      ? questionFormat
      : "quiz";

    const difficultyText =
      difficulty === "oson"
        ? "oson darajadagi"
        : difficulty === "qiyin"
          ? "murakkab, chuqur fikrlash talab qiladigan"
          : difficulty === "aralash"
            ? "har xil qiyinlikdagi (osondan qiyingacha)"
            : "o'rtacha darajadagi";

    let formatRules = "";
    if (safeFormat === "true_false") {
      formatRules = `BARCHA ${safeCount} ta savol Hatify uslubidagi "To'g'ri / Noto'g'ri" (True/False) formatida bo'lsin:
- "type": "true_false"
- "text": aniq fakt yoki fikr bayoni (masalan, "Yer Quyosh atrofida 365 kunda bir marta aylanadi" yoki chalg'ituvchi noto'g'ri bayon).
- "options": aniq ["To'g'ri", "Noto'g'ri"]
- "correctIndex": 0 (agar bayon to'g'ri bo'lsa) yoki 1 (agar bayon noto'g'ri bo'lsa). To'g'ri (0) va Noto'g'ri (1) javoblari taxminan teng va tasodifiy aralashtirilgan bo'lsin.`;
    } else if (safeFormat === "mixed") {
      formatRules = `Savollar ARALASH formatda bo'lsin (taxminan yarmi "quiz", yarmi "true_false"):
1) "quiz" turidagi savollar uchun: "type": "quiz", aniq 4 ta qisqa variantli "options", "correctIndex" 0..3 oralig'ida aralashtirilgan.
2) "true_false" turidagi savollar uchun: "type": "true_false", "options": ["To'g'ri", "Noto'g'ri"], "correctIndex": 0 ("To'g'ri") yoki 1 ("Noto'g'ri"), aniq fakt/bayon matni bilan.`;
    } else {
      formatRules = `BARCHA ${safeCount} ta savol 4 variantli test formatida bo'lsin:
- "type": "quiz"
- "options": aniq 4 ta qisqa va mantiqiy variant (1 ta to'g'ri va 3 ta chalg'ituvchi)
- "correctIndex": 0, 1, 2 yoki 3 (to'g'ri javob har safar turli o'rinda bo'lsin).`;
    }

    const prompt = `Siz professional ta'lim va viktorina tuzish ekspertisiz. '${cleanTopic.slice(0, 180)}' mavzusida (${difficultyText}) o'zbek tilida aniq ${safeCount} ta sifatli savol tuzing.

${formatRules}

Har bir savolda "explanation" maydonida nima uchun bu javob to'g'riligi o'zbek tilida 1-2 gap bilan qisqa tushuntirilsin.`;

    const response = await generateContentWithRetry(ai, {
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              type: {
                type: Type.STRING,
                description: "Savol turi: 'quiz' yoki 'true_false'",
              },
              text: {
                type: Type.STRING,
                description: "Savol yoki bayon matni",
              },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  "Variantlar ro'yxati (quiz uchun 4 ta, true_false uchun ['To\\'g\\'ri', 'Noto\\'g\\'ri'])",
              },
              correctIndex: {
                type: Type.INTEGER,
                description: "To'g'ri javob indeksi (0 dan boshlanadi)",
              },
              explanation: {
                type: Type.STRING,
                description: "To'g'ri javob izohi",
              },
            },
            required: ["text", "options", "correctIndex"],
          },
        },
      },
    });

    const rawText = (response.text || "[]").trim();
    const cleanedJson = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/, "")
      .replace(/```$/, "")
      .trim();

    let parsed = JSON.parse(cleanedJson);
    if (!Array.isArray(parsed) && parsed && typeof parsed === "object") {
      parsed =
        parsed.questions || parsed.tests || parsed.savollar || parsed.data || [];
    }

    if (!Array.isArray(parsed) || parsed.length === 0) {
      return res.status(502).json({
        error: "AI javobidan savollar ro'yxatini ajratib bo'lmadi",
      });
    }

    const normalized = parsed.slice(0, 25).map((item) => {
      const detectedTrueFalse =
        safeFormat === "true_false" ||
        (safeFormat === "mixed" &&
          (item?.type === "true_false" ||
            (Array.isArray(item?.options) && item.options.length === 2)));

      if (detectedTrueFalse) {
        let idx = Number(item?.correctIndex);
        if (idx !== 0 && idx !== 1) idx = 0;
        return {
          type: "true_false",
          text: String(item?.text || "").trim(),
          options: ["To'g'ri", "Noto'g'ri"],
          correctIndex: idx,
          timeLimit: safeTimeLimit,
          points: 100,
          explanation: item?.explanation ? String(item.explanation).trim() : "",
        };
      }

      const rawOpts = Array.isArray(item?.options)
        ? item.options.map((o) => String(o ?? "").trim()).filter(Boolean)
        : [];
      while (rawOpts.length < 4) {
        rawOpts.push(`Variant ${rawOpts.length + 1}`);
      }
      const finalOpts = rawOpts.slice(0, 4);
      let idx = Number(item?.correctIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= finalOpts.length) {
        idx = 0;
      }

      return {
        type: "quiz",
        text: String(item?.text || "").trim(),
        options: finalOpts,
        correctIndex: idx,
        timeLimit: safeTimeLimit,
        points: 100,
        explanation: item?.explanation ? String(item.explanation).trim() : "",
      };
    });

    res.json({ success: true, questions: normalized });
  } catch (err) {
    console.error("generateAiQuiz error:", err);
    const { status, error } = formatGeminiError(
      err,
      "AI orqali savollarni yaratishda xatolik yuz berdi",
    );
    res.status(status).json({ error });
  }
}

async function generateContentWithRetry(ai, params, maxAttempts = 2) {
  let lastErr;
  const isTransientError = (err) => {
    const status = Number(err?.status) || 0;
    const msg = String(err?.message || "");
    return (
      status === 503 ||
      status === 502 ||
      status === 504 ||
      msg.includes("UNAVAILABLE") ||
      msg.includes("high demand")
    );
  };
  const isQuotaError = (err) => {
    const status = Number(err?.status) || 0;
    const msg = String(err?.message || "");
    return status === 429 || msg.includes("RESOURCE_EXHAUSTED");
  };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastErr = err;
      if (!isTransientError(err) || attempt === maxAttempts) {
        break;
      }
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }

  if (
    params.model === "gemini-4-hydrogen" &&
    (isTransientError(lastErr) || isQuotaError(lastErr))
  ) {
    console.warn(
      `gemini-4-hydrogen failed (${Number(lastErr?.status) || "transient"}); falling back to gemini-3.1-flash-lite`,
    );
    return await ai.models.generateContent({
      ...params,
      model: "gemini-3.1-flash-lite",
    });
  }

  throw lastErr;
}

function formatGeminiError(err, fallbackMsg) {
  const rawMsg = String(err?.message || "");
  const status = Number(err?.status) || 500;
  if (
    rawMsg.includes("API_KEY_INVALID") ||
    rawMsg.includes("API key not valid") ||
    status === 403 ||
    rawMsg.includes("PERMISSION_DENIED")
  ) {
    return {
      status: status === 403 ? 403 : 400,
      error:
        "Gemini API kaliti noto'g'ri yoki ruxsati yo'q. Iltimos, Settings > Secrets bo'limidan to'g'ri GEMINI_API_KEY ni tekshiring.",
    };
  }
  if (status === 429 || rawMsg.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      error:
        "Gemini API limiti tugagan. Birozdan keyin urinib ko'ring yoki Settings > Secrets orqali faol kalit tanlang.",
    };
  }
  if (status === 503 || rawMsg.includes("UNAVAILABLE")) {
    return {
      status: 503,
      error:
        "AI xizmati hozirda yuklama ostida. Iltimos, bir necha soniyadan so'ng qayta urinib ko'ring.",
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    error: fallbackMsg,
  };
}

// ===================== AI SLIDES GENERATOR =====================

export async function generateAiSlides(req, res) {
  try {
    const ai = createGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          "Serverda Gemini API kaliti sozlanmagan. Iltimos, Secrets bo'limidan GEMINI_API_KEY ni tekshiring.",
      });
    }

    const { topic, count = 8 } = req.body || {};
    const cleanTopic = typeof topic === "string" ? topic.trim().slice(0, 300) : "";
    if (!cleanTopic) {
      return res
        .status(400)
        .json({ error: "Iltimos, taqdimot mavzusini kiriting" });
    }

    const safeCount = clampInt(count, 5, 20, 8);
    if (safeCount > 12 && !hasActivePro(req.user)) {
      return res.status(403).json({
        code: "PRO_REQUIRED",
        error:
          "15 va 20 ta slaydli taqdimotlar faqat Pro obuna foydalanuvchilari uchun mavjud.",
      });
    }

    const prompt = `Sen dunyo darajasidagi professional Gamma.app taqdimot dizayneri va analitigisan.
Mavzu: "${cleanTopic}"
Jami slaydlar soni: ${safeCount} ta.

QAT'IY QOIDA: Barcha sahifalar bir xil bo'lib qolishi mutlaqo MUMKIN EMAS! Har bir slayd quyidagi Gamma layoutlaridan biriga ega bo'lsin:
1. "cover" - Asosiy muqova (sarlavha, jozibali taglavha, 2 ta kirish fikri).
2. "cards" - 3 ta mustaqil tahliliy karta (har birida o'z sarlavhasi va batafsil tushuntirish matni).
3. "stats" - 3 ta muhim raqam/statistika (value: masalan "85%", "$2.4M", "3.5x"; label: ko'rsatkich nomi; desc: izoh).
4. "split" - Matn va yonidagi tasvir (chapda sarlavha, chuqur fikrlar bulletlari, o'ngda tasvir kalit so'zi).
5. "process" - 3 bosqichli jarayon (01, 02, 03 qadamlar, har birining nomi va tavsifi).
6. "comparison" - 2 tomonlama taqqoslash (masalan: "An'anaviy usul" vs "Zamonaviy innovatsion usul", har birida 2-3 ta band).
7. "conclusion" - Yakuniy xulosa (katta ilhomlantiruvchi iqtibos, asosiy xulosalar bulletlari).
Har bir "cover" va "split" slaydida internetdan aniq rasm topish uchun shu slayd mazmuniga mos 2-4 ta inglizcha so'zdan iborat "imageKeyword" maydoni majburiy bo'lsin (masalan: "solar system planets", "artificial intelligence robotics", "modern university classroom").

Slaydlar ketma-ketligi:
- 1-slayd doimo "cover"
- 2-slayd "cards" yoki "stats"
- 3-slayd "split"
- 4-slayd "process" yoki "comparison"
- Keyingi slaydlar navbatma-navbat: "stats", "cards", "split", "comparison"
- Oxirgi slayd "conclusion"

Javobni FAQAT toza JSON massiv ko'rinishida qaytar (markdown va boshqa matnsiz):
[
  {
    "id": 1,
    "layout": "cover",
    "badge": "Kirish",
    "title": "Mavzu nomi",
    "subtitle": "Kengroq tushuntirish va taqdimot g'oyasi",
    "bullets": ["Asosiy maqsad va yo'nalish", "Kutilayotgan natijalar"],
    "imageKeyword": "technology futuristic innovation concept"
  },
  {
    "id": 2,
    "layout": "cards",
    "badge": "Asosiy Ustunlar",
    "title": "Soha Yo'nalishlari",
    "subtitle": "Uchta asosiy strategik yo'nalish tahlili",
    "cards": [
      { "title": "1-yo'nalish", "desc": "Batafsil tushuntirish..." },
      { "title": "2-yo'nalish", "desc": "Batafsil tushuntirish..." },
      { "title": "3-yo'nalish", "desc": "Batafsil tushuntirish..." }
    ]
  },
  {
    "id": 3,
    "layout": "stats",
    "badge": "Raqamlar va Dalillar",
    "title": "Asosiy Ko'rsatkichlar",
    "subtitle": "Sohadagi eng muhim tahliliy ma'lumotlar",
    "stats": [
      { "value": "85%", "label": "Samaradorlik", "desc": "Jarayonlarni optimallashtirish hisobiga" },
      { "value": "2.4x", "label": "O'sish sur'ati", "desc": "So'nggi 3 yillik dinamika bo'yicha" },
      { "value": "100+", "label": "Amaliy yechimlar", "desc": "Global bozorda joriy qilingan loyihalar" }
    ]
  },
  {
    "id": 4,
    "layout": "split",
    "badge": "Tafsilotlar",
    "title": "Chuqur Tahlil",
    "subtitle": "Amaliy tajriba va asosiy omillar",
    "bullets": [
      "Birinchi muhim tahliliy fikr va asos",
      "Ikkinchi amaliy jihat va uning ahamiyati",
      "Uchinchi istiqbolli imkoniyat"
    ],
    "imageKeyword": "business analytics strategy planning modern"
  },
  {
    "id": 5,
    "layout": "process",
    "badge": "Bosqichlar",
    "title": "Amalga Oshirish Rejasi",
    "subtitle": "Muvaffaqiyatga eltuvchi qadamlar",
    "steps": [
      { "step": "01", "title": "Tadqiqot", "desc": "Dastlabki tahlil va rejalashtirish" },
      { "step": "02", "title": "Ishlab chiqish", "desc": "Asosiy yechimni tayyorlash va testlash" },
      { "step": "03", "title": "Kengaytirish", "desc": "To'liq joriy etish va monitoring" }
    ]
  },
  {
    "id": 6,
    "layout": "comparison",
    "badge": "Taqqoslash",
    "title": "Yondashuvlar Qiyosi",
    "subtitle": "Klassik va zamonaviy usullar farqi",
    "columns": [
      { "title": "An'anaviy usul", "points": ["Vaqt talab etadi", "Cheklangan moslashuvchanlik", "Qo'lda boshqaruv"] },
      { "title": "Zamonaviy innovatsion usul", "points": ["Tezkor natija", "Yuqori samaradorlik", "To'liq avtomatlashtirish"] }
    ]
  },
  {
    "id": 7,
    "layout": "conclusion",
    "badge": "Xulosa",
    "title": "Kelajak Istiqbollari",
    "subtitle": "Asosiy xulosalar va navbatdagi qadamlar",
    "quote": "Innovatsiyalar va to'g'ri strategiya ertangi kun muvaffaqiyatining mustahkam poydevoridir.",
    "bullets": [
      "Doimiy rivojlanish va yangi bilimlarni o'zlashtirish",
      "Texnologik yechimlarni amaliyotga dadil tatbiq etish"
    ]
  }
]
Matnlar chuqur, mazmunli, o'zbek tilida bexato va jozibali bo'lsin. Qisqartirib tashlama.`;

    const response = await generateContentWithRetry(ai, {
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    let rawJsonText = (response?.text || "[]").trim();
    if (rawJsonText.startsWith("```json")) {
      rawJsonText = rawJsonText
        .replace(/^```json\s*/, "")
        .replace(/```\s*$/, "")
        .trim();
    } else if (rawJsonText.startsWith("```")) {
      rawJsonText = rawJsonText
        .replace(/^```\s*/, "")
        .replace(/```\s*$/, "")
        .trim();
    }

    const firstBracket = rawJsonText.indexOf("[");
    const lastBracket = rawJsonText.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket !== -1) {
      rawJsonText = rawJsonText.substring(firstBracket, lastBracket + 1);
    }

    const parsed = JSON.parse(rawJsonText);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return res.status(502).json({
        error: "AI javobidan slaydlar ro'yxatini ajratib bo'lmadi",
      });
    }

    const slides = parsed.slice(0, safeCount);
    const visualSlides = slides.filter(
      (s) => s && typeof s === "object" && (s.layout === "cover" || s.layout === "split"),
    );

    if (visualSlides.length > 0) {
      const usedRemoteUrls = new Set();
      const fallbackPromise = searchTopicImages(cleanTopic, 8).catch(() => []);
      const slideImageResults = await Promise.all(
        visualSlides.map((s) => {
          const kw =
            typeof s.imageKeyword === "string" && s.imageKeyword.trim()
              ? s.imageKeyword.trim()
              : cleanTopic;
          return searchTopicImages(kw, 5).catch(() => []);
        }),
      );
      const fallbackPool = await fallbackPromise;

      visualSlides.forEach((s, idx) => {
        const candidates = [...(slideImageResults[idx] || []), ...fallbackPool];
        const picked =
          candidates.find(
            (img) => img?.proxyUrl && !usedRemoteUrls.has(img.remoteUrl),
          ) || candidates[0];
        if (picked?.proxyUrl) {
          usedRemoteUrls.add(picked.remoteUrl);
          s.imageUrl = picked.proxyUrl;
        }
      });
    }

    return res.json({ success: true, slides });
  } catch (err) {
    console.error("generateAiSlides error:", err);
    const { status, error } = formatGeminiError(
      err,
      "Slayd yaratishda xatolik yuz berdi. Qaytadan urinib ko'ring.",
    );
    return res.status(status).json({ error });
  }
}

// ===================== GAME SESSION =====================

// Jonli o'yin sessiyasini yaratish
export async function createGameSession(req, res) {
  try {
    const dbOnline = isDbConnected();
    if (dbOnline && !isValidDbId(req.params.quizId)) {
      return res.status(404).json({ error: "Viktorina topilmadi" });
    }
    let quiz = null;
    if (dbOnline) {
      if (isOfficialQuizId(req.params.quizId)) {
        await ensureOfficialQuizInDb(QuizGame, req.params.quizId);
      }
      quiz = await QuizGame.findOne({
        _id: req.params.quizId,
        $or: [
          { host: req.user._id },
          { isPublic: true },
          { isOfficial: true },
        ],
      });
    } else {
      const memQuiz = findMemoryQuizById(req.params.quizId);
      if (
        memQuiz &&
        (String(memQuiz.host) === String(req.user._id) ||
          memQuiz.isPublic === true ||
          memQuiz.isOfficial === true)
      ) {
        quiz = memQuiz;
      }
    }
    if (!quiz) return res.status(404).json({ error: "Viktorina topilmadi" });

    if (dbOnline) {
      // Avvalgi aktiv sessiyalarni topib, timerlarini va o'zlarini yakunlash
      const activeSessions = await GameSession.find({
        host: req.user._id,
        status: { $in: ["waiting", "active", "question", "answer"] },
      }).select("_id");

      for (const s of activeSessions) {
        clearSessionTimers(s._id.toString());
      }

      if (activeSessions.length > 0) {
        await GameSession.updateMany(
          {
            _id: { $in: activeSessions.map((s) => s._id) },
          },
          { status: "ended", endedAt: new Date() },
        );
      }

      // Noyob PIN bilan sessiya yaratish (E11000 race-condition'dan himoyalangan)
      let session = null;
      let pin = "";
      for (let attempt = 0; attempt < 6; attempt++) {
        pin = generatePin();
        const exists = await GameSession.findOne({
          pin,
          status: { $ne: "ended" },
        }).select("_id");
        if (exists) continue;

        try {
          session = await GameSession.create({
            quiz: quiz._id,
            host: req.user._id,
            pin,
            status: "waiting",
          });
          break;
        } catch (createErr) {
          if (createErr?.code !== 11000) throw createErr;
        }
      }

      if (!session) {
        return res
          .status(500)
          .json({ error: "Noyob o'yin kodi yaratib bo'lmadi, qayta urining" });
      }

      await QuizGame.findByIdAndUpdate(quiz._id, { $inc: { playCount: 1 } });

      return res.status(201).json({
        success: true,
        sessionId: session._id,
        pin,
        quizTitle: quiz.title,
        questionsCount: quiz.questions.length,
      });
    }

    const endedIds = endMemorySessionsForHost(req.user._id);
    for (const id of endedIds) {
      clearSessionTimers(id);
    }

    let pin;
    let exists = true;
    while (exists) {
      pin = generatePin();
      exists = findMemorySessionByPin(pin);
    }

    const session = createMemoryGameSession({
      quiz: quiz._id,
      host: req.user._id,
      pin,
    });
    if (isOfficialQuizId(quiz._id)) {
      incrementOfficialMemoryPlayCount(quiz._id);
    } else {
      quiz.playCount = (quiz.playCount || 0) + 1;
    }

    return res.status(201).json({
      success: true,
      sessionId: session._id,
      pin,
      quizTitle: quiz.title,
      questionsCount: quiz.questions.length,
    });
  } catch (err) {
    console.error("createGameSession error:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
}

// PIN orqali sessiyaga qo'shilish (REST - dastlabki tekshiruv)
export async function joinByPin(req, res) {
  try {
    const cleanPin = typeof req.params.pin === "string" ? req.params.pin.trim() : "";
    if (!cleanPin) {
      return res.status(400).json({ error: "PIN noto'g'ri" });
    }

    if (isDbConnected()) {
      const session = await GameSession.findOne({
        pin: cleanPin,
        status: { $ne: "ended" },
      }).populate("quiz", "title description questions");

      if (!session) {
        return res
          .status(404)
          .json({ error: "Bunday PIN topilmadi yoki o'yin tugagan" });
      }

      return res.json({
        sessionId: session._id,
        status: session.status,
        isLocked: Boolean(session.isLocked),
        reactionsEnabled: session.reactionsEnabled !== false,
        quizTitle: session.quiz?.title || "",
        title: session.quiz?.title || "",
        questionsCount: session.quiz?.questions?.length || 0,
        playersCount: session.players.length,
      });
    }

    const memSession = findMemorySessionByPin(cleanPin);
    if (!memSession) {
      return res
        .status(404)
        .json({ error: "Bunday PIN topilmadi yoki o'yin tugagan" });
    }
    const memQuiz = findMemoryQuizById(memSession.quiz);
    return res.json({
      sessionId: memSession._id,
      status: memSession.status,
      isLocked: Boolean(memSession.isLocked),
      reactionsEnabled: memSession.reactionsEnabled !== false,
      quizTitle: memQuiz?.title || "",
      title: memQuiz?.title || "",
      questionsCount: memQuiz?.questions?.length || 0,
      playersCount: memSession.players.length,
    });
  } catch (err) {
    console.error("joinByPin error:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
}

// O'yin natijalarini olish
export async function getSessionResults(req, res) {
  try {
    const dbOnline = isDbConnected();
    if (dbOnline && !isValidDbId(req.params.sessionId)) {
      return res.status(404).json({ error: "Sessiya topilmadi" });
    }
    if (dbOnline) {
      const session = await GameSession.findById(req.params.sessionId)
        .populate("quiz", "title")
        .populate("players.userId", "firstName lastName");

      if (!session) return res.status(404).json({ error: "Sessiya topilmadi" });

      const leaderboard = [...session.players]
        .sort((a, b) => b.score - a.score)
        .map((p, i) => ({
          rank: i + 1,
          name: p.name,
          score: p.score,
          answers: p.answers,
        }));

      return res.json({ leaderboard, quizTitle: session.quiz?.title });
    }

    const memSession = findMemorySessionById(req.params.sessionId);
    if (!memSession) return res.status(404).json({ error: "Sessiya topilmadi" });
    const memQuiz = findMemoryQuizById(memSession.quiz);

    const leaderboard = [...memSession.players]
      .sort((a, b) => b.score - a.score)
      .map((p, i) => {
        const u = p.userId ? findMemoryUserById(p.userId) : null;
        return {
          rank: i + 1,
          name:
            p.name || (u ? `${u.firstName} ${u.lastName}`.trim() : "O'yinchi"),
          score: p.score,
          answers: p.answers,
        };
      });

    return res.json({ leaderboard, quizTitle: memQuiz?.title });
  } catch (err) {
    console.error("getSessionResults error:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
}

// Jonli o'yin sessiyasini yakunlash (REST zaxira usuli)
export async function endGameSession(req, res) {
  try {
    if (isDbConnected() && !isValidDbId(req.params.sessionId)) {
      return res.status(404).json({ error: "Sessiya topilmadi" });
    }
    const result = await endGameByHost(req.params.sessionId, req.user?._id);
    if (!result.ok) {
      return res
        .status(result.status || 400)
        .json({ error: result.msg || "O'yinni yakunlab bo'lmadi" });
    }
    return res.json({
      success: true,
      leaderboard: result.leaderboard || [],
      quizTitle: result.quizTitle || "Hatify Live",
      questionsReview: result.questionsReview || [],
      serverTime: result.serverTime || Date.now(),
    });
  } catch (err) {
    console.error("endGameSession error:", err);
    res.status(500).json({ error: "Server xatosi" });
  }
}
