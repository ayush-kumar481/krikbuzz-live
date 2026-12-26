import type { Server } from "node:http";
import jwt from "jsonwebtoken";
import { WebSocket, WebSocketServer } from "ws";
import { pool } from "../config/database.js";

interface BallMessage {
  type: "ball";
  seq: number;
  matchId: string;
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
  createdAt: string;
}

interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  name: string;
  text: string;
  createdAt: Date | string;
}

interface CommentaryMessage {
  type: "commentary";
  matchId: string;
  seq: number;
  text: string;
  createdAt: string;
}

interface ClientState {
  matchId: string;
  lastSentSeq: number;
  replaying: boolean;
  pending: BallMessage[];
}

interface TokenPayload {
  sub: string;
}

const clients = new Map<string, Set<WebSocket>>();

const clientStates = new WeakMap<WebSocket, ClientState>();

const pendingConnections = new WeakMap<
  WebSocket,
  { matchId: string; since: number }
>();

function sendBall(ws: WebSocket, state: ClientState, ball: BallMessage) {
  if (ws.readyState !== WebSocket.OPEN) return;

  if (ball.seq <= state.lastSentSeq) return;

  ws.send(JSON.stringify(ball));
  state.lastSentSeq = ball.seq;
}

function addClient(matchId: string, ws: WebSocket) {
  let matchClients = clients.get(matchId);

  if (!matchClients) {
    matchClients = new Set<WebSocket>();
    clients.set(matchId, matchClients);
  }

  matchClients.add(ws);
}

function removeClient(matchId: string, ws: WebSocket) {
  const matchClients = clients.get(matchId);

  if (!matchClients) return;

  matchClients.delete(ws);

  if (matchClients.size === 0) {
    clients.delete(matchId);
  }
}

function mapBall(row: Record<string, unknown>): BallMessage {
  return {
    type: "ball",
    seq: Number(row.seq),
    matchId: String(row.match_id),
    innings: Number(row.innings),
    overNumber: Number(row.over_number),
    deliveryNumber: Number(row.delivery_number),
    batter: row.batter ? String(row.batter) : null,
    bowler: row.bowler ? String(row.bowler) : null,
    batterRuns: Number(row.batter_runs),
    extraRuns: Number(row.extra_runs),
    totalRuns: Number(row.total_runs),
    extrasType: row.extras_type ? String(row.extras_type) : null,
    isLegal: Boolean(row.is_legal),
    isWicket: Boolean(row.is_wicket),
    wicketType: row.wicket_type ? String(row.wicket_type) : null,
    createdAt: new Date(row.created_at as string).toISOString(),
  };
}

async function replayMissedBalls(
  ws: WebSocket,
  state: ClientState,
): Promise<void> {
  const result = await pool.query(
    `SELECT *
     FROM balls
     WHERE match_id = $1 AND seq > $2
     ORDER BY seq ASC`,
    [state.matchId, state.lastSentSeq],
  );

  for (const row of result.rows) {
    if (ws.readyState !== WebSocket.OPEN) return;

    sendBall(ws, state, mapBall(row));
  }

  state.pending.sort((a, b) => a.seq - b.seq);

  for (const ball of state.pending) {
    if (ws.readyState !== WebSocket.OPEN) return;

    sendBall(ws, state, ball);
  }

  state.pending = [];
  state.replaying = false;
}

export function broadcastBall(ball: BallMessage): void {
  const matchClients = clients.get(ball.matchId);

  if (!matchClients) return;

  for (const ws of matchClients) {
    const state = clientStates.get(ws);

    if (!state || ws.readyState !== WebSocket.OPEN) continue;

    if (state.replaying) {
      state.pending.push(ball);
    } else {
      sendBall(ws, state, ball);
    }
  }
}

export function broadcastChat(matchId: string, message: ChatMessage): void {
  const matchClients = clients.get(matchId);

  if (!matchClients) return;

  const payload = JSON.stringify({
    type: "chat",
    message,
  });

  for (const client of matchClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

export function broadcastCommentary(message: CommentaryMessage): void {
  const matchClients = clients.get(message.matchId);

  if (!matchClients) return;

  const payload = JSON.stringify(message);

  for (const client of matchClients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

export function attachWebSocketServer(server: Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", async (request, socket, head) => {
    const requestUrl = new URL(request.url || "/", "http://localhost");

    if (requestUrl.pathname !== "/ws") {
      socket.destroy();
      return;
    }

    const matchId = requestUrl.searchParams.get("matchId");
    const sinceParam = requestUrl.searchParams.get("since") ?? "0";
    const token = requestUrl.searchParams.get("token");
    const since = Number(sinceParam);

    if (!matchId || !Number.isSafeInteger(since) || since < 0) {
      socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    if (!token) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    try {
      const secret = process.env.JWT_SECRET;

      if (!secret) {
        throw new Error("JWT_SECRET is not configured");
      }

      const decoded = jwt.verify(token, secret);

      if (typeof decoded === "string" || !decoded.sub) {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }

      const payload = decoded as TokenPayload;

      // Check the current database role rather than trusting
      // a potentially outdated role stored in the JWT.
      const userResult = await pool.query(
        "SELECT id, role FROM users WHERE id = $1",
        [payload.sub],
      );

      if (
        userResult.rowCount === 0 ||
        !["fan", "admin"].includes(userResult.rows[0].role)
      ) {
        socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }

      const match = await pool.query("SELECT id FROM matches WHERE id = $1", [
        matchId,
      ]);

      if (match.rowCount === 0) {
        socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        pendingConnections.set(ws, { matchId, since });
        wss.emit("connection", ws, request);
      });
    } catch (error) {
      console.error("[WS] Authentication/upgrade failed:", error);

      if (!socket.destroyed) {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
      }
    }
  });

  wss.on("connection", (ws) => {
    const connection = pendingConnections.get(ws);

    if (!connection) {
      ws.close();
      return;
    }

    const { matchId, since } = connection;

    const state: ClientState = {
      matchId,
      lastSentSeq: since,
      replaying: true,
      pending: [],
    };

    clientStates.set(ws, state);
    addClient(matchId, ws);

    console.log(`[WS] Authenticated client connected to ${matchId}`);

    void replayMissedBalls(ws, state).catch((error) => {
      console.error("[WS] Replay failed:", error);
      ws.close(1011, "Replay failed");
    });

    ws.on("close", () => {
      removeClient(matchId, ws);
      console.log(`[WS] Client disconnected from ${matchId}`);
    });

    ws.on("error", (error) => {
      console.error("[WS] Client error:", error);
      removeClient(matchId, ws);
    });
  });

  console.log("[WS] Authenticated WebSocket server attached");
}
