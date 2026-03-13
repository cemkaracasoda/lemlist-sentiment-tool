// OpenAI client — server-side only, never import in client components.

import type { LeadDetailResult, SentimentAnalysisResult, SentimentLabel } from "./types";
import { buildSentimentPrompt } from "./prompts";

const DEV = process.env.NODE_ENV === "development";

function getConfig() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set");
  const model = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
  return { apiKey, model };
}

function normalizeScore(raw: unknown): number | null {
  if (typeof raw !== "number") return null;
  const n = Math.round(raw);
  return n >= 0 && n <= 5 ? n : null;
}

function scoreToLabel(score: number | null): SentimentLabel {
  if (score === null) return "no_reply";
  if (score <= 2) return "negative";
  if (score === 3) return "neutral";
  return "positive";
}

function normalizeActionPlan(raw: unknown): [string, string, string] {
  if (
    Array.isArray(raw) &&
    raw.length === 3 &&
    raw.every((a) => typeof a === "string")
  ) {
    return raw as [string, string, string];
  }
  return [
    "Review the conversation history.",
    "Assess timing for the next outreach.",
    "Consult with your team if uncertain on next steps.",
  ];
}

/**
 * Call OpenAI to analyze the sentiment of a lead's inbound reply.
 * Caller must ensure latestInboundReplyText is present before calling this.
 * Never returns raw model output to the client.
 */
export async function runSentimentAnalysis(
  detail: LeadDetailResult
): Promise<SentimentAnalysisResult> {
  const { apiKey, model } = getConfig();
  const prompt = buildSentimentPrompt(detail);

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
      temperature: 0.2,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const body = await res.text();
    if (DEV) console.error(`[openai] ${res.status}: ${body}`);
    throw new Error(`OpenAI request failed (${res.status})`);
  }

  const data = await res.json();
  const raw = data.choices?.[0]?.message?.content ?? "{}";

  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(raw);
  } catch {
    if (DEV) console.error("[openai] Failed to parse model response:", raw);
    throw new Error("Model returned malformed JSON — analysis unavailable");
  }

  const score = normalizeScore(parsed.score);
  const label = scoreToLabel(score);
  const reasoning =
    typeof parsed.reasoning === "string" && parsed.reasoning.trim()
      ? parsed.reasoning.trim()
      : "No reasoning provided.";
  const actionPlan = normalizeActionPlan(parsed.actionPlan);

  return { score, label, reasoning, actionPlan };
}
