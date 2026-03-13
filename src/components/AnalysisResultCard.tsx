"use client";

import type { LeadAnalysisResult, SentimentLabel } from "@/lib/types";

interface Props {
  result: LeadAnalysisResult | null;
  loading: boolean;
  error: string | null;
  /** When false, omits the outer section wrapper and header. Use inside batch lists. */
  standalone?: boolean;
  /** When true, shows a "Cached" pill next to the lead name. */
  showCachedBadge?: boolean;
  /** Called when the user clicks "Add to Queue". Undefined = button not shown. */
  onAddToQueue?: () => void;
  /** When true, shows "In Queue" instead of "Add to Queue". */
  addedToQueue?: boolean;
}

// ── Score badge ────────────────────────────────────────────────────────────

export function scoreBadgeClass(score: number | null): string {
  if (score === null) return "bg-gray-100 text-gray-400";
  if (score <= 1)     return "bg-red-100 text-red-600";
  if (score === 2)    return "bg-orange-100 text-orange-600";
  if (score === 3)    return "bg-yellow-100 text-yellow-600";
  if (score === 4)    return "bg-[#edf9f3] text-[#00a87e]";
  return                     "bg-[#d5f0e3] text-[#007a5a]";
}

export function labelClass(label: string): string {
  switch (label) {
    case "positive": return "text-[#00a87e]";
    case "neutral":  return "text-yellow-600";
    case "negative": return "text-red-500";
    case "mixed":    return "text-purple-600";
    default:         return "text-[#9dbdad]";
  }
}

export function labelText(label: SentimentLabel | string): string {
  switch (label) {
    case "positive": return "Positive";
    case "neutral":  return "Neutral";
    case "negative": return "Negative";
    case "mixed":    return "Mixed";
    case "no_reply": return "No Reply";
    default:         return label;
  }
}

export function ScoreBadge({
  score,
  size = "lg",
}: {
  score: number | null;
  size?: "lg" | "sm";
}) {
  const dim = size === "lg" ? "h-16 w-16 text-2xl" : "h-10 w-10 text-base";
  return (
    <div className="flex flex-col items-center">
      <div
        className={`flex items-center justify-center rounded-full font-bold ${dim} ${scoreBadgeClass(score)}`}
      >
        {score ?? "—"}
      </div>
      {size === "lg" && <p className="mt-1 text-xs text-[#9dbdad]">out of 5</p>}
    </div>
  );
}

// ── Result card ────────────────────────────────────────────────────────────

export function AnalysisResultCard({
  result,
  loading,
  error,
  standalone = true,
  showCachedBadge = false,
  onAddToQueue,
  addedToQueue = false,
}: Props) {
  const body = (
    <>
      {loading && (
        <div className="flex items-center gap-2 py-2 text-sm text-[#6b8a7a]">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#d5f0e3] border-t-[#00c896]" />
          Analyzing lead…
        </div>
      )}
      {!loading && error && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-500">Error: {error}</p>
      )}
      {!loading && !error && !result && (
        <p className="text-sm text-[#6b8a7a]">
          Select leads and click Analyze to see results.
        </p>
      )}
      {!loading && !error && result && (
        <ResultBody
          result={result}
          showCachedBadge={showCachedBadge}
          onAddToQueue={onAddToQueue}
          addedToQueue={addedToQueue}
        />
      )}
    </>
  );

  if (!standalone) {
    return <div className="py-4 first:pt-0 last:pb-0">{body}</div>;
  }

  return (
    <section className="rounded-2xl border border-[#c8e8d8] bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0c3028] text-xs font-bold text-[#00c896]">
          3
        </div>
        <h2 className="text-sm font-semibold text-[#0d1c2e]">Analysis Result</h2>
      </div>
      {body}
    </section>
  );
}

export function ResultBody({
  result,
  showCachedBadge = false,
  onAddToQueue,
  addedToQueue = false,
}: {
  result: LeadAnalysisResult;
  showCachedBadge?: boolean;
  onAddToQueue?: () => void;
  addedToQueue?: boolean;
}) {
  const { leadDetail, analysis } = result;
  const { lead } = leadDetail;
  const isNoReply = analysis.label === "no_reply";

  return (
    <div className="space-y-5">
      {/* Lead identity */}
      <div>
        <div className="flex items-center gap-2">
          <p className="text-base font-semibold text-[#0d1c2e]">{lead.fullName}</p>
          {showCachedBadge && (
            <span className="rounded-full bg-[#f4faf7] px-2 py-0.5 text-xs font-medium text-[#6b8a7a]">
              Cached
            </span>
          )}
        </div>
        <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-[#6b8a7a]">
          {lead.company && <span>{lead.company}</span>}
          {lead.company && lead.email && <span>·</span>}
          {lead.email && <span>{lead.email}</span>}
        </div>
      </div>

      {/* Score + label + reasoning */}
      <div className="flex items-start gap-4">
        <ScoreBadge score={analysis.score} />
        <div className="flex-1 space-y-1">
          <p className={`text-sm font-semibold capitalize ${labelClass(analysis.label)}`}>
            {labelText(analysis.label)}
          </p>
          <p className="text-sm text-[#4a6670]">{analysis.reasoning}</p>
        </div>
      </div>

      {/* Meta */}
      {(leadDetail.lastContactedAt || leadDetail.lastContactedRepresentative) && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl bg-[#f7fcfa] p-3 text-xs">
          {leadDetail.lastContactedAt && (
            <>
              <dt className="text-[#9dbdad]">Last contacted</dt>
              <dd className="font-medium text-[#0d1c2e]">
                {new Date(leadDetail.lastContactedAt).toLocaleDateString()}
              </dd>
            </>
          )}
          {leadDetail.lastContactedRepresentative && (
            <>
              <dt className="text-[#9dbdad]">Rep</dt>
              <dd className="font-medium text-[#0d1c2e]">{leadDetail.lastContactedRepresentative}</dd>
            </>
          )}
        </dl>
      )}

      {/* Action plan */}
      {!isNoReply && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#9dbdad]">
            Action Plan
          </p>
          <ol className="space-y-2">
            {analysis.actionPlan.map((action, i) => (
              <li key={i} className="flex items-start gap-2.5 text-sm text-[#4a6670]">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#edf9f3] text-xs font-bold text-[#00a87e]">
                  {i + 1}
                </span>
                {action}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* No-reply suggested steps */}
      {isNoReply && (
        <div className="rounded-xl border border-yellow-100 bg-yellow-50 p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-yellow-600">
            Suggested Next Steps
          </p>
          <ol className="space-y-1.5 text-sm text-yellow-800">
            {analysis.actionPlan.map((action, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0 font-bold">{i + 1}.</span>
                {action}
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Add to Queue button */}
      {onAddToQueue && (
        <div className="flex">
          <button
            onClick={onAddToQueue}
            disabled={addedToQueue}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
              addedToQueue
                ? "bg-[#edf9f3] text-[#00a87e] cursor-default"
                : "border border-[#c8e8d8] bg-white text-[#0d1c2e] hover:border-[#00c896] hover:text-[#00a87e]"
            }`}
          >
            {addedToQueue ? (
              <>
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                In Queue
              </>
            ) : (
              <>
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                </svg>
                Add to Queue
              </>
            )}
          </button>
        </div>
      )}

      {/* Collapsible: latest inbound reply */}
      {leadDetail.latestInboundReplyText && (
        <details className="group">
          <summary className="cursor-pointer select-none text-xs font-semibold uppercase tracking-wide text-[#9dbdad] hover:text-[#0d1c2e]">
            Latest Reply
            {leadDetail.latestInboundReplyAt && (
              <span className="ml-2 font-normal normal-case text-[#b0c8bc]">
                {new Date(leadDetail.latestInboundReplyAt).toLocaleDateString()}
              </span>
            )}
          </summary>
          <p className="mt-2 whitespace-pre-wrap rounded-xl border border-[#e4f5ec] bg-[#f7fcfa] p-3 text-xs text-[#4a6670]">
            {leadDetail.latestInboundReplyText}
          </p>
        </details>
      )}

      {/* Collapsible: full thread */}
      {leadDetail.messages.length > 0 && (
        <details>
          <summary className="cursor-pointer select-none text-xs font-semibold uppercase tracking-wide text-[#9dbdad] hover:text-[#0d1c2e]">
            Thread ({leadDetail.messages.length} messages)
          </summary>
          <ul className="mt-2 space-y-1.5">
            {leadDetail.messages.map((m, i) => (
              <li key={i} className="flex items-start gap-2 text-xs">
                <span
                  className={`mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 font-semibold ${
                    m.direction === "inbound"
                      ? "bg-[#edf9f3] text-[#00a87e]"
                      : "bg-blue-50 text-blue-600"
                  }`}
                >
                  {m.direction === "inbound" ? "In" : "Out"}
                </span>
                <span className="text-[#9dbdad]">{m.createdAt.slice(0, 10)}</span>
                <span className="text-[#4a6670] line-clamp-2">{m.text}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
