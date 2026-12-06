import { Router } from "express";
import { getLeaderboard } from "../controllers/ratingController.js";
import { optionalAuthMiddleware } from "../middleware/authMiddleware.js";

const router = Router();

router.get("/", optionalAuthMiddleware, getLeaderboard);

export default router;
