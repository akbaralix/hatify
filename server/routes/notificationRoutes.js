import { Router } from "express";
import { listNotifications } from "../services/notificationService.js";

const router = Router();

// Saytdagi bildirishnomalar (admin e'lonlari) — hamma uchun ochiq, faqat o'qish
router.get("/", async (req, res) => {
  try {
    const notifications = await listNotifications();
    res.set("Cache-Control", "no-cache");
    return res.json({ success: true, notifications });
  } catch (error) {
    console.error("listNotifications xatosi:", error);
    return res.status(500).json({
      success: false,
      notifications: [],
      message: "Bildirishnomalarni yuklashda xatolik.",
    });
  }
});

export default router;
