/**
 * Foydalanuvchi o'rni (reytingdagi rank) — xotiradagi saralangan nusxa orqali.
 *
 * Avval har bir /me va reyting so'rovi `countDocuments({ xp > mening xp, ... })` qilardi:
 * 100 ming foydalanuvchida bu har so'rovga o'n minglab indeks yozuvini sanash degani
 * (sinovda /me ~110 so'rov/s, p95 0,6 s). Endi barcha foydalanuvchilarning (xp, yechilgan,
 * ro'yxatdan o'tgan vaqt) uchligi indeksdan bir marta o'qiladi (covered query), xotirada
 * saralangan holda turadi va o'rin binar qidiruv bilan O(log n) da topiladi.
 *
 * Nusxa REFRESH_MS da bir fonda yangilanadi — boshqalarning o'zgarishi shuncha kechikib
 * ko'rinadi, foydalanuvchining o'z joriy XP'si esa har doim hisobga olinadi.
 * Saralash tartibi reyting ro'yxati bilan bir xil: xp ↓, solvedQuizzes ↓, createdAt ↑.
 */
import User from "../db/User/User.js";

const REFRESH_MS = 60 * 1000;
/** Bundan ko'p foydalanuvchida nusxa xotiraga sig'masligi mumkin — eski usulga qaytiladi. */
const MAX_SNAPSHOT_USERS = 3_000_000;

let snapshot = null; // { xp: Float64Array, solved: Float64Array, created: Float64Array, size, builtAt }
let building = null;

async function buildSnapshot() {
  const total = await User.estimatedDocumentCount();
  if (total > MAX_SNAPSHOT_USERS) return null;

  let capacity = total + 1024;
  let xp = new Float64Array(capacity);
  let solved = new Float64Array(capacity);
  let created = new Float64Array(capacity);
  let size = 0;
  // Qurilish paytida yangi foydalanuvchilar qo'shilsa massivlar kengaytiriladi
  const grow = () => {
    capacity *= 2;
    const widen = (arr) => {
      const next = new Float64Array(capacity);
      next.set(arr);
      return next;
    };
    xp = widen(xp);
    solved = widen(solved);
    created = widen(created);
  };

  // Faqat indeksdagi maydonlar — MongoDB hujjatlarni o'qimasdan indeksning o'zidan beradi
  const cursor = User.collection
    .find({}, { projection: { _id: 0, xp: 1, solvedQuizzes: 1, createdAt: 1 } })
    .sort({ xp: -1, solvedQuizzes: -1, createdAt: 1 })
    .hint({ xp: -1, solvedQuizzes: -1, createdAt: 1 })
    .batchSize(10000);

  for await (const doc of cursor) {
    if (size >= capacity) grow();
    xp[size] = Number(doc.xp) || 0;
    solved[size] = Number(doc.solvedQuizzes) || 0;
    created[size] = doc.createdAt ? new Date(doc.createdAt).getTime() : 0;
    size += 1;
  }
  return { xp, solved, created, size, builtAt: Date.now() };
}

function refreshInBackground() {
  if (building) return building;
  building = buildSnapshot()
    .then((next) => {
      snapshot = next;
      return next;
    })
    .catch((err) => {
      // Foydalanuvchilar soni tez o'sib ketgan bo'lsa ham keyingi urinishda qayta quriladi
      console.warn("Rank nusxasini qurib bo'lmadi:", err?.message || err);
      return snapshot;
    })
    .finally(() => {
      building = null;
    });
  return building;
}

/** i-yozuv berilgan (xp, solved, created) dan qat'iy yuqori turadimi. */
function isAbove(s, i, xp, solved, created) {
  if (s.xp[i] !== xp) return s.xp[i] > xp;
  if (s.solved[i] !== solved) return s.solved[i] > solved;
  return s.created[i] < created;
}

/**
 * Foydalanuvchining o'rni (1 dan boshlab). Nusxa hali yo'q bo'lsa birinchi marta quriladi;
 * qurib bo'lmasa null (chaqiruvchi eski usulga qaytadi).
 */
export async function getRankFromSnapshot(user) {
  if (!snapshot) await refreshInBackground();
  else if (Date.now() - snapshot.builtAt > REFRESH_MS) refreshInBackground();
  const s = snapshot;
  if (!s) return null;

  const xp = Number(user?.xp) || 0;
  const solved = Number(user?.solvedQuizzes) || 0;
  const created = user?.createdAt ? new Date(user.createdAt).getTime() : Date.now();

  // Saralangan massivda "yuqori turganlar" prefiks — chegarani binar qidiramiz
  let lo = 0;
  let hi = s.size;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (isAbove(s, mid, xp, solved, created)) lo = mid + 1;
    else hi = mid;
  }
  return lo + 1;
}
