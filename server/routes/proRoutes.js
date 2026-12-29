import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { hasActivePro } from "../db/User/User.js";
import { getUsage } from "../services/planService.js";
import { PLAN_LIMITS, PRO_FULL_PRICE_UZS, PRO_PERIOD_DAYS, PRO_PRICE_UZS } from "../config/plans.js";
import { env } from "../config/env.js";

const router = express.Router();

/** GET /api/pro — tarif narxi, limitlar va foydalanuvchining joriy holati. */
router.get("/", authMiddleware, async (req, res) => {
  const isPro = hasActivePro(req.user);
  const { botUsername } = env.telegram;
  res.set("Cache-Control", "no-store");
  res.json({
    success: true,
    price: PRO_PRICE_UZS,
    fullPrice: PRO_FULL_PRICE_UZS,
    periodDays: PRO_PERIOD_DAYS,
    limits: PLAN_LIMITS,
    isPro,
    proUntil: isPro ? req.user.proUntil || null : null,
    usage: await getUsage(req.user),
    // Hisob havolada: Google bilan kirganlarda ham admin Pro'ni to'g'ri hisobga yoqadi
    buyUrl: botUsername ? `https://t.me/${botUsername}?start=pro_${req.user._id}` : "",
  });
});

export default router;
