import type { Request, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.middleware.js";
import { createPredictionSchema } from "./predictions.validation.js";
import {
  submitPrediction,
  fetchLeaderboard,
  PredictionError,
} from "./predictions.service.js";

export async function createPrediction(
  req: AuthenticatedRequest,
  res: Response,
) {
  if (!req.user) {
    return res.status(401).json({
      message: "Authentication required",
    });
  }

  if (req.user.role !== "fan") {
    return res.status(403).json({
      message: "Only fans can submit predictions",
    });
  }

  const validation = createPredictionSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      message: "Invalid prediction data",
      errors: validation.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  try {
    const prediction = await submitPrediction({
      matchId: String(req.params.id),
      userId: req.user.id,
      input: validation.data,
    });

    return res.status(201).json({
      message: "Prediction submitted successfully",
      prediction,
    });
  } catch (error) {
    if (error instanceof PredictionError) {
      return res.status(error.statusCode).json({
        message: error.message,
      });
    }

    console.error("[PREDICTIONS] Submission failed:", error);

    return res.status(500).json({
      message: "Unable to submit prediction",
    });
  }
}

export async function getLeaderboard(req: Request, res: Response) {
  try {
    const matchId = String(req.params.id);
    const leaderboard = await fetchLeaderboard(matchId);

    return res.status(200).json({ leaderboard });
  } catch (error) {
    if (error instanceof PredictionError) {
      return res.status(error.statusCode).json({
        message: error.message,
      });
    }

    console.error("[LEADERBOARD] Error:", error);

    return res.status(500).json({
      message: "Failed to fetch leaderboard",
    });
  }
}
