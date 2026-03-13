/**
 * Client-side CSV generation and download utilities.
 * No dependencies — pure browser APIs only.
 */

import type { LeadAnalysisRecord, CompanyAnalysisSummary } from "./types";

// ---------------------------------------------------------------------------
// Primitive helpers
// ---------------------------------------------------------------------------

/** Wrap a cell value so it survives commas, quotes, and newlines. */
function cell(value: string | number | boolean | null | undefined): string {
  const s = value == null ? "" : String(value);
  // Escape double-quotes by doubling them, then wrap in quotes if needed
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function row(values: Array<string | number | boolean | null | undefined>): string {
  return values.map(cell).join(",");
}

function tsFilename(prefix: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `${prefix}_${stamp}.csv`;
}

export function downloadCsv(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Lead-level CSV
// ---------------------------------------------------------------------------

const LEAD_HEADERS = [
  "leadId",
  "fullName",
  "email",
  "companyName",
  "companyDomain",
  "campaignId",
  "campaignName",
  "state",
  "hasReplies",
  "latestInboundReplyAt",
  "lastContactedAt",
  "lastContactedRepresentative",
  "score",
  "label",
  "reasoning",
  "actionPlan1",
  "actionPlan2",
  "actionPlan3",
  "cached",
];

export function exportLeadResultsCsv(records: LeadAnalysisRecord[]): void {
  const lines: string[] = [row(LEAD_HEADERS)];

  for (const record of records) {
    const { lead } = record.leadDetail;
    const { analysis, leadDetail, cached } = record;
    lines.push(
      row([
        record.leadId,
        lead.fullName,
        lead.email ?? "",
        lead.company ?? "",
        lead.companyDomain ?? "",
        lead.campaignId ?? "",
        lead.campaignName ?? "",
        leadDetail.state,
        leadDetail.hasReplies,
        leadDetail.latestInboundReplyAt ?? "",
        leadDetail.lastContactedAt ?? "",
        leadDetail.lastContactedRepresentative ?? "",
        analysis.score ?? "",
        analysis.label,
        analysis.reasoning,
        analysis.actionPlan[0],
        analysis.actionPlan[1],
        analysis.actionPlan[2],
        cached ?? false,
      ])
    );
  }

  downloadCsv(tsFilename("lemlist_leads"), lines.join("\r\n"));
}

// ---------------------------------------------------------------------------
// Company-level CSV
// ---------------------------------------------------------------------------

const COMPANY_HEADERS = [
  "companyKey",
  "companyName",
  "companyDomain",
  "leadCount",
  "analyzedLeadCount",
  "noReplyCount",
  "averageScore",
  "sentimentLabel",
  "topAction1",
  "topAction2",
  "topAction3",
  "leadNames",
];

export function exportCompanySummariesCsv(summaries: CompanyAnalysisSummary[]): void {
  const lines: string[] = [row(COMPANY_HEADERS)];

  for (const s of summaries) {
    const leadNames = s.leads.map((r) => r.leadDetail.lead.fullName).join("; ");
    lines.push(
      row([
        s.companyKey,
        s.companyName,
        s.companyDomain ?? "",
        s.leadCount,
        s.analyzedLeadCount,
        s.noReplyCount,
        s.averageScore ?? "",
        s.sentimentLabel,
        s.topActionPlan[0],
        s.topActionPlan[1],
        s.topActionPlan[2],
        leadNames,
      ])
    );
  }

  downloadCsv(tsFilename("lemlist_companies"), lines.join("\r\n"));
}
