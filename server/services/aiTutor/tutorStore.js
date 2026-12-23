import crypto from "node:crypto";
import mongoose from "mongoose";
import { isDbConnected } from "../../db/db.js";
import AiTutorSession from "../../db/AiTutor/AiTutorSession.js";
import AiTutorMaterial from "../../db/AiTutor/AiTutorMaterial.js";
import AiTutorMessage from "../../db/AiTutor/AiTutorMessage.js";
import { isValidObjectId } from "../../utils/validators.js";
import { gradeOfReport } from "./grading.js";

/**
 * AI Tutor ma'lumotlar ombori. Barcha so'rovlar egasi (owner) bo'yicha cheklanadi —
 * foydalanuvchi faqat o'z sessiyalarini ko'radi va o'zgartiradi.
 *
 * MongoDB ulangan bo'lsa — Mongoose modellari va GridFS ("aiTutorFiles"); aks holda
 * (loyihaning boshqa qismlari kabi) xotiradagi zaxira rejim.
 */

const FILE_BUCKET = "aiTutorFiles";
const MAX_LISTED_SESSIONS = 60;
// Zaxira (bazasiz) rejimda xotirada saqlanadigan fayllar chegarasi
const MEMORY_FILE_LIMIT_BYTES = 150 * 1024 * 1024;

export class TutorStoreError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

const idStr = (value) => (value == null ? "" : String(value));
const newMemoryId = () => crypto.randomBytes(12).toString("hex");

function toObjectId(id) {
  return new mongoose.Types.ObjectId(String(id));
}

/** Baza rejimida yaroqsiz ID bilan so'rov yuborilmasin (CastError o'rniga "topilmadi"). */
function validId(id) {
  return isDbConnected() ? isValidObjectId(idStr(id)) : Boolean(idStr(id));
}

// ============================ Xotira (zaxira) rejimi ============================

const mem = {
  sessions: new Map(),
  materials: new Map(),
  messages: new Map(), // sessionId -> []
  files: new Map(), // fileId -> { buffer, meta }
  fileBytes: 0,
};

function clone(value) {
  return value == null ? value : structuredClone(value);
}

function memSession(ownerId, id) {
  const s = mem.sessions.get(idStr(id));
  return s && idStr(s.owner) === idStr(ownerId) ? s : null;
}

// ================================== GridFS ==================================

let bucketCache = { db: null, bucket: null, indexed: null };

function getBucket() {
  const db = mongoose.connection.db;
  if (!db) throw new TutorStoreError("Ma'lumotlar bazasi bilan aloqa yo'q", "DB_OFFLINE");
  if (bucketCache.db !== db) {
    bucketCache = {
      db,
      bucket: new mongoose.mongo.GridFSBucket(db, { bucketName: FILE_BUCKET }),
      indexed: null,
    };
  }
  if (!bucketCache.indexed) {
    // Foydalanuvchi bo'yicha joy hisoblash va sessiya bo'yicha o'chirish tez bo'lishi uchun
    bucketCache.indexed = db
      .collection(`${FILE_BUCKET}.files`)
      .createIndexes([{ key: { "metadata.owner": 1 } }, { key: { "metadata.session": 1 } }])
      .catch((err) => {
        bucketCache.indexed = null;
        console.warn("aiTutorFiles indekslarini yaratib bo'lmadi:", err.message);
      });
  }
  return bucketCache.bucket;
}

/**
 * Faylni saqlaydi va uning ID sini qaytaradi.
 * meta: { owner, session, kind: "original" | "image", contentType, filename }
 */
export async function saveFile(buffer, meta) {
  if (!isDbConnected()) {
    if (mem.fileBytes + buffer.length > MEMORY_FILE_LIMIT_BYTES) {
      throw new TutorStoreError(
        "Server xotirasi vaqtincha to'lgan. Birozdan so'ng qayta urinib ko'ring.",
        "STORAGE_FULL",
      );
    }
    const id = newMemoryId();
    mem.files.set(id, { buffer: Buffer.from(buffer), meta: { ...meta } });
    mem.fileBytes += buffer.length;
    return id;
  }

  const bucket = getBucket();
  const upload = bucket.openUploadStream(meta.filename || "file", {
    metadata: {
      owner: toObjectId(meta.owner),
      session: toObjectId(meta.session),
      kind: meta.kind || "original",
      contentType: meta.contentType || "application/octet-stream",
    },
  });
  await new Promise((resolve, reject) => {
    upload.once("finish", resolve);
    upload.once("error", reject);
    upload.end(buffer);
  });
  return upload.id;
}

/** Faylni to'liq o'qiydi (Gemini'ga yuborish uchun). Topilmasa null. */
export async function readFile(fileId) {
  if (!fileId) return null;
  if (!isDbConnected()) {
    const entry = mem.files.get(idStr(fileId));
    return entry ? entry.buffer : null;
  }
  if (!isValidObjectId(idStr(fileId))) return null;
  const stream = getBucket().openDownloadStream(toObjectId(fileId));
  const chunks = [];
  try {
    for await (const chunk of stream) chunks.push(chunk);
  } catch (err) {
    if (/FileNotFound|not found/i.test(String(err?.message || err?.code))) return null;
    throw err;
  }
  return Buffer.concat(chunks);
}

/** HTTP javobiga oqim bilan uzatish uchun (rasm/asl fayl). Topilmasa null. */
export async function openFileStream(fileId) {
  if (!fileId) return null;
  if (!isDbConnected()) {
    const entry = mem.files.get(idStr(fileId));
    if (!entry) return null;
    const { Readable } = await import("node:stream");
    return Readable.from([entry.buffer]);
  }
  if (!isValidObjectId(idStr(fileId))) return null;
  const exists = await mongoose.connection.db
    .collection(`${FILE_BUCKET}.files`)
    .findOne({ _id: toObjectId(fileId) }, { projection: { _id: 1 } });
  return exists ? getBucket().openDownloadStream(toObjectId(fileId)) : null;
}

export async function deleteFiles(fileIds) {
  const ids = [...new Set((fileIds || []).filter(Boolean).map(idStr))];
  if (ids.length === 0) return;
  if (!isDbConnected()) {
    for (const id of ids) {
      const entry = mem.files.get(id);
      if (entry) {
        mem.fileBytes -= entry.buffer.length;
        mem.files.delete(id);
      }
    }
    return;
  }
  const bucket = getBucket();
  await Promise.all(
    ids.filter(isValidObjectId).map((id) =>
      bucket.delete(toObjectId(id)).catch((err) => {
        if (!/FileNotFound|not found/i.test(String(err?.message))) {
          console.warn("AI Tutor faylini o'chirib bo'lmadi:", err.message);
        }
      }),
    ),
  );
}

/** Foydalanuvchining barcha AI Tutor fayllari egallagan joy (bayt). */
export async function getUserStorageBytes(ownerId) {
  if (!isDbConnected()) {
    let total = 0;
    for (const { buffer, meta } of mem.files.values()) {
      if (idStr(meta.owner) === idStr(ownerId)) total += buffer.length;
    }
    return total;
  }
  getBucket();
  const [row] = await mongoose.connection.db
    .collection(`${FILE_BUCKET}.files`)
    .aggregate([
      { $match: { "metadata.owner": toObjectId(ownerId) } },
      { $group: { _id: null, total: { $sum: "$length" } } },
    ])
    .toArray();
  return row?.total || 0;
}

// ================================= Sessiyalar =================================

/** Ro'yxatdagi baho: to'liq hisobotdan (xotira rejimi) yoki ro'yxat so'rovidagi maydonlardan. */
function listGrade(s) {
  const report = s.report || {
    grade: s.reportGrade,
    questions: Array.isArray(s.reportQuestionScores) ? s.reportQuestionScores.map((score) => ({ score })) : undefined,
    questionCount: s.reportQuestionCount,
  };
  return gradeOfReport(report)?.grade ?? null;
}

function summarizeSession(s) {
  const lesson = s.lesson || null;
  return {
    _id: idStr(s._id),
    title: s.title,
    level: s.level,
    language: s.language,
    audience: s.audience || "individual",
    status: s.status,
    stage: s.stage || "",
    error: s.error || "",
    materialCount: s.materialCount || 0,
    sectionCount: s.sectionCount ?? lesson?.sections?.length ?? 0,
    questionCount: s.questionCount ?? lesson?.examQuestions?.length ?? 0,
    answeredCount: s.answeredCount ?? s.evaluations?.length ?? 0,
    phase: s.progress?.phase || "overview",
    sectionIndex: s.progress?.sectionIndex || 0,
    completedSections: s.progress?.completedSections?.length ?? s.completedSectionCount ?? 0,
    overallScore: s.overallScore ?? s.report?.overallScore ?? null,
    grade: s.audience === "class" ? null : listGrade(s),
    // Sinf rejimi: har bir talabaning bahosi (null — baho qo'yilmagan)
    classGrades: s.audience === "class" ? (s.report?.students || s.classStudents || []).map((st) => st?.grade?.grade ?? null) : [],
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    completedAt: s.completedAt || null,
  };
}

export async function createSession(ownerId, { title, level, language, audience = "individual" }) {
  if (!isDbConnected()) {
    const now = new Date();
    const session = {
      _id: newMemoryId(),
      owner: idStr(ownerId),
      title,
      level,
      language,
      audience,
      status: "draft",
      stage: "",
      error: "",
      materialCount: 0,
      analysisStartedAt: null,
      analyzedAt: null,
      lesson: null,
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
      evaluations: [],
      report: null,
      liveTokensIssued: 0,
      startedAt: null,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    mem.sessions.set(session._id, session);
    return clone(session);
  }
  const doc = await AiTutorSession.create({ owner: ownerId, title, level, language, audience });
  return doc.toObject();
}

export async function countSessions(ownerId) {
  if (!isDbConnected()) {
    let count = 0;
    for (const s of mem.sessions.values()) if (idStr(s.owner) === idStr(ownerId)) count += 1;
    return count;
  }
  return AiTutorSession.countDocuments({ owner: ownerId });
}

export async function listSessions(ownerId) {
  if (!isDbConnected()) {
    return Array.from(mem.sessions.values())
      .filter((s) => idStr(s.owner) === idStr(ownerId))
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
      .slice(0, MAX_LISTED_SESSIONS)
      .map(summarizeSession);
  }
  const rows = await AiTutorSession.aggregate([
    { $match: { owner: toObjectId(ownerId) } },
    { $sort: { updatedAt: -1 } },
    { $limit: MAX_LISTED_SESSIONS },
    {
      $project: {
        title: 1,
        level: 1,
        language: 1,
        audience: 1,
        status: 1,
        stage: 1,
        error: 1,
        materialCount: 1,
        progress: { phase: 1, sectionIndex: 1 },
        createdAt: 1,
        updatedAt: 1,
        completedAt: 1,
        sectionCount: { $size: { $ifNull: ["$lesson.sections", []] } },
        questionCount: { $size: { $ifNull: ["$lesson.examQuestions", []] } },
        answeredCount: { $size: { $ifNull: ["$evaluations", []] } },
        completedSectionCount: { $size: { $ifNull: ["$progress.completedSections", []] } },
        overallScore: "$report.overallScore",
        reportGrade: "$report.grade",
        classStudents: "$report.students",
        reportQuestionScores: "$report.questions.score",
        reportQuestionCount: "$report.questionCount",
      },
    },
  ]);
  return rows.map(summarizeSession);
}

export async function getSession(ownerId, sessionId) {
  if (!validId(sessionId)) return null;
  if (!isDbConnected()) return clone(memSession(ownerId, sessionId));
  return AiTutorSession.findOne({ _id: sessionId, owner: ownerId }).lean();
}

/**
 * Sessiya maydonlarini yangilaydi. expectStatus berilsa — faqat sessiya shu holatlardan
 * birida bo'lsa (parallel so'rovlar bir-birini bosib ketmasligi uchun). Yangilangan
 * sessiyani yoki null qaytaradi.
 */
export async function updateSession(ownerId, sessionId, fields, { expectStatus, inc } = {}) {
  if (!validId(sessionId)) return null;
  if (!isDbConnected()) {
    const s = memSession(ownerId, sessionId);
    if (!s) return null;
    if (expectStatus && !expectStatus.includes(s.status)) return null;
    for (const [key, value] of Object.entries(fields || {})) {
      setPath(s, key, clone(value));
    }
    for (const [key, value] of Object.entries(inc || {})) {
      setPath(s, key, (getPath(s, key) || 0) + value);
    }
    s.updatedAt = new Date();
    return clone(s);
  }
  const filter = { _id: sessionId, owner: ownerId };
  if (expectStatus) filter.status = { $in: expectStatus };
  const update = { $set: fields || {} };
  if (inc) update.$inc = inc;
  return AiTutorSession.findOneAndUpdate(filter, update, {
    returnDocument: "after",
    runValidators: true,
  }).lean();
}

function setPath(obj, path, value) {
  const keys = path.split(".");
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    if (cur[keys[i]] == null || typeof cur[keys[i]] !== "object") cur[keys[i]] = {};
    cur = cur[keys[i]];
  }
  cur[keys[keys.length - 1]] = value;
}

function getPath(obj, path) {
  return path.split(".").reduce((cur, key) => (cur == null ? undefined : cur[key]), obj);
}

/** Bitta savol bahosini qo'shadi yoki (qayta javob berilgan bo'lsa) almashtiradi. */
export async function upsertEvaluation(ownerId, sessionId, evaluation) {
  if (!validId(sessionId)) return null;
  if (!isDbConnected()) {
    const s = memSession(ownerId, sessionId);
    if (!s) return null;
    s.evaluations = s.evaluations.filter((e) => e.questionId !== evaluation.questionId);
    s.evaluations.push(clone(evaluation));
    s.updatedAt = new Date();
    return clone(s);
  }
  // Ikki bosqich: eskisini olib tashlash va yangisini qo'shish (bitta $set bilan massiv
  // butunligicha almashtirilmaydi — parallel baholashlar bir-birini o'chirib yubormasin)
  await AiTutorSession.updateOne(
    { _id: sessionId, owner: ownerId },
    { $pull: { evaluations: { questionId: evaluation.questionId } } },
  );
  return AiTutorSession.findOneAndUpdate(
    { _id: sessionId, owner: ownerId },
    { $push: { evaluations: evaluation } },
    { returnDocument: "after", runValidators: true },
  ).lean();
}

/** Sessiyani va unga tegishli hamma narsani (materiallar, fayllar, suhbat) o'chiradi. */
export async function deleteSession(ownerId, sessionId) {
  if (!validId(sessionId)) return false;
  const session = await getSession(ownerId, sessionId);
  if (!session) return false;

  const materials = await listMaterials(ownerId, sessionId);
  const fileIds = materials.flatMap((m) => [m.fileId, ...(m.images || []).map((i) => i.fileId)]);

  if (!isDbConnected()) {
    for (const m of materials) mem.materials.delete(idStr(m._id));
    mem.messages.delete(idStr(sessionId));
    mem.sessions.delete(idStr(sessionId));
    await deleteFiles(fileIds);
    return true;
  }

  await deleteFiles(fileIds);
  // Ro'yxatda ko'rinmagan (masalan, yuklash paytida uzilgan) fayllar ham qolib ketmasin
  try {
    const orphans = await mongoose.connection.db
      .collection(`${FILE_BUCKET}.files`)
      .find({ "metadata.session": toObjectId(sessionId) }, { projection: { _id: 1 } })
      .toArray();
    await deleteFiles(orphans.map((f) => f._id));
  } catch (err) {
    console.warn("AI Tutor fayllarini tozalab bo'lmadi:", err.message);
  }
  await Promise.all([
    AiTutorMaterial.deleteMany({ session: sessionId, owner: ownerId }),
    AiTutorMessage.deleteMany({ session: sessionId, owner: ownerId }),
  ]);
  await AiTutorSession.deleteOne({ _id: sessionId, owner: ownerId });
  return true;
}

// ================================= Materiallar =================================

export async function addMaterial(ownerId, sessionId, material) {
  if (!isDbConnected()) {
    const now = new Date();
    const record = {
      ...clone(material),
      _id: newMemoryId(),
      owner: idStr(ownerId),
      session: idStr(sessionId),
      createdAt: now,
      updatedAt: now,
    };
    mem.materials.set(record._id, record);
    return clone(record);
  }
  const doc = await AiTutorMaterial.create({ ...material, owner: ownerId, session: sessionId });
  return doc.toObject();
}

/** withContent: false bo'lsa — katta matnlarsiz (units) yengil ro'yxat. */
export async function listMaterials(ownerId, sessionId, { withContent = false } = {}) {
  if (!validId(sessionId)) return [];
  if (!isDbConnected()) {
    return Array.from(mem.materials.values())
      .filter((m) => idStr(m.session) === idStr(sessionId) && idStr(m.owner) === idStr(ownerId))
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
      .map((m) => {
        const copy = clone(m);
        if (!withContent) delete copy.units;
        return copy;
      });
  }
  const query = AiTutorMaterial.find({ session: sessionId, owner: ownerId }).sort({ createdAt: 1 });
  if (!withContent) query.select("-units");
  return query.lean();
}

export async function getMaterial(ownerId, sessionId, materialId) {
  if (!validId(sessionId) || !validId(materialId)) return null;
  if (!isDbConnected()) {
    const m = mem.materials.get(idStr(materialId));
    if (!m || idStr(m.session) !== idStr(sessionId) || idStr(m.owner) !== idStr(ownerId)) {
      return null;
    }
    return clone(m);
  }
  return AiTutorMaterial.findOne({ _id: materialId, session: sessionId, owner: ownerId }).lean();
}

export async function updateMaterial(ownerId, materialId, fields) {
  if (!validId(materialId)) return null;
  if (!isDbConnected()) {
    const m = mem.materials.get(idStr(materialId));
    if (!m || idStr(m.owner) !== idStr(ownerId)) return null;
    Object.assign(m, clone(fields), { updatedAt: new Date() });
    return clone(m);
  }
  return AiTutorMaterial.findOneAndUpdate(
    { _id: materialId, owner: ownerId },
    { $set: fields },
    { returnDocument: "after" },
  ).lean();
}

export async function removeMaterial(ownerId, sessionId, materialId) {
  const material = await getMaterial(ownerId, sessionId, materialId);
  if (!material) return null;
  await deleteFiles([material.fileId, ...(material.images || []).map((i) => i.fileId)]);
  if (!isDbConnected()) {
    mem.materials.delete(idStr(materialId));
  } else {
    await AiTutorMaterial.deleteOne({ _id: materialId, owner: ownerId });
  }
  return material;
}

// =================================== Suhbat ===================================

export async function appendMessages(ownerId, sessionId, messages) {
  if (messages.length === 0) return 0;
  if (!isDbConnected()) {
    const list = mem.messages.get(idStr(sessionId)) || [];
    for (const m of messages) list.push({ ...clone(m), _id: newMemoryId() });
    // Zaxira rejimida xotira cheksiz o'smasin
    if (list.length > 2000) list.splice(0, list.length - 2000);
    mem.messages.set(idStr(sessionId), list);
    return messages.length;
  }
  const docs = messages.map((m) => ({ ...m, session: sessionId, owner: ownerId }));
  await AiTutorMessage.insertMany(docs, { ordered: false });
  return docs.length;
}

/** Suhbatning oxirgi `limit` ta yozuvi (xronologik tartibda). */
export async function listMessages(ownerId, sessionId, { limit = 400 } = {}) {
  if (!validId(sessionId)) return [];
  if (!isDbConnected()) {
    const list = mem.messages.get(idStr(sessionId)) || [];
    return clone(list.slice(-limit));
  }
  const rows = await AiTutorMessage.find({ session: sessionId, owner: ownerId })
    .sort({ at: -1, _id: -1 })
    .limit(limit)
    .select("role text mode phase sectionIndex questionId at")
    .lean();
  return rows.reverse();
}

/** Darsni qaytadan boshlashda eski suhbat yozuvi o'chiriladi. */
export async function clearMessages(ownerId, sessionId) {
  if (!validId(sessionId)) return;
  if (!isDbConnected()) {
    const s = memSession(ownerId, sessionId);
    if (s) mem.messages.delete(idStr(sessionId));
    return;
  }
  await AiTutorMessage.deleteMany({ session: sessionId, owner: ownerId });
}
