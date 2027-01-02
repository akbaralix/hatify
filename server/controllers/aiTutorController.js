import { env } from "../config/env.js";
import { createGeminiClient } from "../utils/geminiClient.js";
import { GEMINI_NOT_CONFIGURED_ERROR, formatGeminiError, withGeminiKeys } from "../utils/geminiHelpers.js";
import {
  TUTOR_LANGUAGES,
  TUTOR_LEVELS,
  TUTOR_PHASES,
} from "../db/AiTutor/AiTutorSession.js";
import * as store from "../services/aiTutor/tutorStore.js";
import {
  IntakeError,
  MATERIAL_LIMITS,
  MAX_MATERIALS_PER_SESSION,
  MAX_SESSION_TEXT_CHARS,
  cleanFileName,
  inspectMaterial,
} from "../services/aiTutor/materialIntake.js";
import { AnalysisError } from "../services/aiTutor/lessonAnalysis.js";
import { enqueueAnalysis, isAnalysisActive, queuePosition } from "../services/aiTutor/analysisQueue.js";
import { EXAM_QUESTION_TARGET, buildLiveConfig, planLecture } from "../services/aiTutor/livePrompt.js";
import { EvaluationError, buildReport, evaluateAnswer } from "../services/aiTutor/evaluation.js";
import { gradeOfReport } from "../services/aiTutor/grading.js";
import { PlanLimitError, assertQuotaLeft, takeQuota } from "../services/planService.js";
import { classExamPlan, cleanStudentName, isClassSession } from "../services/aiTutor/classroom.js";

/**
 * Hatify AI Tutor API. Barcha yo'llar authMiddleware ortida; har bir so'rov faqat
 * foydalanuvchining o'z sessiyalari bilan ishlaydi (store funksiyalari owner bo'yicha cheklaydi).
 */

export class HttpError extends Error {
  constructor(status, message, code = "") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const MB = 1024 * 1024;
const MAX_SESSIONS_PER_USER = 100;
const LIVE_TOKEN_TTL_MS = 30 * 60 * 1000;
const LIVE_NEW_SESSION_WINDOW_MS = 2 * 60 * 1000;
const MAX_MESSAGES_PER_BATCH = 80;
const MAX_HANDLE_LENGTH = 4096;
// Ma'ruza vaqti hisoblagichining yuqori chegarasi (qayta ulanishlar bilan ham bir soatdan oshmaydi)
const MAX_LECTURE_SECONDS = 3600;
// Live API resumption handle ~2 soat yashaydi; sahifa yangilanganda esa faqat yaqin uzilishni tiklaymiz
const QUICK_RESUME_WINDOW_MS = 10 * 60 * 1000;

const ownerOf = (req) => String(req.user._id);

/** Async controller'larni xatolarni bir xil JSON ko'rinishida qaytaradigan qilib o'raydi. */
export function handle(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      const status = Number(err?.status);
      const known =
        err instanceof HttpError ||
        err instanceof PlanLimitError ||
        err instanceof IntakeError ||
        err instanceof AnalysisError ||
        err instanceof EvaluationError;
      if (err instanceof store.TutorStoreError) {
        return res.status(503).json({ success: false, error: err.message, code: err.code });
      }
      if (known && status >= 400 && status < 600) {
        return res.status(status).json({ success: false, error: err.message, code: err.code || "" });
      }
      console.error(`AI Tutor ${req.method} ${req.originalUrl} xatosi:`, err);
      if (!res.headersSent) {
        res.status(500).json({ success: false, error: "Serverda xatolik yuz berdi. Qayta urinib ko'ring." });
      }
    }
  };
}

async function requireSession(req) {
  const session = await store.getSession(ownerOf(req), req.params.id);
  if (!session) throw new HttpError(404, "Dars topilmadi yoki o'chirilgan.", "NOT_FOUND");
  return session;
}

function assertStatus(session, allowed, message) {
  if (!allowed.includes(session.status)) throw new HttpError(409, message, "BAD_STATE");
}

function publicMaterial(m) {
  return {
    _id: String(m._id),
    name: m.name,
    kind: m.kind,
    size: m.size,
    unitType: m.unitType,
    unitCount: m.unitCount || 0,
    images: (m.images || []).map((img) => ({ id: img.id, unit: img.unit })),
    warnings: m.warnings || [],
    hasOriginal: Boolean(m.fileId),
    createdAt: m.createdAt,
  };
}

function publicSession(s) {
  const { resumeHandle, resumeHandleAt, ...progress } = s.progress || {};
  return {
    _id: String(s._id),
    title: s.title,
    level: s.level,
    language: s.language,
    audience: s.audience || "individual",
    status: s.status,
    stage: s.stage || "",
    error: s.error || "",
    queuePosition: s.status === "analyzing" ? queuePosition(s._id) : 0,
    materialCount: s.materialCount || 0,
    lesson: s.lesson || null,
    // Ma'ruza vaqti rejasi (rejadan har safar hisoblanadi — eski darslarda ham bor)
    lecturePlan: s.lesson ? planLecture(s.lesson, s.level) : null,
    progress,
    // Faqat yaqinda uzilgan suhbat (sahifa tasodifan yangilangan) aynan shu joyidan davom etadi;
    // kechroq qaytganda yangi suhbat "xush kelibsiz" bilan boshlanadi (tarix tizim ko'rsatmasida).
    hasResumeHandle: Boolean(storedResumeHandle({ progress: { resumeHandle, resumeHandleAt } })),
    evaluations: s.evaluations || [],
    // Eski hisobotlarda baho yo'q edi — savol ballaridan bir xil formula bilan tiklanadi
    report: s.report ? { ...s.report, grade: isClassSession(s) ? null : gradeOfReport(s.report) } : null,
    // Sinf rejimi: nechta talaba va har biriga nechta savol (savol-javob shu reja bo'yicha)
    classPlan: isClassSession(s) ? classExamPlan(s.lesson?.examQuestions?.length) : null,
    examTarget: isClassSession(s) ? classExamPlan(s.lesson?.examQuestions?.length).total : EXAM_QUESTION_TARGET,
    analysisStartedAt: s.analysisStartedAt || null,
    analyzedAt: s.analyzedAt || null,
    startedAt: s.startedAt || null,
    completedAt: s.completedAt || null,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

/**
 * AI Tutor endi faqat sinf uchun. Avval "shaxsiy" qilib yaratilgan, lekin hali hech kim baholanmagan dars
 * ochilganda sinf darsiga o'tadi. Baholangan yoki yakunlangan eski darslar hisoboti bilan o'zgarmay qoladi.
 */
async function toClassLesson(ownerId, session) {
  if (isClassSession(session) || session.status === "completed" || session.evaluations?.length) return session;
  // Uzilgan shaxsiy suhbat davom ettirilmaydi: yangi ulanish sinf ko'rsatmasi bilan boshlanadi
  const fields = { audience: "class", "progress.resumeHandle": "", "progress.resumeHandleAt": null };
  return (await store.updateSession(ownerId, session._id, fields, { expectStatus: [session.status] })) || session;
}

/** Server qayta ishga tushganda navbatdan tushib qolgan tahlilni "xato" deb belgilaydi. */
async function healStaleAnalysis(ownerId, session) {
  if (session.status !== "analyzing" || isAnalysisActive(session._id)) return session;
  const healed = await store.updateSession(
    ownerId,
    session._id,
    {
      status: "failed",
      stage: "",
      error: "Tahlil to'xtab qoldi (server qayta ishga tushdi). Qayta urinib ko'ring.",
    },
    { expectStatus: ["analyzing"] },
  );
  return healed || session;
}

function parseLessonFields(body, { partial = false } = {}) {
  const fields = {};
  if (!partial || body?.title !== undefined) {
    const title = String(body?.title ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
    if (!title) throw new HttpError(400, "Dars nomini kiriting.", "VALIDATION");
    fields.title = title;
  }
  if (!partial || body?.level !== undefined) {
    const level = body?.level ?? "beginner";
    if (!TUTOR_LEVELS.includes(level)) throw new HttpError(400, "Daraja noto'g'ri tanlangan.", "VALIDATION");
    fields.level = level;
  }
  if (!partial || body?.language !== undefined) {
    const language = body?.language ?? "uz";
    if (!TUTOR_LANGUAGES.includes(language)) throw new HttpError(400, "Dars tili noto'g'ri tanlangan.", "VALIDATION");
    fields.language = language;
  }
  return fields;
}

// ================================== Sessiyalar ==================================

export const listSessions = handle(async (req, res) => {
  const sessions = await store.listSessions(ownerOf(req));
  res.json({ success: true, sessions });
});

export const createSession = handle(async (req, res) => {
  const ownerId = ownerOf(req);
  const fields = parseLessonFields(req.body);
  if ((await store.countSessions(ownerId)) >= MAX_SESSIONS_PER_USER) {
    throw new HttpError(
      409,
      `Darslar soni ${MAX_SESSIONS_PER_USER} taga yetdi. Yangisini yaratish uchun eskilaridan birini o'chiring.`,
      "LIMIT",
    );
  }
  const session = await store.createSession(ownerId, fields);
  res.status(201).json({ success: true, session: publicSession(session), materials: [] });
});

export const getSession = handle(async (req, res) => {
  const ownerId = ownerOf(req);
  const session = await toClassLesson(ownerId, await healStaleAnalysis(ownerId, await requireSession(req)));
  const materials = await store.listMaterials(ownerId, session._id);
  res.json({ success: true, session: publicSession(session), materials: materials.map(publicMaterial) });
});

export const updateSession = handle(async (req, res) => {
  const session = await requireSession(req);
  assertStatus(session, ["draft", "failed"], "Tahlil qilingan darsning sozlamalarini o'zgartirib bo'lmaydi.");
  const fields = parseLessonFields(req.body, { partial: true });
  const updated = await store.updateSession(ownerOf(req), session._id, fields, {
    expectStatus: ["draft", "failed"],
  });
  if (!updated) throw new HttpError(409, "Dars holati o'zgargan. Sahifani yangilang.", "BAD_STATE");
  res.json({ success: true, session: publicSession(updated) });
});

export const deleteSession = handle(async (req, res) => {
  const deleted = await store.deleteSession(ownerOf(req), req.params.id);
  if (!deleted) throw new HttpError(404, "Dars topilmadi yoki o'chirilgan.", "NOT_FOUND");
  res.json({ success: true });
});

export const getTranscript = handle(async (req, res) => {
  const session = await requireSession(req);
  const messages = await store.listMessages(ownerOf(req), session._id, { limit: 600 });
  res.json({
    success: true,
    messages: messages.map((m) => ({
      role: m.role,
      text: m.text,
      mode: m.mode,
      phase: m.phase,
      sectionIndex: m.sectionIndex,
      questionId: m.questionId,
      at: m.at,
    })),
  });
});

// ================================== Materiallar ==================================

/** Tana o'qilishidan oldin: hajm va turini tekshirish (katta faylni behuda qabul qilmaslik). */
export function precheckUpload(req, res, next) {
  const name = cleanFileName(req.query.name);
  const ext = (/\.([a-z0-9]+)$/i.exec(name)?.[1] || "").toLowerCase();
  const limit = MATERIAL_LIMITS[ext];
  if (!limit) {
    return res.status(415).json({
      success: false,
      code: "UNSUPPORTED_TYPE",
      error: "Faqat PDF, PPT yoki PPTX fayllarini yuklash mumkin.",
    });
  }
  const declared = Number(req.headers["content-length"]);
  if (Number.isFinite(declared) && declared > limit) {
    return res.status(413).json({
      success: false,
      code: "FILE_TOO_LARGE",
      error: `Fayl hajmi ${Math.round(limit / MB)} MB dan oshmasligi kerak.`,
    });
  }
  req.uploadLimitBytes = limit;
  return next();
}

export const uploadMaterial = handle(async (req, res) => {
  const ownerId = ownerOf(req);
  const session = await requireSession(req);
  assertStatus(
    session,
    ["draft", "failed"],
    "Dars allaqachon tayyorlangan — yangi material qo'shish uchun yangi dars yarating.",
  );
  const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (buffer.length > (req.uploadLimitBytes || Infinity)) {
    throw new HttpError(413, "Fayl hajmi ruxsat etilganidan katta.", "FILE_TOO_LARGE");
  }

  const existing = await store.listMaterials(ownerId, session._id);
  if (existing.length >= MAX_MATERIALS_PER_SESSION) {
    throw new HttpError(409, `Bitta darsga ko'pi bilan ${MAX_MATERIALS_PER_SESSION} ta fayl yuklash mumkin.`, "LIMIT");
  }

  const info = await inspectMaterial(buffer, req.query.name);
  if (existing.some((m) => m.sha256 === info.sha256)) {
    throw new HttpError(409, "Bu fayl ushbu darsga allaqachon yuklangan.", "DUPLICATE");
  }
  const existingChars = existing.reduce((sum, m) => sum + (m.textChars || 0), 0);
  if (existingChars + info.textChars > MAX_SESSION_TEXT_CHARS) {
    throw new HttpError(
      413,
      "Materiallar matni bitta dars uchun juda ko'p. Mavzuga tegishli qismini yuklang.",
      "TOO_MUCH_TEXT",
    );
  }

  // PDF asl nusxasi tahlil uchun shart; slaydlar matni allaqachon ajratilgan
  const keepOriginal = info.kind === "pdf" || env.aiTutor.storeOriginals;
  const imageBytes = info.images.reduce((sum, img) => sum + img.buffer.length, 0);
  const needed = (keepOriginal ? buffer.length : 0) + imageBytes;
  const quota = env.aiTutor.userStorageMb * MB;
  const used = await store.getUserStorageBytes(ownerId);
  if (used + needed > quota) {
    throw new HttpError(
      413,
      `Materiallar uchun joy tugadi (${env.aiTutor.userStorageMb} MB). Eski darslarni o'chirib joy bo'shating.`,
      "QUOTA",
    );
  }

  const savedFiles = [];
  try {
    let fileId = null;
    if (keepOriginal) {
      fileId = await store.saveFile(buffer, {
        owner: ownerId,
        session: session._id,
        kind: "original",
        contentType: info.mimeType,
        filename: info.name,
      });
      savedFiles.push(fileId);
    }
    const images = [];
    for (const img of info.images) {
      const imgFileId = await store.saveFile(img.buffer, {
        owner: ownerId,
        session: session._id,
        kind: "image",
        contentType: img.mimeType,
        filename: `${img.id}`,
      });
      savedFiles.push(imgFileId);
      images.push({ id: img.id, unit: img.unit, fileId: imgFileId, mimeType: img.mimeType, size: img.size });
    }
    const material = await store.addMaterial(ownerId, session._id, {
      name: info.name,
      kind: info.kind,
      mimeType: info.mimeType,
      size: info.size,
      sha256: info.sha256,
      fileId,
      unitType: info.unitType,
      unitCount: info.unitCount,
      units: info.units,
      images,
      textChars: info.textChars,
      warnings: info.warnings,
    });
    await store.updateSession(ownerId, session._id, {
      materialCount: existing.length + 1,
      ...(session.status === "failed" ? { status: "draft", error: "" } : {}),
    });
    res.status(201).json({ success: true, material: publicMaterial(material) });
  } catch (err) {
    await store.deleteFiles(savedFiles).catch(() => {});
    throw err;
  }
});

export const removeMaterial = handle(async (req, res) => {
  const ownerId = ownerOf(req);
  const session = await requireSession(req);
  assertStatus(session, ["draft", "failed"], "Tahlil qilingan darsdan materialni o'chirib bo'lmaydi.");
  const removed = await store.removeMaterial(ownerId, session._id, req.params.mid);
  if (!removed) throw new HttpError(404, "Material topilmadi.", "NOT_FOUND");
  const left = await store.listMaterials(ownerId, session._id);
  await store.updateSession(ownerId, session._id, { materialCount: left.length });
  res.json({ success: true });
});

async function streamStoredFile(res, fileId, { contentType, filename, inline = true }) {
  const stream = await store.openFileStream(fileId);
  if (!stream) throw new HttpError(404, "Fayl topilmadi.", "NOT_FOUND");
  res.setHeader("Content-Type", contentType || "application/octet-stream");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (filename) {
    res.setHeader(
      "Content-Disposition",
      `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(filename)}`,
    );
  }
  await new Promise((resolve, reject) => {
    stream.on("error", reject);
    res.on("close", resolve);
    stream.pipe(res);
  });
}

export const getMaterialImage = handle(async (req, res) => {
  const material = await store.getMaterial(ownerOf(req), req.params.id, req.params.mid);
  const image = material?.images?.find((img) => img.id === req.params.imgId);
  if (!image) throw new HttpError(404, "Rasm topilmadi.", "NOT_FOUND");
  await streamStoredFile(res, image.fileId, { contentType: image.mimeType });
});

export const getMaterialFile = handle(async (req, res) => {
  const material = await store.getMaterial(ownerOf(req), req.params.id, req.params.mid);
  if (!material?.fileId) throw new HttpError(404, "Asl fayl saqlanmagan.", "NOT_FOUND");
  await streamStoredFile(res, material.fileId, {
    contentType: material.mimeType,
    filename: material.name,
    inline: material.kind === "pdf",
  });
});

// =================================== Tahlil ===================================

export const analyzeSession = handle(async (req, res) => {
  const ownerId = ownerOf(req);
  const session = await requireSession(req);
  assertStatus(session, ["draft", "failed"], "Bu dars allaqachon tahlil qilingan yoki tahlil qilinmoqda.");
  if (!createGeminiClient()) throw new HttpError(503, GEMINI_NOT_CONFIGURED_ERROR, "AI_UNAVAILABLE");
  // Bu oy dars o'tib bo'lmasa, material behuda tahlil qilinmasin
  await assertQuotaLeft(req.user, "tutor");
  const fields = req.body && Object.keys(req.body).length ? parseLessonFields(req.body, { partial: true }) : {};

  const updated = await enqueueAnalysis(ownerId, session._id, async () => {
    const materials = await store.listMaterials(ownerId, session._id);
    if (materials.length === 0) throw new HttpError(400, "Avval kamida bitta material yuklang.", "NO_MATERIALS");
    return store.updateSession(
      ownerId,
      session._id,
      { ...fields, audience: "class", status: "analyzing", stage: "queued", error: "", materialCount: materials.length },
      { expectStatus: ["draft", "failed"] },
    );
  });
  if (!updated) throw new HttpError(409, "Dars holati o'zgargan. Sahifani yangilang.", "BAD_STATE");
  res.status(202).json({ success: true, session: publicSession(updated) });
});

// ================================ Ovozli dars ================================

// Kunlik limit (bitta server jarayoni xotirasida; UTC kuni bo'yicha)
const liveUsage = new Map();
/**
 * Kunlik ovozli dars limiti. Yangi suhbat (starts) limitga kiradi; uzilgan suhbatni davom
 * ettirish (resumes — Live ulanishi har ~10 daqiqada yangilanadi) alohida, kengroq limitga ega,
 * shunda uzun dars limitni "yeb" qo'ymaydi, lekin cheksiz ulanish ham bo'lmaydi.
 */
function takeLiveQuota(ownerId, { resume = false } = {}) {
  const day = new Date().toISOString().slice(0, 10);
  const entry = liveUsage.get(ownerId);
  const current = entry && entry.day === day ? entry : { day, starts: 0, resumes: 0 };
  const limit = env.aiTutor.dailyLiveSessions;
  if (resume ? current.resumes >= limit * 8 : current.starts >= limit) return false;
  if (resume) current.resumes += 1;
  else current.starts += 1;
  liveUsage.set(ownerId, current);
  if (liveUsage.size > 50000) liveUsage.delete(liveUsage.keys().next().value);
  return true;
}

/** Sahifa tasodifan yangilansa, saqlangan resumption handle shu oyna ichida ishlatiladi. */
function storedResumeHandle(session) {
  const { resumeHandle, resumeHandleAt } = session.progress || {};
  if (!resumeHandle || !resumeHandleAt) return "";
  return Date.now() - new Date(resumeHandleAt).getTime() < QUICK_RESUME_WINDOW_MS ? resumeHandle : "";
}

export const createLiveToken = handle(async (req, res) => {
  const ownerId = ownerOf(req);
  const session = await requireSession(req);
  if (session.status === "completed") {
    throw new HttpError(409, "Bu dars yakunlangan. Qaytadan o'tish uchun \"Qayta boshlash\" tugmasini bosing.", "COMPLETED");
  }
  assertStatus(session, ["ready", "in_progress"], "Dars hali tayyor emas.");
  if (!createGeminiClient()) throw new HttpError(503, GEMINI_NOT_CONFIGURED_ERROR, "AI_UNAVAILABLE");

  const rawHandle = typeof req.body?.resumeHandle === "string" ? req.body.resumeHandle.trim() : "";
  let resumeHandle = rawHandle && rawHandle.length <= MAX_HANDLE_LENGTH ? rawHandle : "";
  if (!resumeHandle && req.body?.resume === "stored") resumeHandle = storedResumeHandle(session);
  if (!takeLiveQuota(ownerId, { resume: Boolean(resumeHandle) })) {
    throw new HttpError(
      429,
      "Bugungi ovozli darslar limiti tugadi. Ertaga davom ettirishingiz mumkin.",
      "DAILY_LIMIT",
    );
  }
  // Oylik limitga faqat darsning boshlanishi kiradi: davom ettirish va qayta ulanish bepul
  const releaseQuota = session.startedAt ? null : await takeQuota(req.user, "tutor");
  let started = false;
  try {
    const live = await issueLiveToken({ ownerId, session, resumeHandle });
    started = true;
    res.json(live);
  } finally {
    if (!started) await releaseQuota?.();
  }
});

/** Brauzer uchun bir martalik Live token yaratadi va darsni "boshlangan" deb belgilaydi. */
async function issueLiveToken({ ownerId, session, resumeHandle }) {
  const [materials, messages] = await Promise.all([
    store.listMaterials(ownerId, session._id, { withContent: true }),
    store.listMessages(ownerId, session._id, { limit: 40 }),
  ]);
  const config = buildLiveConfig({
    session,
    materials,
    messages,
    voice: env.geminiLiveVoice,
    resumeHandle,
  });

  const now = Date.now();
  const expiresAt = new Date(now + LIVE_TOKEN_TTL_MS);
  const newSessionExpiresAt = new Date(now + LIVE_NEW_SESSION_WINDOW_MS);
  let token;
  try {
    token = await withGeminiKeys(env.geminiLiveModel, (ai) =>
      ai.authTokens.create({
        config: {
          uses: 1,
          expireTime: expiresAt.toISOString(),
          newSessionExpireTime: newSessionExpiresAt.toISOString(),
          liveConnectConstraints: { model: env.geminiLiveModel, config },
          httpOptions: { apiVersion: "v1beta" },
        },
      }),
    );
  } catch (err) {
    const { status, error } = formatGeminiError(err, "Ovozli darsni boshlab bo'lmadi. Qayta urinib ko'ring.");
    console.error("AI Tutor: Live token xatosi:", err?.status, String(err?.message || err).slice(0, 300));
    throw new HttpError(status, error, "LIVE_TOKEN");
  }
  if (!token?.name) throw new HttpError(502, "Ovozli darsni boshlab bo'lmadi. Qayta urinib ko'ring.", "LIVE_TOKEN");

  await store.updateSession(
    ownerId,
    session._id,
    {
      status: "in_progress",
      ...(session.startedAt ? {} : { startedAt: new Date() }),
      "progress.lastActiveAt": new Date(),
    },
    { expectStatus: ["ready", "in_progress"], inc: { liveTokensIssued: 1 } },
  );

  return {
    success: true,
    token: token.name,
    model: env.geminiLiveModel,
    apiVersion: "v1beta",
    expiresAt: expiresAt.toISOString(),
    newSessionExpiresAt: newSessionExpiresAt.toISOString(),
    resumed: Boolean(resumeHandle),
  };
}

function cleanText(value, max) {
  return String(value ?? "")
    // oxlint-disable-next-line no-control-regex -- boshqaruv belgilari ataylab tozalanadi
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .trim()
    .slice(0, max);
}

export const saveMessages = handle(async (req, res) => {
  const ownerId = ownerOf(req);
  const session = await requireSession(req);
  assertStatus(session, ["in_progress", "ready"], "Dars faol emas.");
  const sectionCount = session.lesson?.sections?.length || 0;
  const questionIds = new Set((session.lesson?.examQuestions || []).map((q) => q.id));

  const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages.slice(0, MAX_MESSAGES_PER_BATCH) : [];
  const messages = [];
  for (const m of rawMessages) {
    const role = ["tutor", "student", "system"].includes(m?.role) ? m.role : null;
    const text = cleanText(m?.text, 4000);
    if (!role || !text) continue;
    const at = new Date(m?.at);
    const sectionIndex = Number(m?.sectionIndex);
    messages.push({
      role,
      text,
      mode: ["voice", "text", "system"].includes(m?.mode) ? m.mode : "voice",
      phase: TUTOR_PHASES.includes(m?.phase) ? m.phase : "",
      sectionIndex: Number.isInteger(sectionIndex) && sectionIndex >= 0 && sectionIndex < sectionCount ? sectionIndex : null,
      questionId: questionIds.has(m?.questionId) ? m.questionId : "",
      at: Number.isFinite(at.getTime()) && Math.abs(at.getTime() - Date.now()) < 6 * 3600 * 1000 ? at : new Date(),
    });
  }
  await store.appendMessages(ownerId, session._id, messages);

  const p = req.body?.progress;
  const fields = { "progress.lastActiveAt": new Date() };
  if (p && typeof p === "object") {
    if (TUTOR_PHASES.includes(p.phase) && p.phase !== "finished") fields["progress.phase"] = p.phase;
    const sectionIndex = Number(p.sectionIndex);
    if (Number.isInteger(sectionIndex) && sectionIndex >= 0 && sectionIndex < sectionCount) {
      fields["progress.sectionIndex"] = sectionIndex;
    }
    if (Array.isArray(p.completedSections)) {
      fields["progress.completedSections"] = [
        ...new Set(p.completedSections.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < sectionCount)),
      ].sort((a, b) => a - b);
    }
    if (typeof p.currentQuestionId === "string") {
      fields["progress.currentQuestionId"] = questionIds.has(p.currentQuestionId) ? p.currentQuestionId : "";
    }
    if (typeof p.currentStudent === "string" && isClassSession(session)) {
      fields["progress.currentStudent"] = cleanStudentName(p.currentStudent);
    }
    const lectureSeconds = Number(p.lectureSeconds);
    if (Number.isFinite(lectureSeconds) && lectureSeconds >= 0) {
      fields["progress.lectureSeconds"] = Math.min(MAX_LECTURE_SECONDS, Math.round(lectureSeconds));
    }
    if (typeof p.resumeHandle === "string" && p.resumeHandle.length <= MAX_HANDLE_LENGTH) {
      fields["progress.resumeHandle"] = p.resumeHandle;
      fields["progress.resumeHandleAt"] = p.resumeHandle ? new Date() : null;
    }
  }
  await store.updateSession(ownerId, session._id, fields, { expectStatus: ["in_progress", "ready"] });
  res.json({ success: true, saved: messages.length });
});

export const submitAnswer = handle(async (req, res) => {
  const ownerId = ownerOf(req);
  const session = await requireSession(req);
  assertStatus(session, ["in_progress"], "Imtihon faqat dars davomida topshiriladi.");
  const question = (session.lesson?.examQuestions || []).find((q) => q.id === req.body?.questionId);
  if (!question) throw new HttpError(400, "Savol topilmadi.", "VALIDATION");

  const materials = await store.listMaterials(ownerId, session._id, { withContent: true });
  const evaluation = await evaluateAnswer({
    session,
    question,
    materials,
    answerText: cleanText(req.body?.answerText, 4000),
    liveSummary: cleanText(req.body?.liveSummary, 1000),
    liveVerdict: cleanText(req.body?.liveVerdict, 20),
  });
  evaluation.mode = ["voice", "text", "mixed"].includes(req.body?.mode) ? req.body.mode : "voice";
  // Sinf rejimi: javob bergan talaba (bahosi alohida hisoblanadi)
  evaluation.studentName = isClassSession(session) ? cleanStudentName(req.body?.studentName) : "";
  const updated = await store.upsertEvaluation(ownerId, session._id, evaluation);
  if (!updated) throw new HttpError(404, "Dars topilmadi yoki o'chirilgan.", "NOT_FOUND");
  res.json({ success: true, evaluation });
});

export const completeSession = handle(async (req, res) => {
  const ownerId = ownerOf(req);
  const session = await requireSession(req);
  if (session.status === "completed" && session.report) {
    return res.json({ success: true, session: publicSession(session) });
  }
  assertStatus(session, ["in_progress", "ready"], "Darsni hali yakunlab bo'lmaydi.");
  const report = await buildReport({ session });
  const updated = await store.updateSession(
    ownerId,
    session._id,
    {
      status: "completed",
      report,
      completedAt: new Date(),
      "progress.phase": "finished",
      "progress.currentQuestionId": "",
      "progress.currentStudent": "",
      "progress.resumeHandle": "",
      "progress.resumeHandleAt": null,
    },
    { expectStatus: ["in_progress", "ready"] },
  );
  if (!updated) throw new HttpError(409, "Dars holati o'zgargan. Sahifani yangilang.", "BAD_STATE");
  res.json({ success: true, session: publicSession(updated) });
});

export const restartSession = handle(async (req, res) => {
  const ownerId = ownerOf(req);
  const session = await requireSession(req);
  assertStatus(session, ["completed", "in_progress", "ready"], "Bu darsni qayta boshlab bo'lmaydi.");
  await store.clearMessages(ownerId, session._id);
  const updated = await store.updateSession(
    ownerId,
    session._id,
    {
      status: "ready",
      audience: "class",
      evaluations: [],
      report: null,
      startedAt: null,
      completedAt: null,
      progress: {
        phase: "overview",
        sectionIndex: 0,
        completedSections: [],
        currentQuestionId: "",
        currentStudent: "",
        lectureSeconds: 0,
        resumeHandle: "",
        resumeHandleAt: null,
        lastActiveAt: null,
      },
    },
    { expectStatus: ["completed", "in_progress", "ready"] },
  );
  if (!updated) throw new HttpError(409, "Dars holati o'zgargan. Sahifani yangilang.", "BAD_STATE");
  res.json({ success: true, session: publicSession(updated) });
});
