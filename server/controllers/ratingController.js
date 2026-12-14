import User, { hasActivePro } from "../db/User/User.js";
import { isDbConnected } from "../db/db.js";
import { listMemoryUsers } from "../db/memoryStore.js";
import { calculateUserRank } from "./authController.js";
import { clampInt } from "../utils/validators.js";
import { getFullName } from "../utils/userFormat.js";
import { calculateLevel } from "../utils/levels.js";
import { createMicroCache } from "../utils/microCache.js";

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 200;
/**
 * Reyting ro'yxati hamma uchun bir xil — har so'rovda bazadan saralamasdan bir necha soniya
 * keshdan beriladi (o'yin tugagach XP o'zgarishi shuncha kechikib ko'rinadi).
 */
const topListCache = createMicroCache({ ttlMs: 15 * 1000, maxEntries: 20 });

const LEADERBOARD_FIELDS =
  "firstName lastName username profilePic isPro proUntil xp solvedQuizzes studyPlace course createdAt";

function compareUsers(a, b) {
  if ((b.xp || 0) !== (a.xp || 0)) return (b.xp || 0) - (a.xp || 0);
  if ((b.solvedQuizzes || 0) !== (a.solvedQuizzes || 0)) {
    return (b.solvedQuizzes || 0) - (a.solvedQuizzes || 0);
  }
  return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
}

function toRatingEntry(u, rank) {
  const name = getFullName(u) || "Foydalanuvchi";
  const username = u.username || "";

  return {
    id: u._id.toString(),
    name,
    username,
    profilePic: u.profilePic,
    isPro: hasActivePro(u),
    xp: u.xp || 0,
    level: calculateLevel(u.xp || 0),
    solvedQuizzes: u.solvedQuizzes || 0,
    studyPlace: u.studyPlace || "",
    course: u.course || "",
    rank,
    createdAt: u.createdAt,
  };
}

/**
 * Real foydalanuvchilar reytingi (eng yuqori N ta) + joriy foydalanuvchining o'rni.
 */
export const getLeaderboard = async (req, res) => {
  try {
    const limit = clampInt(req.query?.limit, 1, MAX_LIMIT, DEFAULT_LIMIT);
    let users = [];
    let totalUsers = 0;

    if (isDbConnected()) {
      ({ users, totalUsers } = await topListCache.get(`top:${limit}`, async () => {
        const [list, count] = await Promise.all([
          User.find({}, LEADERBOARD_FIELDS)
            .sort({ xp: -1, solvedQuizzes: -1, createdAt: 1 })
            .limit(limit)
            .lean(),
          User.estimatedDocumentCount(),
        ]);
        return { users: list, totalUsers: count };
      }));
    } else {
      const all = listMemoryUsers().sort(compareUsers);
      totalUsers = all.length;
      users = all.slice(0, limit);
    }

    const ratings = users.map((u, index) => toRatingEntry(u, index + 1));

    let me = null;
    if (req.user) {
      const myId = String(req.user._id);
      me =
        ratings.find((entry) => entry.id === myId) ||
        toRatingEntry(req.user, await calculateUserRank(req.user));
    }

    return res.json({
      success: true,
      ratings,
      totalUsers,
      me,
    });
  } catch (error) {
    console.error("getLeaderboard xatosi:", error);
    return res.status(500).json({
      success: false,
      message: "Reyting ma'lumotlarini yuklashda xatolik yuz berdi.",
      ratings: [],
    });
  }
};
