const API = "http://localhost:4001";

async function connectAndReceive(since) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(
      `ws://localhost:4001/ws?matchId=demo&since=${since}`,
    );

    const timeout = setTimeout(() => {
      console.log("Ready state:", socket.readyState);
      socket.close();
      reject(new Error("Timed out waiting for a ball"));
    }, 12000);

    socket.onopen = () => {
      console.log("[TEST] WebSocket connected successfully");
    };

    socket.onmessage = (event) => {
      clearTimeout(timeout);

      const ball = JSON.parse(event.data);

      console.log("[TEST] Received:", ball);

      socket.close();
      resolve(ball);
    };

    socket.onerror = (event) => {
      clearTimeout(timeout);
      console.error("[TEST] WebSocket error:", event);
      reject(new Error("WebSocket connection failed"));
    };

    socket.onclose = (event) => {
      console.log(`[TEST] Connection closed: ${event.code} ${event.reason}`);
    };
  });
}

async function test() {
  // Get the latest persisted sequence number.
  const response = await fetch(`${API}/api/matches/demo/balls?since=0`);
  const data = await response.json();

  const latestSeq = data.balls.length
    ? Number(data.balls[data.balls.length - 1].seq)
    : 0;

  console.log("Latest sequence before connecting:", latestSeq);

  // Test live delivery.
  console.log("\nTesting live delivery...");
  const liveBall = await connectAndReceive(latestSeq);

  // Disconnect and allow more balls to be generated.
  console.log("\nSimulating disconnected client...");
  await new Promise((resolve) => setTimeout(resolve, 6500));

  // Reconnect from the last received sequence.
  console.log("\nTesting replay after reconnect...");
  const replayBall = await connectAndReceive(liveBall.seq);

  if (replayBall.seq <= liveBall.seq) {
    throw new Error("Replay sequence is not increasing");
  }

  console.log("\nWebSocket live and replay tests passed!");
}

test().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
