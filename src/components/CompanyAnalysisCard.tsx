"use client";

import type { CompanyAnalysisSummary } from "@/lib/types";
import { labelClass, labelText, scoreBadgeClass } from "@/components/AnalysisResultCard";

interface Props {
  summary: CompanyAnalysisSummary;
}

function avgScoreDisplay(avg: number | null): string {
  if (avg === null) return "—";
  return avg % 1 === 0 ? String(avg) : avg.toFixed(1);
}

export function CompanyAnalysisCard({ summary }: Props) {
  const {
    companyName,
    companyDomain,
    leadCount,
    analyzedLeadCount,
    noReplyCount,
    averageScore,
    sentimentLabel,
    topActionPlan,
    leads,
  } = summary;

  const showDomain =
    companyDomain && companyDomain !== companyName.toLowerCase();

  return (
    <div className="rounded-xl border border-[#daf0e5] bg-white p-4 shadow-sm">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-[#0d1c2e]">{companyName}</p>
          {showDomain && (
            <p className="text-xs text-[#9dbdad]">{companyDomain}</p>
          )}
          <p className="mt-1 text-xs text-[#9dbdad]">
            {leadCount} lead{leadCount !== 1 ? "s" : ""}
            {analyzedLeadCount > 0 && ` · ${analyzedLeadCount} with replies`}
            {noReplyCount > 0 && ` · ${noReplyCount} no reply`}
          </p>
        </div>

        {/* Score + label */}
        <div className="flex shrink-0 flex-col items-center gap-0.5">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-full text-base font-bold ${scoreBadgeClass(averageScore)}`}
          >
            {avgScoreDisplay(averageScore)}
          </div>
          <span className={`text-xs font-semibold capitalize ${labelClass(sentimentLabel)}`}>
            {labelText(sentimentLabel)}
          </span>
        </div>
      </div>

      {/* Top action plan */}
      <div className="mt-3 rounded-xl bg-[#f7fcfa] p-3">
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#9dbdad]">
          Action Plan
        </p>
        <ol className="space-y-1">
          {topActionPlan.map((action, i) => (
            <li key={i} className="flex items-start gap-2 text-xs text-[#4a6670]">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#edf9f3] text-xs font-bold text-[#00a87e]">
                {i + 1}
              </span>
              {action}
            </li>
          ))}
        </ol>
      </div>

      {/* Expandable lead list */}
      <details className="mt-3">
        <summary className="cursor-pointer select-none text-xs font-semibold uppercase tracking-wide text-[#9dbdad] hover:text-[#0d1c2e]">
          {leads.length} lead{leads.length !== 1 ? "s" : ""}
        </summary>
        <ul className="mt-2 space-y-1">
          {leads.map((record) => {
            const { lead } = record.leadDetail;
            const { score, label } = record.analysis;
            return (
              <li
                key={record.leadId}
                className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-[#f7fcfa]"
              >
                <div className="min-w-0">
                  <span className="truncate font-medium text-[#0d1c2e]">{lead.fullName}</span>
                  {lead.email && (
                    <span className="ml-1.5 text-[#9dbdad]">{lead.email}</span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${scoreBadgeClass(score)}`}
                  >
                    {score ?? "—"}
                  </span>
                  <span className={`font-medium capitalize ${labelClass(label)}`}>
                    {labelText(label)}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </details>
    </div>
  );
}
