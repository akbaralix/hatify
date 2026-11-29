import express from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import {
  createSlideDeck,
  deleteSlideDeck,
  getMySlideDecks,
  getSlideDeckById,
  updateSlideDeck,
} from "../controllers/slideController.js";

const router = express.Router();

router.use(authMiddleware);

router.get("/", getMySlideDecks);
router.post("/", createSlideDeck);
router.get("/:id", getSlideDeckById);
router.put("/:id", updateSlideDeck);
router.delete("/:id", deleteSlideDeck);

export default router;
