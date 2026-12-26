import type { Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.middleware.js";
import { pool } from "../../config/database.js";

import {
  startBallSimulator,
  stopBallSimulator,
  isBallSimulatorRunning,
  simulateOneBall,
} from "../simulator/simulator.service.js";

function getMatchId(req: AuthenticatedRequest): string | null {
  const id = req.params.id;

  return typeof id === "string" ? id : null;
}

async function matchExists(matchId: string): Promise<boolean> {
  const result = await pool.query("SELECT id FROM matches WHERE id = $1", [
    matchId,
  ]);

  return result.rowCount !== 0;
}

export async function startMatchSimulation(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const matchId = getMatchId(req);

    if (!matchId) {
      return res.status(400).json({
        message: "Invalid match ID",
      });
    }

    if (!(await matchExists(matchId))) {
      return res.status(404).json({ message: "Match not found" });
    }

    if (isBallSimulatorRunning(matchId)) {
      return res.status(409).json({
        message: "Simulator is already running",
      });
    }

    startBallSimulator(matchId, 8000);

    return res.status(200).json({
      message: "Simulator started",
      matchId,
    });
  } catch (error) {
    console.error("[ADMIN] Start simulator failed:", error);
    return res.status(500).json({
      message: "Could not start simulator",
    });
  }
}

export async function pauseMatchSimulation(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const matchId = getMatchId(req);

    if (!matchId) {
      return res.status(400).json({
        message: "Invalid match ID",
      });
    }

    if (!(await matchExists(matchId))) {
      return res.status(404).json({ message: "Match not found" });
    }

    const stopped = stopBallSimulator(matchId);

    if (!stopped) {
      return res.status(409).json({
        message: "Simulator is not running",
      });
    }

    return res.status(200).json({
      message: "Simulator paused",
      matchId,
    });
  } catch (error) {
    console.error("[ADMIN] Pause simulator failed:", error);
    return res.status(500).json({ message: "Could not pause simulator" });
  }
}

export async function resumeMatchSimulation(
  req: AuthenticatedRequest,
  res: Response,
) {
  return startMatchSimulation(req, res);
}

export async function simulateMatchBall(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const matchId = getMatchId(req);

    if (!matchId) {
      return res.status(400).json({
        message: "Invalid match ID",
      });
    }

    if (!(await matchExists(matchId))) {
      return res.status(404).json({ message: "Match not found" });
    }

    await simulateOneBall(matchId);

    return res.status(200).json({
      message: "Simulation step executed",
      matchId,
    });
  } catch (error) {
    console.error("[ADMIN] Manual simulation failed:", error);
    return res.status(500).json({
      message: "Could not simulate ball",
    });
  }
}

export async function getMatchSimulationStatus(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const matchId = getMatchId(req);

    if (!matchId) {
      return res.status(400).json({
        message: "Invalid match ID",
      });
    }

    if (!(await matchExists(matchId))) {
      return res.status(404).json({
        message: "Match not found",
      });
    }

    const running = isBallSimulatorRunning(matchId);

    return res.status(200).json({
      matchId,
      status: running ? "running" : "paused",
      isRunning: running,
    });
  } catch (error) {
    console.error("[ADMIN] Get simulator status failed:", error);

    return res.status(500).json({
      message: "Could not get simulator status",
    });
  }
}
