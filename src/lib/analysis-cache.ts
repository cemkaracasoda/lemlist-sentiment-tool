/**
 * Server-side in-memory cache for sentiment analysis results.
 *
 * Cache key is a SHA-256 digest of the stable analysis inputs:
 *   leadId + latestInboundReplyText + latestInboundReplyAt + lastContactedAt
 *
 * The cache lives for the lifetime of the Node.js process (i.e. until the
 * dev server restarts). This is intentional for the MVP — no persistence,
 * no TTL, but it eliminates redundant OpenAI calls within a session.
 */

import { createHash } from "crypto";
import type { LeadDetailResult, SentimentAnalysisResult, CachedAnalysisEntry } from "./types";

// Module-level singleton — shared across all requests in the same process
const cache = new Map<string, CachedAnalysisEntry>();

/**
 * Build a deterministic cache key from the stable inputs that determine
 * whether the analysis result is still valid for a given lead.
 */
export function buildAnalysisCacheKey(leadDetail: LeadDetailResult): string {
  const payload = JSON.stringify({
    leadId: leadDetail.lead.id,
    replyText: leadDetail.latestInboundReplyText ?? null,
    replyAt: leadDetail.latestInboundReplyAt ?? null,
    contactedAt: leadDetail.lastContactedAt ?? null,
  });
  return createHash("sha256").update(payload).digest("hex").slice(0, 32);
}

export function getCachedAnalysis(
  leadDetail: LeadDetailResult
): CachedAnalysisEntry | undefined {
  const key = buildAnalysisCacheKey(leadDetail);
  return cache.get(key);
}

export function setCachedAnalysis(
  leadDetail: LeadDetailResult,
  analysis: SentimentAnalysisResult
): CachedAnalysisEntry {
  const key = buildAnalysisCacheKey(leadDetail);
  const entry: CachedAnalysisEntry = {
    key,
    createdAt: new Date().toISOString(),
    leadDetail,
    analysis,
  };
  cache.set(key, entry);
  return entry;
}

/** Exposed only for diagnostics — do not send to client. */
export function getCacheSize(): number {
  return cache.size;
}
