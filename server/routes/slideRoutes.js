import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { createRateLimiter, userOrIpKey } from "../middleware/rateLimit.js";
import {
  createSlideDeck,
  deleteSlideDeck,
  getMySlideDecks,
  getSlideDeckById,
  proxySlideImageHandler,
  searchSlideImagesHandler,
  updateSlideDeck,
} from "../controllers/slideController.js";

const router = express.Router();

const imageProxyLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 240 });
const imageSearchLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 40,
  keyFn: userOrIpKey,
});

// Brauzer <img> va PPTX eksport uchun ruxsat etilgan ochiq manba rasmlari proksisi
router.get("/images/proxy", imageProxyLimiter, proxySlideImageHandler);

router.use(authMiddleware);

router.get("/images/search", imageSearchLimiter, searchSlideImagesHandler);
router.get("/", getMySlideDecks);
router.post("/", createSlideDeck);
router.get("/:id", getSlideDeckById);
router.put("/:id", updateSlideDeck);
router.delete("/:id", deleteSlideDeck);

export default router;
