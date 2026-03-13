"use client";

import type { ActionQueueItem, QueuePriority } from "@/lib/types";
import { scoreBadgeClass, labelClass, labelText } from "@/components/AnalysisResultCard";
import { updateQueueItemStatus, removeQueueItem } from "@/lib/action-queue";

interface Props {
  item: ActionQueueItem;
  onUpdate: () => void; // called after any mutation so parent can re-render
  onAutoProspect?: (item: ActionQueueItem) => void;
}

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------

export function actionLabel(action: ActionQueueItem["action"]): string {
  const map: Record<ActionQueueItem["action"], string> = {
    reply_now: "Reply Now",
    send_breakup_email: "Send Break-up",
    book_meeting: "Book Meeting",
    nurture_later: "Nurture Later",
    hand_off_to_ae: "Hand Off to AE",
    suppress_from_campaign: "Suppress",
    research_before_follow_up: "Research First",
  };
  return map[action] ?? action;
}

function priorityBorderClass(p: QueuePriority): string {
  switch (p) {
    case "high":   return "border-l-red-400";
    case "medium": return "border-l-amber-400";
    case "low":    return "border-l-[#00c896]";
  }
}

function priorityPillClass(p: QueuePriority): string {
  switch (p) {
    case "high":   return "bg-red-50 text-red-600 border border-red-100";
    case "medium": return "bg-amber-50 text-amber-600 border border-amber-100";
    case "low":    return "bg-[#edf9f3] text-[#00a87e] border border-[#c8e8d8]";
  }
}

function priorityLabel(p: QueuePriority): string {
  return p.charAt(0).toUpperCase() + p.slice(1);
}

function actionPillClass(action: ActionQueueItem["action"]): string {
  switch (action) {
    case "reply_now":      return "bg-[#edf9f3] text-[#007a5a]";
    case "book_meeting":   return "bg-blue-50 text-blue-700";
    case "send_breakup_email":
    case "suppress_from_campaign": return "bg-red-50 text-red-600";
    case "hand_off_to_ae": return "bg-purple-50 text-purple-700";
    default:               return "bg-[#f4faf7] text-[#6b8a7a]";
  }
}

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

export function ActionQueueCard({ item, onUpdate, onAutoProspect }: Props) {
  const isDone = item.status === "done";
  const isSnoozed = item.status === "snoozed";
  const isInactive = isDone || isSnoozed;

  function markDone() {
    updateQueueItemStatus(item.id, "done");
    onUpdate();
  }

  function snooze() {
    updateQueueItemStatus(item.id, "snoozed");
    onUpdate();
  }

  function reopen() {
    updateQueueItemStatus(item.id, "open");
    onUpdate();
  }

  function remove() {
    removeQueueItem(item.id);
    onUpdate();
  }

  return (
    <div
      className={`rounded-xl border-l-4 border border-[#e4f0eb] bg-white shadow-sm transition-opacity ${
        priorityBorderClass(item.priority)
      } ${isInactive ? "opacity-60" : ""}`}
    >
      <div className="p-4">
        {/* Top row: title + badges */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className={`text-sm font-semibold ${isDone ? "line-through text-[#9dbdad]" : "text-[#0d1c2e]"}`}>
                {item.title}
              </p>
              {item.score !== undefined && item.score !== null && (
                <span className={`flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold ${scoreBadgeClass(item.score)}`}>
                  {item.score}
                </span>
              )}
              {item.sentimentLabel && (
                <span className={`text-xs font-medium capitalize ${labelClass(item.sentimentLabel)}`}>
                  {labelText(item.sentimentLabel)}
                </span>
              )}
            </div>
            {item.subtitle && (
              <p className="mt-0.5 truncate text-xs text-[#9dbdad]">{item.subtitle}</p>
            )}
          </div>

          {/* Priority + action badges */}
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${priorityPillClass(item.priority)}`}>
              {priorityLabel(item.priority)}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${actionPillClass(item.action)}`}>
              {actionLabel(item.action)}
            </span>
          </div>
        </div>

        {/* Reason */}
        <p className="mt-2 text-xs text-[#4a6670]">{item.reason}</p>

        {/* Meta row */}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#9dbdad]">
          {item.daysSinceLastContact !== null && item.daysSinceLastContact !== undefined && (
            <span>
              {item.daysSinceLastContact === 0
                ? "Contacted today"
                : `${item.daysSinceLastContact}d since last contact`}
            </span>
          )}
          {item.type === "company" && (
            <span className="rounded bg-purple-50 px-1.5 py-0.5 text-purple-600 font-medium">Company</span>
          )}
          {item.source === "automatic" && (
            <span className="rounded bg-[#edf9f3] px-1.5 py-0.5 text-[#00a87e] font-medium">Auto</span>
          )}
          {item.source === "manual" && (
            <span className="rounded bg-[#f4faf7] px-1.5 py-0.5 text-[#9dbdad]">Manual</span>
          )}
          {isSnoozed && (
            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-500">Snoozed</span>
          )}
          {isDone && (
            <span className="rounded bg-[#edf9f3] px-1.5 py-0.5 text-[#00a87e]">Done</span>
          )}
        </div>

        {/* Action buttons */}
        <div className="mt-3 flex items-center gap-2 border-t border-[#f0f8f4] pt-3">
          {item.status === "open" && (
            <>
              <button
                onClick={markDone}
                className="flex items-center gap-1 rounded-lg bg-[#edf9f3] px-3 py-1.5 text-xs font-semibold text-[#00a87e] hover:bg-[#d5f0e3] transition-colors"
              >
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                Done
              </button>
              <button
                onClick={snooze}
                className="flex items-center gap-1 rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-600 hover:bg-amber-100 transition-colors"
              >
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Snooze
              </button>
            </>
          )}
          {isInactive && (
            <button
              onClick={reopen}
              className="flex items-center gap-1 rounded-lg bg-[#f4faf7] px-3 py-1.5 text-xs font-semibold text-[#6b8a7a] hover:bg-[#e4f0eb] transition-colors"
            >
              <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              Re-open
            </button>
          )}
          {item.type === "lead" && onAutoProspect && item.status === "open" && (
            <button
              onClick={() => onAutoProspect(item)}
              className="flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-100 transition-colors"
            >
              <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              Auto Prospect
            </button>
          )}
          <button
            onClick={remove}
            className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-[#9dbdad] hover:bg-red-50 hover:text-red-400 transition-colors"
          >
            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}
