import { Router } from "express";
import { getMatches, getMatchBalls } from "./matches.controller.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import {
  createPrediction,
  getLeaderboard,
} from "../predictions/predictions.controller.js";
import { createChatMessage, getChatMessages } from "../chat/chat.controller.js";
import { askMatch } from "./ask.controller.js";

const router = Router();

router.get("/", getMatches);
router.get("/:id/balls", getMatchBalls);

router.post("/:id/predictions", authenticate, createPrediction);
router.get("/:id/leaderboard", getLeaderboard);

router.get("/:id/chat", authenticate, getChatMessages);
router.post("/:id/chat", authenticate, createChatMessage);

router.post("/:id/ask", askMatch);

export default router;
