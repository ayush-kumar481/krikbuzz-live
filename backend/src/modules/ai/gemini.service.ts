import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";

if (!apiKey) {
  console.warn("[GEMINI] API key is missing. AI features are unavailable.");
}

const ai = apiKey
  ? new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 90000,
        retryOptions: {
          attempts: 1,
        },
      },
    })
  : null;

interface GenerateTextOptions {
  prompt: string;
  systemInstruction?: string;
  maxOutputTokens?: number;
  temperature?: number;
}

export async function generateGeminiText({
  prompt,
  systemInstruction,
  maxOutputTokens = 150,
  temperature = 0.7,
}: GenerateTextOptions): Promise<string> {
  if (!ai) {
    throw new Error("Gemini API key is not configured.");
  }

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction,
      maxOutputTokens,
      temperature,
    },
  });

  const generatedText = response.text?.trim();

  if (!generatedText) {
    throw new Error("Gemini returned an empty response.");
  }

  return generatedText;
}
