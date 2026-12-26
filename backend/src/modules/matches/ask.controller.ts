import type { Request, Response } from "express";
import { z } from "zod";
import { pool } from "../../config/database.js";

const askSchema = z
  .object({
    question: z.string().trim().min(3).max(300),
  })
  .strict();

export async function askMatch(req: Request, res: Response) {
  try {
    const parsed = askSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        message: "Please provide a valid question.",
      });
    }

    const matchId = String(req.params.id);
    const question = parsed.data.question.toLowerCase();

    const result = await pool.query(
      `
      SELECT
        m.id,
        m.team_a,
        m.team_b,
        m.status,
        m.current_innings,
        m.cycle_number,
        m.overs_limit,
        COUNT(b.id) FILTER (
          WHERE b.is_legal = TRUE
        )::int AS legal_balls,
        COALESCE(SUM(b.total_runs), 0)::int AS runs,
        COUNT(b.id) FILTER (
          WHERE b.is_wicket = TRUE
        )::int AS wickets,
        MAX(b.over_number)::int AS latest_over
      FROM matches m
      LEFT JOIN balls b
        ON b.match_id = m.id
        AND b.cycle_number = m.cycle_number
        AND b.innings = m.current_innings
      WHERE m.id = $1
      GROUP BY m.id
      `,
      [matchId],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Match not found.",
      });
    }

    const match = result.rows[0];

    const legalBalls = Number(match.legal_balls);
    const runs = Number(match.runs);
    const wickets = Number(match.wickets);
    const latestOver =
      match.latest_over === null ? null : Number(match.latest_over);

    const completedOvers = Math.floor(legalBalls / 6);
    const remainingBalls = legalBalls % 6;
    const overs = `${completedOvers}.${remainingBalls}`;

    const runRate =
      legalBalls > 0 ? ((runs / legalBalls) * 6).toFixed(2) : "0.00";

    let answer: string;

    if (
      /\b(score|scorecard|how many runs|total runs|current runs)\b/.test(
        question,
      )
    ) {
      answer = `The current score is ${runs}/${wickets} in ${overs} overs.`;
    } else if (/\b(run rate|scoring rate|rr)\b/.test(question)) {
      answer = `The current run rate is ${runRate} runs per over.`;
    } else if (
      /\b(wickets|how many outs|how many players out)\b/.test(question)
    ) {
      answer = `${wickets} wickets have fallen.`;
    } else if (/\b(overs|how many overs|current over)\b/.test(question)) {
      answer = `${overs} overs have been completed in the current innings.`;
    } else if (/\b(match status|is the match|match state)\b/.test(question)) {
      answer = `The match status is ${match.status}.`;
    } else if (
      /\b(team a|team b|playing teams|which teams|teams playing)\b/.test(
        question,
      )
    ) {
      answer = `The teams are ${match.team_a} and ${match.team_b}.`;
    } else if (
      /\b(last ball|last delivery|previous delivery)\b/.test(question)
    ) {
      const lastBallResult = await pool.query(
        `
        SELECT
          batter,
          bowler,
          batter_runs,
          extra_runs,
          total_runs,
          extras_type,
          is_wicket,
          wicket_type
        FROM balls
        WHERE match_id = $1
          AND cycle_number = $2
          AND innings = $3
        ORDER BY seq DESC
        LIMIT 1
        `,
        [matchId, match.cycle_number, match.current_innings],
      );

      if (lastBallResult.rows.length === 0) {
        answer = "No deliveries have been recorded in this innings yet.";
      } else {
        const ball = lastBallResult.rows[0];

        answer =
          `The last delivery was bowled by ${ball.bowler ?? "an unknown bowler"} ` +
          `to ${ball.batter ?? "an unknown batter"}. ` +
          `It resulted in ${Number(ball.total_runs)} run(s).`;

        if (ball.is_wicket) {
          answer += ` A wicket fell (${ball.wicket_type ?? "type not recorded"}).`;
        }

        if (ball.extras_type) {
          answer += ` Extras: ${ball.extras_type}.`;
        }
      }
    } else if (
      /\b(runs in|runs scored in)\b.*\b(over|current over|last over)\b/.test(
        question,
      )
    ) {
      if (latestOver === null) {
        answer = "No deliveries have been recorded in this innings yet.";
      } else {
        const overResult = await pool.query(
          `
          SELECT COALESCE(SUM(total_runs), 0)::int AS over_runs
          FROM balls
          WHERE match_id = $1
            AND cycle_number = $2
            AND innings = $3
            AND over_number = $4
          `,
          [matchId, match.cycle_number, match.current_innings, latestOver],
        );

        answer = `Over ${latestOver} has ${Number(overResult.rows[0].over_runs)} runs so far.`;
      }
    } else {
      answer =
        "I can only answer questions supported by the stored match data. " +
        "Try asking about the score, run rate, wickets, overs, teams, " +
        "last delivery, or runs in the current over.";
    }

    return res.status(200).json({ answer });
  } catch (error) {
    console.error("[ASK MATCH] Error:", error);

    return res.status(500).json({
      message: "Unable to answer your question right now.",
    });
  }
}
