import { generateGeminiText } from "./gemini.service.js";

export interface BallCommentaryInput {
  matchId: string;
  seq: number;
  innings: number;
  overNumber: number;
  deliveryNumber: number;
  batter: string | null;
  bowler: string | null;
  batterRuns: number;
  extraRuns: number;
  totalRuns: number;
  extrasType: string | null;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: string | null;
}

export async function generateBallCommentary(
  ball: BallCommentaryInput,
): Promise<string> {
  const prompt = `
Generate short, engaging live cricket commentary for this delivery.

Match: ${ball.matchId}
Innings: ${ball.innings}
Over: ${ball.overNumber + 1}
Delivery: ${ball.deliveryNumber}
Batter: ${ball.batter ?? "Unknown"}
Bowler: ${ball.bowler ?? "Unknown"}
Batter runs: ${ball.batterRuns}
Extra runs: ${ball.extraRuns}
Total runs: ${ball.totalRuns}
Extra type: ${ball.extrasType ?? "None"}
Legal delivery: ${ball.isLegal}
Wicket: ${ball.isWicket}
Wicket type: ${ball.wicketType ?? "None"}

Write 1 or 2 short sentences suitable for a live cricket scoreboard.
`;

  return generateGeminiText({
    systemInstruction: `
You are a professional cricket commentator.

Rules:
- Only describe facts explicitly provided in the delivery data.
- Never invent shots, field placements, player emotions, match situations, or statistics.
- Mention a wicket when isWicket is true.
- Clearly distinguish batter runs from extras when relevant.
- Do not claim a boundary unless the supplied data supports it.
- Keep the commentary natural, exciting, and concise.
- Return commentary only, without headings or quotation marks.
`,
    prompt,
    maxOutputTokens: 100,
    temperature: 0.5,
  });
}
