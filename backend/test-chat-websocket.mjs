const BASE_URL = "http://localhost:4001";
const MATCH_ID = "demo";
const token = process.env.KRIKBUZZ_TOKEN;

if (!token) {
  throw new Error("KRIKBUZZ_TOKEN environment variable is missing");
}

function waitForOpen(ws) {
  return new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
}

function waitForChat(ws) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error("Timed out waiting for chat message"));
    }, 5000);

    ws.addEventListener("message", function handler(event) {
      const data = JSON.parse(event.data);

      if (data.type === "chat") {
        clearTimeout(timeout);
        ws.removeEventListener("message", handler);
        resolve(data.message);
      }
    });
  });
}

async function main() {
  // Get the latest ball sequence to avoid replaying old balls.
  const ballsResponse = await fetch(
    `${BASE_URL}/api/matches/${MATCH_ID}/balls?since=0`,
  );

  const ballsData = await ballsResponse.json();

  const latestSeq = ballsData.balls.reduce(
    (max, ball) => Math.max(max, Number(ball.seq)),
    0,
  );

  const wsUrl = `ws://localhost:4001/ws?matchId=${MATCH_ID}&since=${latestSeq}&token=${encodeURIComponent(token)}`;

  const client1 = new WebSocket(wsUrl);
  const client2 = new WebSocket(wsUrl);

  try {
    await Promise.all([waitForOpen(client1), waitForOpen(client2)]);

    console.log("[TEST] Both WebSocket clients connected");

    // Start listening before sending the message.
    const client1Message = waitForChat(client1);
    const client2Message = waitForChat(client2);

    const response = await fetch(`${BASE_URL}/api/matches/${MATCH_ID}/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        text: "WebSocket broadcast test!",
      }),
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(JSON.stringify(result));
    }

    console.log("[TEST] REST chat message created");

    const [message1, message2] = await Promise.all([
      client1Message,
      client2Message,
    ]);

    console.log("[CLIENT 1] Received:", message1.text);
    console.log("[CLIENT 2] Received:", message2.text);

    if (
      message1.id === result.chatMessage.id &&
      message2.id === result.chatMessage.id
    ) {
      console.log("[SUCCESS] Both clients received the same message!");
    } else {
      throw new Error("Broadcast message IDs did not match");
    }
  } finally {
    client1.close();
    client2.close();
  }
}

main().catch((error) => {
  console.error("[FAILED]", error);
  process.exitCode = 1;
});
