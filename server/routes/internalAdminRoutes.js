import crypto from "node:crypto";
import { Router } from "express";
import { getOnlineStats, getServerStats } from "../services/analyticsService.js";
import { endGameByAdmin } from "../socket/gameSocket.js";
import { isValidObjectId } from "../utils/validators.js";

/**
 * Admin panel serveri uchun ichki API. Faqat INTERNAL_ADMIN_KEY bilan ochiladi;
 * kalit sozlanmagan bo'lsa yo'llar umuman mavjud emasdek 404 qaytaradi.
 * Bu yerda faqat server xotirasidagi real vaqt ma'lumotlari bor — qolganini admin
 * paneli to'g'ridan-to'g'ri bazadan o'qiydi.
 */
const router = Router();

const MIN_KEY_LENGTH = 32;

function keyMatches(provided, expected) {
  const a = crypto.createHash("sha256").update(String(provided)).digest();
  const b = crypto.createHash("sha256").update(String(expected)).digest();
  return crypto.timingSafeEqual(a, b);
}

router.use((req, res, next) => {
  const expected = process.env.INTERNAL_ADMIN_KEY || "";
  if (expected.length < MIN_KEY_LENGTH) {
    return res.status(404).json({ success: false, message: "Topilmadi" });
  }
  const provided = req.get("x-internal-admin-key") || "";
  if (!provided || !keyMatches(provided, expected)) {
    return res.status(404).json({ success: false, message: "Topilmadi" });
  }
  res.set("Cache-Control", "no-store");
  next();
});

router.get("/live", (req, res) => {
  res.json({ success: true, online: getOnlineStats(), server: getServerStats() });
});

router.post("/sessions/:id/end", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: "Noto'g'ri sessiya ID" });
    }
    const result = await endGameByAdmin(id);
    if (!result.ok) {
      return res.status(result.status || 400).json({ success: false, message: result.msg });
    }
    res.json({ success: true, alreadyEnded: Boolean(result.alreadyEnded) });
  } catch (err) {
    next(err);
  }
});

export default router;
