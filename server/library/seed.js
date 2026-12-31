import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import QuizGame from "../db/Quiz/QuizGame.js";
import { buildLibrary } from "./index.js";

const BATCH_SIZE = 200;

/** Fan ichidagi tartib: avval sinf bo'yicha, keyin yozilgan ketma-ketlikda. */
export function rankLibrary(quizzes) {
  const next = new Map();
  return quizzes
    .map((quiz, index) => ({ quiz, index }))
    .sort((a, b) => (a.quiz.library.grade ?? 0) - (b.quiz.library.grade ?? 0) || a.index - b.index)
    .map(({ quiz }) => {
      const group = `${quiz.library.level}|${quiz.library.subject}`;
      const rank = next.get(group) ?? 0;
      next.set(group, rank + 1);
      return { ...quiz, library: { ...quiz.library, rank } };
    });
}

/** To'plamdan chiqarilgan (masalan, qismlari birlashtirilgan), lekin bazada hali ochiq viktorinalar. */
const retiredFilter = (quizzes) => ({
  "library.key": { $exists: true, $nin: quizzes.map((quiz) => quiz.library.key) },
  isPublic: true,
});

/**
 * To'plamni bazaga yozadi. To'plamdan chiqarilganlari o'chirilmaydi, faqat yashiriladi (isPublic: false). Bazada bor viktorinaga tegilmaydi; `overwrite` bo'lsa matni
 * yangilanadi, lekin _id, o'ynalgan soni va ko'rinishi (isPublic) saqlanadi.
 */
export async function seedLibrary({ overwrite = false, only = "" } = {}) {
  await QuizGame.createIndexes();
  const library = rankLibrary(buildLibrary());
  const quizzes = only ? library.filter((quiz) => quiz.library.key === only) : library;
  if (quizzes.length === 0) throw new Error(`Bunday kalit yo'q: ${only}`);
  const result = { total: quizzes.length, added: 0, updated: 0, hidden: 0 };
  for (let i = 0; i < quizzes.length; i += BATCH_SIZE) {
    const res = await QuizGame.bulkWrite(
      quizzes.slice(i, i + BATCH_SIZE).map((quiz) => ({
        updateOne: {
          filter: { "library.key": quiz.library.key },
          update: overwrite
            ? { $set: quiz, $setOnInsert: { isPublic: true, playCount: 0 } }
            : { $setOnInsert: { ...quiz, isPublic: true, playCount: 0 } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    result.added += res.upsertedCount;
    if (overwrite) result.updated += res.matchedCount;
  }
  // Yangilari yozilgandan keyin: ro'yxat bir lahza ham bo'sh qolmaydi
  result.hidden = (await QuizGame.updateMany(retiredFilter(library), { $set: { isPublic: false } })).modifiedCount;
  return result;
}

/**
 * node server/library/seed.js                      — faqat hisobot, bazaga yozmaydi
 * node server/library/seed.js --apply              — yetishmaganlarini qo'shadi
 * node server/library/seed.js --apply --overwrite  — borlarining matnini ham yangilaydi
 * --only=<kalit>                                    — faqat shu bitta viktorinani yozadi
 */
async function main() {
  const { env } = await import("../config/env.js");
  const flags = new Set(process.argv.slice(2));
  const only = process.argv.find((arg) => arg.startsWith("--only="))?.slice("--only=".length);
  if (!env.dbUrl) throw new Error("DB_URL belgilanmagan");
  await mongoose.connect(env.dbUrl, { serverSelectionTimeoutMS: 10000, autoIndex: false });
  try {
    const inDb = await QuizGame.countDocuments({ library: { $exists: true } });
    console.log(`Baza: ${mongoose.connection.name}, to'plamdan ${inDb} ta viktorina bor.`);
    if (!flags.has("--apply")) {
      const quizzes = buildLibrary();
      const retired = await QuizGame.find(retiredFilter(quizzes)).select("title").lean();
      console.log(`Tayyor: ${quizzes.length} ta. Yashiriladi: ${retired.length} ta.`);
      for (const quiz of retired) console.log(`  - ${quiz.title}`);
      console.log("Yozish uchun --apply qo'shing.");
      return;
    }
    const { total, added, updated, hidden } = await seedLibrary({ overwrite: flags.has("--overwrite"), only });
    console.log(`Jami ${total} ta: ${added} tasi qo'shildi, ${updated} tasi yangilandi, ${hidden} tasi yashirildi.`);
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error("To'plam yuklanmadi:", err.message);
    process.exitCode = 1;
  });
}
