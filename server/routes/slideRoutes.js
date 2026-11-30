import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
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

// Brauzer <img> va PPTX eksport uchun ruxsat etilgan ochiq manba rasmlari proksisi
router.get("/images/proxy", proxySlideImageHandler);

router.use(authMiddleware);

router.get("/images/search", searchSlideImagesHandler);
router.get("/", getMySlideDecks);
router.post("/", createSlideDeck);
router.get("/:id", getSlideDeckById);
router.put("/:id", updateSlideDeck);
router.delete("/:id", deleteSlideDeck);

export default router;
