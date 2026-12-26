const blockedTerms = (process.env.CHAT_BLOCKED_TERMS ?? "")
  .split(",")
  .map((term) => term.trim().toLowerCase())
  .filter(Boolean);

const threatPatterns = [
  /\b(i will|i'll|im going to|i am going to)\s+(kill|hurt|attack)\s+you\b/i,
  /\b(go kill yourself|kill yourself)\b/i,
];

export function moderateMessage(text: string): {
  allowed: boolean;
  reason?: string;
} {
  const normalized = text.toLowerCase();

  if (blockedTerms.some((term) => normalized.includes(term))) {
    return {
      allowed: false,
      reason: "Message contains prohibited language",
    };
  }

  if (threatPatterns.some((pattern) => pattern.test(normalized))) {
    return {
      allowed: false,
      reason: "Threatening messages are not allowed",
    };
  }

  return { allowed: true };
}
