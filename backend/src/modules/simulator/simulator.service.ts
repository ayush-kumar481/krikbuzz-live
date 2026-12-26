import { pool } from "../../config/database.js";
import type { PoolClient } from "pg";
import { generateBallCommentary } from "../ai/commentary.service.js";
import {
  broadcastBall,
  broadcastCommentary,
} from "../../websocket/websocket.server.js";
const simulatorTimers = new Map<string, NodeJS.Timeout>();

interface GeneratedDelivery {
  batterRuns: number;
  extraRuns: number;
  extrasType: string | null;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function generateDelivery(): GeneratedDelivery {
  const chance = Math.random();

  if (chance < 0.06) {
    return {
      batterRuns: 0,
      extraRuns: randomInt(1, 2),
      extrasType: "wide",
      isLegal: false,
      isWicket: false,
      wicketType: null,
    };
  }

  if (chance < 0.09) {
    return {
      batterRuns: randomInt(0, 4),
      extraRuns: 1,
      extrasType: "no_ball",
      isLegal: false,
      isWicket: false,
      wicketType: null,
    };
  }

  if (chance < 0.14) {
    const wicketTypes = ["bowled", "caught", "lbw", "run_out", "stumped"];

    return {
      batterRuns: 0,
      extraRuns: 0,
      extrasType: null,
      isLegal: true,
      isWicket: true,
      wicketType: wicketTypes[randomInt(0, wicketTypes.length - 1)],
    };
  }

  if (chance < 0.18) {
    return {
      batterRuns: 0,
      extraRuns: randomInt(1, 3),
      extrasType: Math.random() < 0.5 ? "bye" : "leg_bye",
      isLegal: true,
      isWicket: false,
      wicketType: null,
    };
  }

  const outcomes = [0, 0, 1, 1, 1, 2, 2, 3, 4, 4, 6];
  const batterRuns = outcomes[randomInt(0, outcomes.length - 1)];

  return {
    batterRuns,
    extraRuns: 0,
    extrasType: null,
    isLegal: true,
    isWicket: false,
    wicketType: null,
  };
}

function getRunsBucket(runs: number): "0-5" | "6-10" | "11+" {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

/**
 * Settle predictions for one completed over.
 * This function must run inside the simulator's transaction.
 */
async function settleOverPredictions(
  client: PoolClient,
  matchId: string,
  cycleNumber: number,
  innings: number,
  overNumber: number,
  actualRuns: number,
): Promise<number> {
  const actualBucket = getRunsBucket(actualRuns);

  const result = await client.query(
    `UPDATE predictions
     SET
       points = CASE
         WHEN bucket = $5 THEN 10
         WHEN (
           (bucket = '0-5' AND $5 = '6-10')
           OR (bucket = '6-10' AND $5 IN ('0-5', '11+'))
           OR (bucket = '11+' AND $5 = '6-10')
         ) THEN 3
         ELSE 0
       END,
       settled = TRUE,
       settled_at = NOW()
     WHERE match_id = $1
       AND cycle_number = $2
       AND innings = $3
       AND over_number = $4
       AND settled = FALSE`,
    [matchId, cycleNumber, innings, overNumber, actualBucket],
  );

  const settledCount = result.rowCount ?? 0;

  if (settledCount > 0) {
    console.log(
      `[PREDICTIONS] Settled ${settledCount} prediction(s) | ` +
        `Over ${overNumber} | ${actualRuns} runs | Bucket ${actualBucket}`,
    );
  }

  return settledCount;
}

/**
 * If an innings ends before some predicted future overs begin,
 * settle those predictions with zero points.
 */
async function settleUnplayedPredictions(
  client: PoolClient,
  matchId: string,
  cycleNumber: number,
  innings: number,
): Promise<number> {
  const result = await client.query(
    `UPDATE predictions
     SET
       points = 0,
       settled = TRUE,
       settled_at = NOW()
     WHERE match_id = $1
       AND cycle_number = $2
       AND innings = $3
       AND settled = FALSE`,
    [matchId, cycleNumber, innings],
  );

  return result.rowCount ?? 0;
}

export async function simulateOneBall(matchId: string): Promise<void> {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock the match row to serialize deliveries and predictions.
    const matchResult = await client.query(
      `SELECT id, current_innings, cycle_number, overs_limit, last_ball_seq
       FROM matches
       WHERE id = $1
       FOR UPDATE`,
      [matchId],
    );

    if (matchResult.rowCount === 0) {
      throw new Error(`Match ${matchId} not found`);
    }

    const match = matchResult.rows[0];
    const innings = Number(match.current_innings);
    const cycleNumber = Number(match.cycle_number);
    const oversLimit = Number(match.overs_limit);

    const statsResult = await client.query(
      `SELECT
         COUNT(*) FILTER (WHERE is_legal = TRUE)::int AS legal_balls,
         COUNT(*) FILTER (WHERE is_wicket = TRUE)::int AS wickets
       FROM balls
       WHERE match_id = $1
         AND cycle_number = $2
         AND innings = $3`,
      [matchId, cycleNumber, innings],
    );

    const legalBalls = Number(statsResult.rows[0].legal_balls);
    const wickets = Number(statsResult.rows[0].wickets);

    // Advance innings only after the previous innings has ended.
    if (legalBalls >= oversLimit * 6 || wickets >= 10) {
      await settleUnplayedPredictions(client, matchId, cycleNumber, innings);

      const nextInnings = innings === 1 ? 2 : 1;
      const nextCycle = innings === 1 ? cycleNumber : cycleNumber + 1;

      await client.query(
        `UPDATE matches
         SET current_innings = $1,
             cycle_number = $2,
             updated_at = NOW()
         WHERE id = $3`,
        [nextInnings, nextCycle, matchId],
      );

      await client.query("COMMIT");
      return;
    }

    const delivery = generateDelivery();
    const overNumber = Math.floor(legalBalls / 6);

    const deliveryCountResult = await client.query(
      `SELECT COUNT(*)::int AS delivery_count
       FROM balls
       WHERE match_id = $1
         AND cycle_number = $2
         AND innings = $3
         AND over_number = $4`,
      [matchId, cycleNumber, innings, overNumber],
    );

    const deliveryNumber =
      Number(deliveryCountResult.rows[0].delivery_count) + 1;

    const sequenceResult = await client.query(
      `UPDATE matches
       SET last_ball_seq = last_ball_seq + 1,
           updated_at = NOW()
       WHERE id = $1
       RETURNING last_ball_seq`,
      [matchId],
    );

    const seq = Number(sequenceResult.rows[0].last_ball_seq);
    const totalRuns = delivery.batterRuns + delivery.extraRuns;

    const batter = innings === 1 ? "Rohit Sharma" : "David Warner";
    const bowler = innings === 1 ? "Pat Cummins" : "Jasprit Bumrah";

    const insertResult = await client.query(
      `INSERT INTO balls (
         match_id,
         seq,
         cycle_number,
         innings,
         over_number,
         delivery_number,
         batter,
         bowler,
         batter_runs,
         extra_runs,
         total_runs,
         extras_type,
         is_legal,
         is_wicket,
         wicket_type
       )
       VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8,
         $9, $10, $11, $12, $13, $14, $15
       )
       RETURNING *`,
      [
        matchId,
        seq,
        cycleNumber,
        innings,
        overNumber,
        deliveryNumber,
        batter,
        bowler,
        delivery.batterRuns,
        delivery.extraRuns,
        totalRuns,
        delivery.extrasType,
        delivery.isLegal,
        delivery.isWicket,
        delivery.wicketType,
      ],
    );

    // Calculate the completed over's actual runs and legal deliveries.
    const overStatsResult = await client.query(
      `SELECT
         COUNT(*) FILTER (WHERE is_legal = TRUE)::int AS legal_balls,
         COALESCE(SUM(total_runs), 0)::int AS total_runs
       FROM balls
       WHERE match_id = $1
         AND cycle_number = $2
         AND innings = $3
         AND over_number = $4`,
      [matchId, cycleNumber, innings, overNumber],
    );

    const overLegalBalls = Number(overStatsResult.rows[0].legal_balls);
    const overTotalRuns = Number(overStatsResult.rows[0].total_runs);

    const inningsLegalBalls = legalBalls + (delivery.isLegal ? 1 : 0);
    const inningsWickets = wickets + (delivery.isWicket ? 1 : 0);

    const inningsEnded =
      inningsLegalBalls >= oversLimit * 6 || inningsWickets >= 10;

    // Settle after six legal balls, or when the innings ends early.
    if (overLegalBalls >= 6 || inningsEnded) {
      await settleOverPredictions(
        client,
        matchId,
        cycleNumber,
        innings,
        overNumber,
        overTotalRuns,
      );
    }

    // Settle predictions for future overs that won't be played.
    if (inningsEnded) {
      await settleUnplayedPredictions(client, matchId, cycleNumber, innings);
    }

    // Commit the delivery and its scoring changes atomically.
    await client.query("COMMIT");

    const savedBall = insertResult.rows[0];

    broadcastBall({
      type: "ball",
      seq: Number(savedBall.seq),
      matchId: savedBall.match_id,
      innings: Number(savedBall.innings),
      overNumber: Number(savedBall.over_number),
      deliveryNumber: Number(savedBall.delivery_number),
      batter: savedBall.batter,
      bowler: savedBall.bowler,
      batterRuns: Number(savedBall.batter_runs),
      extraRuns: Number(savedBall.extra_runs),
      totalRuns: Number(savedBall.total_runs),
      extrasType: savedBall.extras_type,
      isLegal: savedBall.is_legal,
      isWicket: savedBall.is_wicket,
      wicketType: savedBall.wicket_type,
      createdAt: new Date(savedBall.created_at).toISOString(),
    });

    // Generate AI commentary asynchronously.
    // This must never block ball persistence or live broadcasting.
    if (Number(seq) % 3 === 0) {
      void generateBallCommentary({
        matchId,
        seq,
        innings,
        overNumber,
        deliveryNumber,
        batter,
        bowler,
        batterRuns: delivery.batterRuns,
        extraRuns: delivery.extraRuns,
        totalRuns,
        extrasType: delivery.extrasType,
        isLegal: delivery.isLegal,
        isWicket: delivery.isWicket,
        wicketType: delivery.wicketType,
      })
        .then((commentary) => {
          broadcastCommentary({
            type: "commentary",
            matchId,
            seq,
            text: commentary,
            createdAt: new Date().toISOString(),
          });

          console.log(
            `[AI COMMENTARY] ${matchId} | Seq ${seq} | ${commentary}`,
          );
        })
        .catch((error) => {
          console.error(
            `[AI COMMENTARY] Generation failed for ball ${seq}:`,
            error,
          );
        });

      console.log(
        `[SIMULATOR] ${matchId} | Innings ${innings} | ` +
          `Seq ${seq} | ${totalRuns} runs` +
          `${delivery.isWicket ? " | WICKET" : ""}`,
      );
    }
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("[SIMULATOR] Rollback failed:", rollbackError);
    }

    console.error("[SIMULATOR] Delivery failed:", error);
    throw error;
  } finally {
    client.release();
  }
}

export function startBallSimulator(
  matchId = "demo",
  intervalMs = 8000,
): NodeJS.Timeout {
  // Prevent multiple timers for the same match.
  const existingTimer = simulatorTimers.get(matchId);

  if (existingTimer) {
    console.log(`[SIMULATOR] Match ${matchId} is already running.`);
    return existingTimer;
  }

  console.log(
    `[SIMULATOR] Starting match ${matchId}, interval ${intervalMs}ms`,
  );

  // Generate the first ball immediately.
  void simulateOneBall(matchId).catch((error) =>
    console.error("[SIMULATOR] Initial delivery failed:", error),
  );

  const timer = setInterval(() => {
    void simulateOneBall(matchId).catch((error) =>
      console.error(`[SIMULATOR] Scheduled delivery failed for ${matchId}:`, error),
    );
  }, intervalMs);

  simulatorTimers.set(matchId, timer);

  return timer;
}

export function stopBallSimulator(matchId: string): boolean {
  const timer = simulatorTimers.get(matchId);

  if (!timer) {
    return false;
  }

  clearInterval(timer);
  simulatorTimers.delete(matchId);

  console.log(`[SIMULATOR] Paused match ${matchId}`);

  return true;
}

export function stopAllBallSimulators(): void {
  for (const matchId of simulatorTimers.keys()) {
    stopBallSimulator(matchId);
  }
}

export function isBallSimulatorRunning(matchId: string): boolean {
  return simulatorTimers.has(matchId);
}
