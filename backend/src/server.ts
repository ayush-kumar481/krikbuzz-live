import dotenv from "dotenv";
dotenv.config();

import { createServer } from "node:http";
import app from "./app.js";
import { checkDatabaseConnection, pool } from "./config/database.js";
import {
  startBallSimulator,
  stopAllBallSimulators,
} from "./modules/simulator/simulator.service.js";
import { attachWebSocketServer } from "./websocket/websocket.server.js";

const PORT = Number(process.env.PORT) || 4001;

async function startServer(): Promise<void> {
  try {
    await checkDatabaseConnection();

    const server = createServer(app);

    attachWebSocketServer(server);

    if (process.env.SIMULATOR_ENABLED === "true") {
      startBallSimulator("demo", 8000);
    } else {
      console.log("[SIMULATOR] Paused via SIMULATOR_ENABLED");
    }

    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Krikbuzz API running at http://localhost:${PORT}`);
      console.log(`WebSocket endpoint: ws://localhost:${PORT}/ws`);
    });

    const shutdown = async () => {
      console.log("Shutting down server...");

      stopAllBallSimulators();

      server.close(async () => {
        await pool.end();
        process.exit(0);
      });
    };

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (error) {
    console.error("Failed to start server:", error);
    await pool.end();
    process.exit(1);
  }
}

void startServer();
