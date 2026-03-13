/**
 * Shared server-side helpers for lead analysis.
 * Used by both /api/analyze and /api/analyze-batch.
 * Never import in client components.
 */

import { fetchLeadActivities, fetchInboxMessages } from "./lemlist";
import { buildLeadDetail } from "./lead-detail";
import { runSentimentAnalysis } from "./openai";
import { getCachedAnalysis, setCachedAnalysis } from "./analysis-cache";
import type { LeadAnalysisRecord, SentimentAnalysisResult } from "./types";

export const NO_REPLY_ANALYSIS: SentimentAnalysisResult = {
  score: null,
  label: "no_reply",
  reasoning: "No inbound reply available for analysis.",
  actionPlan: [
    "Review the latest outbound sequence step.",
    "Decide whether a follow-up is still appropriate.",
    "Consider checking for activity in other channels before reaching out again.",
  ],
};

/**
 * Fetch, normalize, and analyze a single lead by leadId.
 *
 * Cache behavior:
 *   - Cache key is derived from (leadId, latestInboundReplyText,
 *     latestInboundReplyAt, lastContactedAt) — see analysis-cache.ts.
 *   - No-reply results are also cached.
 *   - If a cache hit is found, the OpenAI call is skipped entirely.
 *   - result.cached reflects whether the result was served from cache.
 *
 * Throws on true failures (network errors, API errors).
 */
export async function getLeadAnalysisRecord(
  leadId: string
): Promise<LeadAnalysisRecord> {
  // 1. Fetch raw data — this always runs (we need leadDetail to form the key)
  const activities = await fetchLeadActivities(leadId);
  const contactId = activities.find((a) => a.contactId)?.contactId ?? "";
  const inboxMessages = contactId ? await fetchInboxMessages(contactId) : [];
  const leadDetail = buildLeadDetail(leadId, contactId, activities, inboxMessages);

  // 2. Check cache before doing any AI work
  const hit = getCachedAnalysis(leadDetail);
  if (hit) {
    return { leadId, leadDetail: hit.leadDetail, analysis: hit.analysis, cached: true };
  }

  // 3. Short-circuit: no inbound reply → use static analysis, still cache it
  if (
    leadDetail.state === "no_reply" ||
    leadDetail.state === "no_contact" ||
    !leadDetail.latestInboundReplyText
  ) {
    setCachedAnalysis(leadDetail, NO_REPLY_ANALYSIS);
    return { leadId, leadDetail, analysis: NO_REPLY_ANALYSIS, cached: false };
  }

  // 4. Run OpenAI sentiment analysis and cache the result
  const analysis = await runSentimentAnalysis(leadDetail);
  setCachedAnalysis(leadDetail, analysis);
  return { leadId, leadDetail, analysis, cached: false };
}
