// Prompt templates for OpenAI sentiment analysis

import type { LeadDetailResult } from "./types";

/**
 * Build the sentiment analysis prompt for a lead.
 * Only call this when latestInboundReplyText is present.
 * The no-reply case is handled upstream in the analyze route.
 */
export function buildSentimentPrompt(detail: LeadDetailResult): string {
  const { lead, latestInboundReplyText, fullThreadText } = detail;
  const company = lead.company ? ` at ${lead.company}` : "";

  return `You are a sales intelligence assistant. Analyze the sentiment of a sales prospect based on their latest inbound reply and conversation context.

LEAD: ${lead.fullName}${company}
EMAIL: ${lead.email ?? "unknown"}

LATEST INBOUND REPLY (primary signal):
${latestInboundReplyText ?? "(none)"}

FULL THREAD CONTEXT (supporting signal only):
${fullThreadText}

SCORING RUBRIC:
0 = strongly negative — hostile, explicit rejection, asks to stop all contact
1 = negative — clear disinterest or dismissal
2 = slightly negative — disengaged, low intent, non-committal brush-off
3 = neutral — ambiguous, informational reply, no clear buying signal
4 = positive — interested, engaged, open to a next step
5 = strongly positive — high intent, clear buying signal or explicit request to move forward

RULES:
- Evaluate ONLY the prospect's sentiment, not the rep's performance
- Base your score primarily on the latest inbound reply; use thread context only to support it
- Be conservative if the message is vague — when in doubt, score 3 (neutral)
- Do not invent facts or make assumptions beyond what the text shows
- reasoning must be 1–3 sentences, brief and concrete
- actionPlan must be exactly 3 concise, actionable items for the sales rep
- label must match score: 0–2 → "negative", 3 → "neutral", 4–5 → "positive"

Respond with valid JSON only — no markdown, no commentary:
{
  "score": <integer 0–5>,
  "label": "negative" | "neutral" | "positive",
  "reasoning": "<1–3 sentences>",
  "actionPlan": ["<action 1>", "<action 2>", "<action 3>"]
}`;
}
