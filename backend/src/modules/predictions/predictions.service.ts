import { pool } from "../../config/database.js";
import type { PoolClient } from "pg";
import type { CreatePredictionInput } from "./predictions.validation.js";

export class PredictionError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = "PredictionError";
  }
}

interface SubmitPredictionParams {
  matchId: string;
  userId: string;
  input: CreatePredictionInput;
}

export async function submitPrediction({
  matchId,
  userId,
  input,
}: SubmitPredictionParams) {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    // Use the same row lock as the ball simulator.
    // This serializes prediction submission against ball insertion.
    const matchResult = await client.query(
      `SELECT
         id,
         status,
         current_innings,
         cycle_number,
         overs_limit
       FROM matches
       WHERE id = $1
       FOR UPDATE`,
      [matchId],
    );

    if (matchResult.rows.length === 0) {
      throw new PredictionError("Match not found", 404);
    }

    const match = matchResult.rows[0];

    if (match.status !== "live") {
      throw new PredictionError("Match is not live", 409);
    }

    const currentInnings = Number(match.current_innings);
    const cycleNumber = Number(match.cycle_number);
    const oversLimit = Number(match.overs_limit);

    if (input.innings !== currentInnings) {
      throw new PredictionError(
        "Predictions are only allowed for the active innings",
        409,
      );
    }

    if (input.over >= oversLimit) {
      throw new PredictionError("Invalid over number", 400);
    }

    // Reject predictions if the active innings is already complete.
    const inningsStats = await client.query(
      `SELECT
         COUNT(*) FILTER (WHERE is_legal = TRUE)::int AS legal_balls,
         COUNT(*) FILTER (WHERE is_wicket = TRUE)::int AS wickets
       FROM balls
       WHERE match_id = $1
         AND cycle_number = $2
         AND innings = $3`,
      [matchId, cycleNumber, currentInnings],
    );

    const legalBalls = Number(inningsStats.rows[0].legal_balls);
    const wickets = Number(inningsStats.rows[0].wickets);

    if (legalBalls >= oversLimit * 6 || wickets >= 10) {
      throw new PredictionError("This innings has already ended", 409);
    }

    // Any delivery, including a wide or no-ball, locks that over.
    const overStarted = await client.query(
      `SELECT 1
       FROM balls
       WHERE match_id = $1
         AND cycle_number = $2
         AND innings = $3
         AND over_number = $4
       LIMIT 1`,
      [matchId, cycleNumber, currentInnings, input.over],
    );

    if (overStarted.rows.length > 0) {
      throw new PredictionError("Predictions for this over are locked", 409);
    }

    const insertResult = await client.query(
      `INSERT INTO predictions (
         match_id,
         user_id,
         cycle_number,
         innings,
         over_number,
         bucket
       )
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING
         id,
         match_id,
         user_id,
         cycle_number,
         innings,
         over_number,
         bucket,
         points,
         settled,
         created_at`,
      [matchId, userId, cycleNumber, currentInnings, input.over, input.bucket],
    );

    await client.query("COMMIT");

    const prediction = insertResult.rows[0];

    return {
      id: prediction.id,
      matchId: prediction.match_id,
      cycleNumber: Number(prediction.cycle_number),
      innings: Number(prediction.innings),
      over: Number(prediction.over_number),
      bucket: prediction.bucket,
      points: Number(prediction.points),
      settled: prediction.settled,
      createdAt: prediction.created_at,
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("[PREDICTIONS] Rollback failed:", rollbackError);
    }

    // PostgreSQL unique constraint violation.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      throw new PredictionError(
        "You have already predicted for this over",
        409,
      );
    }

    throw error;
  } finally {
    client.release();
  }
}

export async function fetchLeaderboard(matchId: string) {
  const matchResult = await pool.query("SELECT id FROM matches WHERE id = $1", [
    matchId,
  ]);

  if (matchResult.rows.length === 0) {
    throw new PredictionError("Match not found", 404);
  }

  const result = await pool.query(
    `
    WITH totals AS (
      SELECT
        u.id AS user_id,
        u.name,
        COALESCE(SUM(p.points), 0)::int AS points,
        COUNT(*) FILTER (
          WHERE p.settled = TRUE AND p.points = 10
        )::int AS exact_predictions,
        COUNT(*) FILTER (
          WHERE p.settled = TRUE AND p.points = 3
        )::int AS adjacent_predictions,
        COUNT(*)::int AS total_predictions,
        COUNT(*) FILTER (
          WHERE p.settled = TRUE
        )::int AS settled_predictions
      FROM predictions p
      JOIN users u ON u.id = p.user_id
      WHERE p.match_id = $1
      GROUP BY u.id, u.name
    )
    SELECT
      ROW_NUMBER() OVER (
        ORDER BY
          points DESC,
          exact_predictions DESC,
          adjacent_predictions DESC,
          name ASC
      )::int AS rank,
      user_id,
      name,
      points,
      exact_predictions,
      adjacent_predictions,
      total_predictions,
      settled_predictions
    FROM totals
    ORDER BY rank
    `,
    [matchId],
  );

  return result.rows.map((row) => ({
    rank: Number(row.rank),
    userId: row.user_id,
    name: row.name,
    points: Number(row.points),
    exactPredictions: Number(row.exact_predictions),
    adjacentPredictions: Number(row.adjacent_predictions),
    totalPredictions: Number(row.total_predictions),
    settledPredictions: Number(row.settled_predictions),
  }));
}
