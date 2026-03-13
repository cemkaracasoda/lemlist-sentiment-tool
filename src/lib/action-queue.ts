/**
 * Client-side action queue store backed by localStorage.
 * All helpers are safe to call in browser-only contexts.
 * Do not import this module in server components or API routes.
 */

import type {
  ActionQueueItem,
  CompanyAnalysisSummary,
  LeadAnalysisRecord,
  QueueAction,
  QueuePriority,
} from "./types";

const LS_KEY = "lemlistSentiment.actionQueue";

// ---------------------------------------------------------------------------
// Persistence helpers
// ---------------------------------------------------------------------------

export function getStoredQueueItems(): ActionQueueItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? (JSON.parse(raw) as ActionQueueItem[]) : [];
  } catch {
    return [];
  }
}

export function saveStoredQueueItems(items: ActionQueueItem[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(items));
  } catch {
    // Quota exceeded — silently ignore
  }
}

// ---------------------------------------------------------------------------
// Queue item factory
// ---------------------------------------------------------------------------

function defaultActionAndPriority(
  score: number | null,
  label: string
): { action: QueueAction; priority: QueuePriority } {
  if (label === "no_reply") return { action: "nurture_later", priority: "low" };
  if (score !== null && score >= 4) return { action: "reply_now", priority: "high" };
  if (score !== null && score === 3) return { action: "research_before_follow_up", priority: "medium" };
  return { action: "suppress_from_campaign", priority: "medium" };
}

function defaultReason(label: string): string {
  switch (label) {
    case "positive": return "Positive reply detected; follow-up may close the deal.";
    case "neutral":  return "Neutral reply may need clarification before next step.";
    case "negative": return "Negative reply suggests suppression or graceful closure.";
    default:         return "No reply detected; consider next-touch timing.";
  }
}

/** Build a queue item from a batch analysis record. Does not persist it. */
export function queueItemFromRecord(record: LeadAnalysisRecord): ActionQueueItem {
  const { lead } = record.leadDetail;
  const { score, label } = record.analysis;
  const { action, priority } = defaultActionAndPriority(score, label);

  const daysSinceLastContact = record.leadDetail.lastContactedAt
    ? Math.floor(
        (Date.now() - new Date(record.leadDetail.lastContactedAt).getTime()) /
          (1000 * 60 * 60 * 24)
      )
    : null;

  const subtitle = [lead.company, lead.email].filter(Boolean).join(" · ") || undefined;

  return {
    id: `${record.leadId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    type: "lead",
    leadId: record.leadId,
    title: lead.fullName,
    subtitle,
    companyDomain: lead.companyDomain,
    priority,
    action,
    reason: defaultReason(label),
    sentimentLabel: label,
    score,
    lastContactedAt: record.leadDetail.lastContactedAt,
    daysSinceLastContact,
    createdAt: new Date().toISOString(),
    source: "manual",
    status: "open",
  };
}

// ---------------------------------------------------------------------------
// Automatic queue generation (Step 8B)
// ---------------------------------------------------------------------------

function daysSince(isoDate: string): number {
  return Math.floor(
    (Date.now() - new Date(isoDate).getTime()) / (1000 * 60 * 60 * 24)
  );
}

/**
 * Build automatic queue items from a set of lead analysis records.
 *
 * Rules (applied per-lead):
 *   A. Positive (score ≥ 4)  + daysSince ≥ threshold → reply_now, high
 *   B. Neutral  (score = 3)  (always)                → research_before_follow_up, medium
 *   C. Negative (score ≤ 2)  (always)                → suppress_from_campaign, medium
 *   D. no_reply              + daysSince ≥ threshold → nurture_later, medium
 */
export function buildLeadQueueItems(
  records: LeadAnalysisRecord[],
  followUpThresholdDays: number
): ActionQueueItem[] {
  const items: ActionQueueItem[] = [];
  const now = Date.now();

  for (const record of records) {
    const { score, label } = record.analysis;
    const { lead } = record.leadDetail;
    const lastContactedAt = record.leadDetail.lastContactedAt;

    const days = lastContactedAt ? daysSince(lastContactedAt) : null;
    const subtitle = [lead.company, lead.email].filter(Boolean).join(" · ") || undefined;

    let action: QueueAction | null = null;
    let priority: QueuePriority = "medium";
    let reason = "";

    if (label === "positive" && score !== null && score >= 4) {
      if (days === null || days >= followUpThresholdDays) {
        action = "reply_now";
        priority = "high";
        reason = `Score ${score}/5 — positive reply. ${days !== null ? `${days}d since last contact.` : "Contact date unknown."} Follow up now to advance the deal.`;
      }
    } else if (label === "neutral" && score === 3) {
      action = "research_before_follow_up";
      priority = "medium";
      reason = `Score 3/5 — neutral reply. Research their situation before next touch to tailor messaging.`;
    } else if (label === "negative" && score !== null && score <= 2) {
      action = "suppress_from_campaign";
      priority = "medium";
      reason = `Score ${score}/5 — negative reply. Consider suppressing from active campaigns or sending a break-up email.`;
    } else if (label === "no_reply") {
      if (days === null || days >= followUpThresholdDays) {
        action = "nurture_later";
        priority = "low";
        reason = `No reply detected. ${days !== null ? `${days}d since last contact.` : "Contact date unknown."} Try a different approach or channel.`;
      }
    }

    if (!action) continue;

    items.push({
      id: `auto_lead_${record.leadId}_${now.toString(36)}`,
      type: "lead",
      leadId: record.leadId,
      title: lead.fullName,
      subtitle,
      companyDomain: record.leadDetail.lead.companyDomain,
      priority,
      action,
      reason,
      sentimentLabel: label,
      score,
      lastContactedAt: lastContactedAt,
      daysSinceLastContact: days,
      createdAt: new Date(now).toISOString(),
      source: "automatic",
      status: "open",
    });
  }

  return items;
}

/**
 * Build automatic queue items from company-level summaries.
 *
 * Rule: 2+ positive leads OR (1+ positive AND 1+ neutral) → hand_off_to_ae, high
 */
export function buildCompanyQueueItems(
  summaries: CompanyAnalysisSummary[]
): ActionQueueItem[] {
  const items: ActionQueueItem[] = [];
  const now = Date.now();

  for (const summary of summaries) {
    const positiveCount = summary.leads.filter(
      (r) => r.analysis.label === "positive"
    ).length;
    const neutralCount = summary.leads.filter(
      (r) => r.analysis.label === "neutral"
    ).length;

    const qualifies =
      positiveCount >= 2 || (positiveCount >= 1 && neutralCount >= 1);

    if (!qualifies) continue;

    const engagedLeadNames = summary.leads
      .filter(
        (r) =>
          r.analysis.label === "positive" || r.analysis.label === "neutral"
      )
      .map((r) => r.leadDetail.lead.fullName)
      .join(", ");

    const reason =
      `${positiveCount} positive + ${neutralCount} neutral lead${positiveCount + neutralCount > 1 ? "s" : ""} at ${summary.companyName}. ` +
      `Consider handing off to AE. Engaged: ${engagedLeadNames}.`;

    items.push({
      id: `auto_company_${summary.companyKey}_${now.toString(36)}`,
      type: "company",
      companyKey: summary.companyKey,
      companyName: summary.companyName,
      companyDomain: summary.companyDomain,
      title: summary.companyName,
      subtitle: `${summary.leadCount} lead${summary.leadCount !== 1 ? "s" : ""}${summary.companyDomain ? ` · ${summary.companyDomain}` : ""}`,
      priority: "high",
      action: "hand_off_to_ae",
      reason,
      sentimentLabel: summary.sentimentLabel,
      score: summary.averageScore !== null ? Math.round(summary.averageScore) : undefined,
      createdAt: new Date(now).toISOString(),
      source: "automatic",
      status: "open",
    });
  }

  return items;
}

/**
 * Combined entry point: build all automatic queue items from a batch run.
 * Does NOT persist — call addQueueItems() with the result to save.
 */
export function buildAutomaticQueueItems({
  leadResults,
  companySummaries,
  followUpThresholdDays = 3,
}: {
  leadResults: LeadAnalysisRecord[];
  companySummaries: CompanyAnalysisSummary[];
  followUpThresholdDays?: number;
}): ActionQueueItem[] {
  return [
    ...buildLeadQueueItems(leadResults, followUpThresholdDays),
    ...buildCompanyQueueItems(companySummaries),
  ];
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

/**
 * Duplicate key for an item — handles both lead and company items.
 */
function duplicateKey(item: ActionQueueItem): string {
  if (item.type === "company" && item.companyKey) {
    return `company::${item.companyKey}::${item.action}`;
  }
  return `lead::${item.leadId ?? item.id}::${item.action}`;
}

/**
 * Add a single item. Returns true if added, false if a duplicate was skipped.
 * Duplicate = an open item with the same (leadId|companyKey) AND same action.
 */
export function addQueueItem(item: ActionQueueItem): boolean {
  const current = getStoredQueueItems();
  const key = duplicateKey(item);
  const isDuplicate = current.some(
    (e) => e.status === "open" && duplicateKey(e) === key
  );
  if (isDuplicate) return false;
  saveStoredQueueItems([...current, item]);
  return true;
}

/**
 * Add multiple items at once. Returns counts of added vs skipped duplicates.
 */
export function addQueueItems(
  items: ActionQueueItem[]
): { added: number; skipped: number } {
  const current = getStoredQueueItems();
  const openKeys = new Set(
    current.filter((e) => e.status === "open").map(duplicateKey)
  );
  const toAdd = items.filter((item) => !openKeys.has(duplicateKey(item)));
  saveStoredQueueItems([...current, ...toAdd]);
  return { added: toAdd.length, skipped: items.length - toAdd.length };
}

export function updateQueueItemStatus(
  id: string,
  status: ActionQueueItem["status"]
): void {
  saveStoredQueueItems(
    getStoredQueueItems().map((item) => (item.id === id ? { ...item, status } : item))
  );
}

export function removeQueueItem(id: string): void {
  saveStoredQueueItems(getStoredQueueItems().filter((item) => item.id !== id));
}
