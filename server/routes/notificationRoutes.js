import { Router } from "express";
import { isDbConnected } from "../db/db.js";
import { saveMemoryUser } from "../db/memoryStore.js";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/authMiddleware.js";
import { createRateLimiter, userOrIpKey } from "../middleware/rateLimit.js";
import { listNotifications } from "../services/notificationService.js";

const router = Router();

const seenLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyFn: userOrIpKey,
});

function toIsoOrNull(value) {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

// Saytdagi bildirishnomalar (admin e'lonlari). Kirgan foydalanuvchiga uning
// "o'qilgan" chegarasi (seenAt) ham qaytariladi — o'qilmaganlar soni shundan hisoblanadi.
router.get("/", optionalAuthMiddleware, async (req, res) => {
  try {
    const notifications = await listNotifications();
    res.set("Cache-Control", "no-store");
    return res.json({
      success: true,
      notifications,
      seenAt: toIsoOrNull(req.user?.notificationsSeenAt),
    });
  } catch (error) {
    console.error("listNotifications xatosi:", error);
    return res.status(500).json({
      success: false,
      notifications: [],
      seenAt: null,
      message: "Bildirishnomalarni yuklashda xatolik.",
    });
  }
});

// Foydalanuvchi 🔔 ni ochganda: ko'rsatilgan eng yangi e'lon vaqtigacha "o'qilgan" deb belgilanadi.
// Chegara faqat oldinga suriladi va kelajak sana qabul qilinmaydi.
router.post("/seen", authMiddleware, seenLimiter, async (req, res) => {
  try {
    const requestedMs = new Date(req.body?.seenAt).getTime();
    if (!Number.isFinite(requestedMs)) {
      return res.status(400).json({ success: false, message: "seenAt noto'g'ri formatda." });
    }

    const user = req.user;
    const currentMs = user.notificationsSeenAt
      ? new Date(user.notificationsSeenAt).getTime() || 0
      : 0;
    const nextMs = Math.min(Math.max(currentMs, requestedMs), Date.now());

    if (nextMs !== currentMs) {
      user.notificationsSeenAt = new Date(nextMs);
      if (isDbConnected() && typeof user.save === "function") {
        await user.save();
      } else {
        saveMemoryUser(user);
      }
    }

    return res.json({ success: true, seenAt: toIsoOrNull(user.notificationsSeenAt) });
  } catch (error) {
    console.error("markNotificationsSeen xatosi:", error);
    return res.status(500).json({ success: false, message: "Server xatosi." });
  }
});

export default router;
