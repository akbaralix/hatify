import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { createRateLimiter, userOrIpKey } from "../middleware/rateLimit.js";
import { createRoom } from "../controllers/bombController.js";

const router = Router();

const createLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 20, keyFn: userOrIpKey });

router.post("/rooms", authMiddleware, createLimiter, createRoom);

export default router;
