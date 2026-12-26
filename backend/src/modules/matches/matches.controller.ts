import type { Request, Response } from "express";
import { pool } from "../../config/database.js";

export async function getMatches(_req: Request, res: Response) {
  try {
    const result = await pool.query(`
      SELECT
        m.id,
        m.team_a,
        m.team_b,
        m.status,
        m.current_innings,
        m.cycle_number,
        m.overs_limit,
        m.created_at,

        COALESCE(SUM(b.total_runs), 0)::int AS runs,

        COUNT(b.id) FILTER (
          WHERE b.is_wicket = TRUE
        )::int AS wickets,

        COUNT(b.id) FILTER (
          WHERE b.is_legal = TRUE
        )::int AS legal_balls

      FROM matches m

      LEFT JOIN balls b
        ON b.match_id = m.id
        AND b.innings = m.current_innings
        AND b.cycle_number = m.cycle_number

      GROUP BY m.id

      ORDER BY m.created_at DESC
    `);

    const matches = result.rows.map((match) => {
      const legalBalls = Number(match.legal_balls);
      const runs = Number(match.runs);

      const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

      const runRate =
        legalBalls === 0 ? 0 : Number(((runs / legalBalls) * 6).toFixed(2));

      return {
        id: match.id,
        teamA: match.team_a,
        teamB: match.team_b,
        status: match.status,
        currentInnings: match.current_innings,
        oversLimit: match.overs_limit,
        score: {
          runs,
          wickets: Number(match.wickets),
          overs,
          legalBalls,
          runRate,
        },
      };
    });

    return res.status(200).json({ matches });
  } catch (error) {
    console.error("Get matches error:", error);

    return res.status(500).json({
      message: "Unable to fetch matches",
    });
  }
}

export async function getMatchBalls(req: Request, res: Response) {
  const { id } = req.params;
  const sinceParam = req.query.since ?? "0";

  const since = Number(sinceParam);

  if (
    typeof sinceParam !== "string" ||
    !Number.isSafeInteger(since) ||
    since < 0
  ) {
    return res.status(400).json({
      message: "since must be a non-negative integer",
    });
  }

  try {
    const matchResult = await pool.query(
      "SELECT id FROM matches WHERE id = $1",
      [id],
    );

    if (matchResult.rowCount === 0) {
      return res.status(404).json({
        message: "Match not found",
      });
    }

    const result = await pool.query(
      `SELECT
        id,
        match_id,
        seq,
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
        wicket_type,
        created_at
      FROM balls
      WHERE match_id = $1 AND seq > $2
      ORDER BY seq ASC`,
      [id, since],
    );

    return res.status(200).json({
      balls: result.rows.map((ball) => ({
        ...ball,
        seq: Number(ball.seq),
      })),
    });
  } catch (error) {
    console.error("Get match balls error:", error);

    return res.status(500).json({
      message: "Unable to fetch match balls",
    });
  }
}
