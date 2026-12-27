import mongoose from "mongoose";
import AiTutorSession from "../../db/AiTutor/AiTutorSession.js";
import AiTutorMaterial from "../../db/AiTutor/AiTutorMaterial.js";
import AiTutorMessage from "../../db/AiTutor/AiTutorMessage.js";
import { isValidObjectId } from "../../utils/validators.js";
import { gradeOfReport } from "./grading.js";

/**
 * AI Tutor ma'lumotlar ombori. Barcha so'rovlar egasi (owner) bo'yicha cheklanadi —
 * foydalanuvchi faqat o'z sessiyalarini ko'radi va o'zgartiradi.
 *
 * Yozuvlar — Mongoose modellarida, fayllar — GridFS'da ("aiTutorFiles").
 */

const FILE_BUCKET = "aiTutorFiles";
const MAX_LISTED_SESSIONS = 60;

export class TutorStoreError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

const idStr = (value) => (value == null ? "" : String(value));

function toObjectId(id) {
  return new mongoose.Types.ObjectId(String(id));
}

/** Yaroqsiz ID bilan so'rov yuborilmasin (CastError o'rniga "topilmadi"). */
const validId = (id) => isValidObjectId(idStr(id));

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
  if (!validId(fileId)) return null;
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
  if (!validId(fileId)) return null;
  const exists = await mongoose.connection.db
    .collection(`${FILE_BUCKET}.files`)
    .findOne({ _id: toObjectId(fileId) }, { projection: { _id: 1 } });
  return exists ? getBucket().openDownloadStream(toObjectId(fileId)) : null;
}

export async function deleteFiles(fileIds) {
  const ids = [...new Set((fileIds || []).filter(validId).map(idStr))];
  if (ids.length === 0) return;
  const bucket = getBucket();
  await Promise.all(
    ids.map((id) =>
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

/** Ro'yxatdagi dars: listSessions so'rovi tanlagan yengil maydonlardan. */
function summarizeSession(s) {
  const isClass = s.audience === "class";
  const report = {
    grade: s.reportGrade,
    questions: Array.isArray(s.reportQuestionScores) ? s.reportQuestionScores.map((score) => ({ score })) : undefined,
    questionCount: s.reportQuestionCount,
  };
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
    sectionCount: s.sectionCount,
    questionCount: s.questionCount,
    answeredCount: s.answeredCount,
    phase: s.progress?.phase || "overview",
    sectionIndex: s.progress?.sectionIndex || 0,
    completedSections: s.completedSectionCount,
    overallScore: s.overallScore ?? null,
    grade: isClass ? null : gradeOfReport(report)?.grade ?? null,
    // Sinf rejimi: har bir talabaning bahosi (null — baho qo'yilmagan)
    classGrades: isClass ? (s.classStudents || []).map((st) => st?.grade?.grade ?? null) : [],
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    completedAt: s.completedAt || null,
  };
}

export async function createSession(ownerId, { title, level, language, audience = "class" }) {
  const doc = await AiTutorSession.create({ owner: ownerId, title, level, language, audience });
  return doc.toObject();
}

export async function countSessions(ownerId) {
  return AiTutorSession.countDocuments({ owner: ownerId });
}

export async function listSessions(ownerId) {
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
  return AiTutorSession.findOne({ _id: sessionId, owner: ownerId }).lean();
}

/**
 * Sessiya maydonlarini yangilaydi. expectStatus berilsa — faqat sessiya shu holatlardan
 * birida bo'lsa (parallel so'rovlar bir-birini bosib ketmasligi uchun). Yangilangan
 * sessiyani yoki null qaytaradi.
 */
export async function updateSession(ownerId, sessionId, fields, { expectStatus, inc } = {}) {
  if (!validId(sessionId)) return null;
  const filter = { _id: sessionId, owner: ownerId };
  if (expectStatus) filter.status = { $in: expectStatus };
  const update = { $set: fields || {} };
  if (inc) update.$inc = inc;
  return AiTutorSession.findOneAndUpdate(filter, update, {
    returnDocument: "after",
    runValidators: true,
  }).lean();
}

/** Bitta savol bahosini qo'shadi yoki (qayta javob berilgan bo'lsa) almashtiradi. */
export async function upsertEvaluation(ownerId, sessionId, evaluation) {
  if (!validId(sessionId)) return null;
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
  const doc = await AiTutorMaterial.create({ ...material, owner: ownerId, session: sessionId });
  return doc.toObject();
}

/** withContent: false bo'lsa — katta matnlarsiz (units) yengil ro'yxat. */
export async function listMaterials(ownerId, sessionId, { withContent = false } = {}) {
  if (!validId(sessionId)) return [];
  const query = AiTutorMaterial.find({ session: sessionId, owner: ownerId }).sort({ createdAt: 1 });
  if (!withContent) query.select("-units");
  return query.lean();
}

export async function getMaterial(ownerId, sessionId, materialId) {
  if (!validId(sessionId) || !validId(materialId)) return null;
  return AiTutorMaterial.findOne({ _id: materialId, session: sessionId, owner: ownerId }).lean();
}

export async function updateMaterial(ownerId, materialId, fields) {
  if (!validId(materialId)) return null;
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
  await AiTutorMaterial.deleteOne({ _id: materialId, owner: ownerId });
  return material;
}

// =================================== Suhbat ===================================

export async function appendMessages(ownerId, sessionId, messages) {
  if (messages.length === 0) return 0;
  const docs = messages.map((m) => ({ ...m, session: sessionId, owner: ownerId }));
  await AiTutorMessage.insertMany(docs, { ordered: false });
  return docs.length;
}

/** Suhbatning oxirgi `limit` ta yozuvi (xronologik tartibda). */
export async function listMessages(ownerId, sessionId, { limit = 400 } = {}) {
  if (!validId(sessionId)) return [];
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
  await AiTutorMessage.deleteMany({ session: sessionId, owner: ownerId });
}
