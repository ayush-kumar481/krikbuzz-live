import type { Response } from "express";
import { z } from "zod";
import { pool } from "../../config/database.js";
import type { AuthenticatedRequest } from "../../middleware/auth.middleware.js";
import { broadcastChat } from "../../websocket/websocket.server.js";
import { moderateChatMessage } from "../ai/moderation.service.js";

const chatSchema = z
  .object({
    text: z.string().trim().min(1).max(500),
  })
  .strict();

// In-memory rate limiter: 5 messages per 10 seconds per user.
const messageTimestamps = new Map<string, number[]>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const windowMs = 10_000;

  const recentMessages = (messageTimestamps.get(userId) ?? []).filter(
    (timestamp) => now - timestamp < windowMs,
  );

  if (recentMessages.length >= 5) {
    messageTimestamps.set(userId, recentMessages);
    return true;
  }

  recentMessages.push(now);
  messageTimestamps.set(userId, recentMessages);

  return false;
}

export async function createChatMessage(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    if (!req.user || req.user.role !== "fan") {
      return res.status(403).json({
        message: "Fan access required",
      });
    }

    const parsed = chatSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        message: "Invalid chat message",
        errors: parsed.error.flatten(),
      });
    }

    const { text } = parsed.data;
    const userId = req.user.id;
    const matchId = String(req.params.id);

    if (isRateLimited(userId)) {
      return res.status(429).json({
        message: "Rate limit exceeded. Maximum 5 messages per 10 seconds.",
      });
    }

    try {
      const moderation = await moderateChatMessage(text);

      if (!moderation.allowed) {
        return res.status(422).json({
          message: moderation.reason,
        });
      }
    } catch (error) {
      console.error("[CHAT] Gemini moderation failed:", error);

      return res.status(503).json({
        message:
          "Chat moderation is temporarily unavailable. Please try again.",
      });
    }

    const matchResult = await pool.query(
      "SELECT id FROM matches WHERE id = $1",
      [matchId],
    );

    if (matchResult.rows.length === 0) {
      return res.status(404).json({
        message: "Match not found",
      });
    }

    const result = await pool.query(
      `
      INSERT INTO chat_messages (match_id, user_id, text)
      VALUES ($1, $2, $3)
      RETURNING id, match_id, user_id, text, created_at
      `,
      [matchId, userId, text],
    );

    const row = result.rows[0];

    const message = {
      id: row.id,
      matchId: row.match_id,
      userId: row.user_id,
      name: (await pool.query("SELECT name FROM users WHERE id = $1", [userId]))
        .rows[0].name,
      text: row.text,
      createdAt: row.created_at,
    };

    broadcastChat(matchId, message);

    return res.status(201).json({
      message: "Chat message sent",
      chatMessage: message,
    });
  } catch (error) {
    console.error("[CHAT] Error creating message:", error);

    return res.status(500).json({
      message: "Failed to send chat message",
    });
  }
}

export async function getChatMessages(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const matchId = String(req.params.id);

    const result = await pool.query(
      `
      SELECT
        c.id,
        c.match_id,
        c.user_id,
        u.name,
        c.text,
        c.created_at
      FROM chat_messages c
      JOIN users u ON u.id = c.user_id
      WHERE c.match_id = $1
      ORDER BY c.created_at DESC
      LIMIT 50
      `,
      [matchId],
    );

    return res.status(200).json({
      messages: result.rows.reverse().map((row) => ({
        id: row.id,
        matchId: row.match_id,
        userId: row.user_id,
        name: row.name,
        text: row.text,
        createdAt: row.created_at,
      })),
    });
  } catch (error) {
    console.error("[CHAT] Error fetching messages:", error);

    return res.status(500).json({
      message: "Failed to fetch chat messages",
    });
  }
}
