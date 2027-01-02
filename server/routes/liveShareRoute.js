import express from "express";
import mongoose from "mongoose";
import env from "../config/env.js";
import GameSession from "../db/Quiz/GameSession.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { escapeHtml } from "../utils/escapeHtml.js";

/**
 * hatify.uz/live/PIN havolasi Telegram, WhatsApp va boshqalarda yuborilganda sarlavhada
 * viktorina nomi chiqishi uchun. Ular sahifadagi JavaScript'ni bajarmaydi, sayt esa tayyor
 * fayl (Firebase) — shuning uchun firebase.json bu manzilni shu yerga yo'naltiradi.
 * Odam ochsa, sahifa uni darhol saytdagi /oyin/PIN ga qaytaradi (u yerda manzil yana
 * /live/PIN bo'ladi).
 */
const PIN_RE = /^\d{6}$/;
const LOOKUP_TIMEOUT_MS = 3000;
const DEFAULT_TITLE = "Hatify – Bilim olish endi o‘yin!";

async function findQuizTitle(pin) {
  if (mongoose.connection.readyState !== 1) return "";
  const session = await GameSession.findOne({ pin, status: { $ne: "ended" } })
    .select("quiz quizSnapshot.title")
    .populate("quiz", "title")
    .maxTimeMS(LOOKUP_TIMEOUT_MS)
    .lean();
  return String(session?.quizSnapshot?.title || session?.quiz?.title || "").trim();
}

function sharePage(pin, quizTitle) {
  const title = escapeHtml(quizTitle || DEFAULT_TITLE);
  const description = quizTitle
    ? `Jonli viktorinaga qo‘shiling. O‘yin PIN kodi: ${pin}`
    : "Jonli viktorinalarda qatnashing, do‘stlaringiz bilan bellashing va bilimingizni sinang.";
  const site = escapeHtml(env.appUrl);
  const image = `${site}/hatify-share.png`;
  return `<!doctype html>
<html lang="uz">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <meta name="robots" content="noindex" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Hatify" />
    <meta property="og:url" content="${site}/live/${pin}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${image}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${image}" />
    <script>location.replace("${site}/oyin/${pin}" + location.search + location.hash);</script>
  </head>
  <body>
    <noscript><a href="${site}/oyin/${pin}">O‘yinga kirish</a></noscript>
  </body>
</html>`;
}

const router = express.Router();

// PIN'larni terib faol o'yinlarni topishdan himoya: faqat topilmagan PIN'lar sanaladi.
// Chegaradan oshganda ham odam o'yinga o'tadi, faqat nom qidirilmaydi.
const missedPinLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 40,
  skipSuccessfulRequests: true,
  onLimit: (req, res) => res.status(429).send(sharePage(req.params.pin, "")),
});

router.get(
  "/:pin",
  (req, res, next) => {
    if (!PIN_RE.test(req.params.pin)) return res.redirect(302, `${env.appUrl}/live`);
    res.set("Cache-Control", "no-store").type("html");
    return next();
  },
  missedPinLimiter,
  async (req, res) => {
    const title = await findQuizTitle(req.params.pin).catch((err) => {
      console.error("Havola uchun viktorina nomini olib bo'lmadi:", err?.message || err);
      return "";
    });
    return res.status(title ? 200 : 404).send(sharePage(req.params.pin, title));
  },
);

export default router;
