import { Router } from "express";
import {
  authenticate,
  requireAdmin,
} from "../../middleware/auth.middleware.js";

import {
  startMatchSimulation,
  pauseMatchSimulation,
  resumeMatchSimulation,
  simulateMatchBall,
  getMatchSimulationStatus,
} from "./admin.controller.js";

const router = Router();

router.use(authenticate, requireAdmin);

router.post("/matches/:id/start", startMatchSimulation);
router.post("/matches/:id/pause", pauseMatchSimulation);
router.post("/matches/:id/resume", resumeMatchSimulation);
router.post("/matches/:id/simulate", simulateMatchBall);
router.get("/matches/:id/status", getMatchSimulationStatus);

export default router;
