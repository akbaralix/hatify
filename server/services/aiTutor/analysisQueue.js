import { env } from "../../config/env.js";
import * as store from "./tutorStore.js";
import { AnalysisError, analyzeLesson } from "./lessonAnalysis.js";

/**
 * Material tahlili navbati (bitta server jarayoni ichida). Tahlil 20 soniyadan bir necha
 * daqiqagacha davom etadi, shuning uchun HTTP so'rovi kutib turmaydi: sessiya "analyzing"
 * holatiga o'tadi, ish fonda bajariladi, sahifa esa holatni so'rab turadi.
 *
 * Server qayta ishga tushsa navbat yo'qoladi — bunday "osilib qolgan" sessiyalar
 * isAnalysisActive() orqali aniqlanadi va foydalanuvchiga qayta urinish taklif qilinadi.
 */

const MAX_QUEUE = 20;
const MAX_PER_USER = 2;
// AI xizmati vaqtincha band (502/503) yoki aloqa uzilsa — tahlil o'zi bir marta qayta boshlanadi
const AUTO_RETRY_DELAY_MS = 20 * 1000;
const TRANSIENT_STATUSES = new Set([502, 503]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const queue = [];
const active = new Set(); // navbatdagi yoki bajarilayotgan sessiyalar
const perUser = new Map();
let running = 0;

export function isAnalysisActive(sessionId) {
  return active.has(String(sessionId));
}

export function queuePosition(sessionId) {
  const index = queue.findIndex((job) => job.sessionId === String(sessionId));
  return index === -1 ? 0 : index + 1;
}

/**
 * Tahlilni navbatga qo'yadi. `prepare` — sessiyani "analyzing" holatiga o'tkazuvchi funksiya:
 * u sessiya faol deb belgilangandan keyin chaqiriladi (oraliqda kelgan so'rov sessiyani
 * "osilib qolgan" deb hisoblamasligi uchun). prepare null qaytarsa — navbatga qo'yilmaydi.
 */
export async function enqueueAnalysis(ownerId, sessionId, prepare) {
  const key = String(sessionId);
  const owner = String(ownerId);
  if (active.has(key)) {
    throw new AnalysisError("Bu dars allaqachon tahlil qilinmoqda.", 409);
  }
  if (queue.length >= MAX_QUEUE) {
    throw new AnalysisError("Server hozir band. Bir daqiqadan so'ng qayta urinib ko'ring.", 503);
  }
  if ((perUser.get(owner) || 0) >= MAX_PER_USER) {
    throw new AnalysisError(
      "Bir vaqtning o'zida ko'pi bilan 2 ta darsni tayyorlash mumkin. Avvalgisi tugashini kuting.",
      429,
    );
  }

  active.add(key);
  perUser.set(owner, (perUser.get(owner) || 0) + 1);
  let prepared;
  try {
    prepared = await prepare();
  } catch (err) {
    release(key, owner);
    throw err;
  }
  if (!prepared) {
    release(key, owner);
    return null;
  }
  queue.push({ ownerId: owner, sessionId: key });
  pump();
  return prepared;
}

function release(key, owner) {
  active.delete(key);
  const left = (perUser.get(owner) || 1) - 1;
  if (left > 0) perUser.set(owner, left);
  else perUser.delete(owner);
}

function pump() {
  while (running < env.aiTutor.maxConcurrentAnalyses && queue.length > 0) {
    const job = queue.shift();
    running += 1;
    runJob(job)
      .catch((err) => console.error("AI Tutor tahlil ishi xatosi:", err))
      .finally(() => {
        running -= 1;
        release(job.sessionId, job.ownerId);
        pump();
      });
  }
}

async function runJob({ ownerId, sessionId }) {
  const onlyWhileAnalyzing = { expectStatus: ["analyzing"] };
  let session = await store.updateSession(
    ownerId,
    sessionId,
    { stage: "reading", analysisStartedAt: new Date() },
    onlyWhileAnalyzing,
  );
  if (!session) return; // o'chirilgan yoki holati o'zgargan
  for (let attempt = 1; ; attempt++) {
    try {
      await analyzeAndSave({ ownerId, sessionId, session, onlyWhileAnalyzing });
      return;
    } catch (err) {
      if (attempt === 1 && err instanceof AnalysisError && TRANSIENT_STATUSES.has(err.status)) {
        console.warn(
          `AI Tutor: AI vaqtincha band (${err.status}) — tahlil ${AUTO_RETRY_DELAY_MS / 1000}s dan keyin qayta boshlanadi`,
        );
        // Sahifada "qayta urinilmoqda" ko'rinadi; oraliqda sessiya o'chirilsa — to'xtaymiz
        session = await store
          .updateSession(ownerId, sessionId, { stage: "retrying" }, onlyWhileAnalyzing)
          .catch(() => null);
        if (!session) return;
        await sleep(AUTO_RETRY_DELAY_MS);
        session = await store
          .updateSession(ownerId, sessionId, { stage: "reading" }, onlyWhileAnalyzing)
          .catch(() => null);
        if (!session) return;
        continue;
      }
      await markFailed({ ownerId, sessionId, err, onlyWhileAnalyzing });
      return;
    }
  }
}

async function analyzeAndSave({ ownerId, sessionId, session, onlyWhileAnalyzing }) {
  const materials = await store.listMaterials(ownerId, sessionId, { withContent: true });
  const { lesson, digests } = await analyzeLesson({
    session,
    materials,
    loadOriginal: (material) => store.readFile(material.fileId),
    loadImage: (material, image) => store.readFile(image.fileId),
    onStage: (stage) => store.updateSession(ownerId, sessionId, { stage }, onlyWhileAnalyzing),
  });

  for (const material of materials) {
    const digest = digests.get(String(material._id));
    const fields = digest
      ? { units: digest.units, unitCount: digest.unitCount, textChars: digest.textChars }
      : {};
    // Asl fayllarni saqlamaslik sozlangan bo'lsa — tahlildan keyin o'chiramiz
    if (!env.aiTutor.storeOriginals && material.fileId) {
      await store.deleteFiles([material.fileId]);
      fields.fileId = null;
    }
    if (Object.keys(fields).length) await store.updateMaterial(ownerId, material._id, fields);
  }

  await store.updateSession(
    ownerId,
    sessionId,
    {
      status: "ready",
      stage: "",
      error: "",
      lesson,
      analyzedAt: new Date(),
      evaluations: [],
      report: null,
      progress: {
        phase: "overview",
        sectionIndex: 0,
        completedSections: [],
        currentQuestionId: "",
        resumeHandle: "",
        resumeHandleAt: null,
        lastActiveAt: null,
      },
    },
    onlyWhileAnalyzing,
  );
}

async function markFailed({ ownerId, sessionId, err, onlyWhileAnalyzing }) {
  const known = err instanceof AnalysisError;
  if (!known) console.error("AI Tutor: kutilmagan tahlil xatosi:", err);
  const message = known
    ? err.message
    : "Materialni tahlil qilishda kutilmagan xatolik yuz berdi. Qayta urinib ko'ring.";
  await store
    .updateSession(
      ownerId,
      sessionId,
      { status: "failed", stage: "", error: message.slice(0, 400) },
      onlyWhileAnalyzing,
    )
    .catch((saveErr) => console.error("AI Tutor: xato holatini saqlab bo'lmadi:", saveErr));
}
