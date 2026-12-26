import "dotenv/config";
import { generateGeminiText } from "../src/modules/ai/gemini.service.js";

async function main() {
  try {
    console.log("[TEST] Connecting to Gemini...");

    const response = await generateGeminiText({
      systemInstruction: "You are a professional cricket commentator.",
      prompt:
        "A batter hits a boundary on the first ball. Write one short cricket commentary sentence.",
      maxOutputTokens: 50,
      temperature: 0.7,
    });

    console.log("\n[GEMINI RESPONSE]");
    console.log(response);
    console.log("\n[GEMINI] Connection successful!");
  } catch (error) {
    console.error("[GEMINI ERROR]", error);
    process.exitCode = 1;
  }
}

main();
