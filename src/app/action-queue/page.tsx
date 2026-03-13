"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ActionQueueCard } from "@/components/ActionQueueCard";
import { AutoProspectPanel } from "@/components/AutoProspectPanel";
import { getStoredQueueItems, saveStoredQueueItems } from "@/lib/action-queue";
import type { ActionQueueItem } from "@/lib/types";

type FilterStatus = "all" | "open" | "done" | "snoozed";
type FilterChip = "high" | "lead" | "company" | "auto";

const PRIORITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };
// Within a priority tier, suppress_from_campaign sorts last
const ACTION_ORDER: Partial<Record<string, number>> = { suppress_from_campaign: 99 };

function sortItems(items: ActionQueueItem[]): ActionQueueItem[] {
  return [...items].sort((a, b) => {
    const pa = PRIORITY_ORDER[a.priority] ?? 9;
    const pb = PRIORITY_ORDER[b.priority] ?? 9;
    if (pa !== pb) return pa - pb;
    const aa = ACTION_ORDER[a.action] ?? 0;
    const ab = ACTION_ORDER[b.action] ?? 0;
    if (aa !== ab) return aa - ab;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export default function ActionQueuePage() {
  const [items, setItems] = useState<ActionQueueItem[]>([]);
  const [filter, setFilter] = useState<FilterStatus>("open");
  const [chips, setChips] = useState<Set<FilterChip>>(new Set());
  const [prospectItem, setProspectItem] = useState<ActionQueueItem | null>(null);

  const reload = useCallback(() => {
    setItems(getStoredQueueItems());
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  function clearAll() {
    if (confirm("Clear all queue items? This cannot be undone.")) {
      saveStoredQueueItems([]);
      reload();
    }
  }

  function toggleChip(chip: FilterChip) {
    setChips((prev) => {
      const next = new Set(prev);
      next.has(chip) ? next.delete(chip) : next.add(chip);
      return next;
    });
  }

  const openItems    = sortItems(items.filter((i) => i.status === "open"));
  const doneItems    = sortItems(items.filter((i) => i.status === "done"));
  const snoozedItems = sortItems(items.filter((i) => i.status === "snoozed"));
  const allItems     = sortItems(items);

  const counts: Record<FilterStatus, number> = {
    all:     allItems.length,
    open:    openItems.length,
    done:    doneItems.length,
    snoozed: snoozedItems.length,
  };

  let byStatus =
    filter === "open"    ? openItems :
    filter === "done"    ? doneItems :
    filter === "snoozed" ? snoozedItems :
    allItems;

  // Apply secondary chips
  if (chips.size > 0) {
    byStatus = byStatus.filter((item) => {
      if (chips.has("high")    && item.priority !== "high")    return false;
      if (chips.has("lead")    && item.type !== "lead")         return false;
      if (chips.has("company") && item.type !== "company")      return false;
      if (chips.has("auto")    && item.source !== "automatic")  return false;
      return true;
    });
  }

  const visible = byStatus;
  const totalOpen = openItems.length;

  const CHIP_CONFIG: { id: FilterChip; label: string }[] = [
    { id: "high",    label: "High Priority" },
    { id: "auto",    label: "Auto-generated" },
    { id: "lead",    label: "Lead" },
    { id: "company", label: "Company" },
  ];

  return (
    <>
      {/* Navbar */}
      <nav className="sticky top-0 z-20 border-b border-[#c8e8d8]/60 bg-white/75 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          {/* Soda logo */}
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-0.5">
              <span className="text-xl font-black tracking-tight text-[#0d1c2e]">SODA</span>
              <div className="ml-0.5 flex flex-col gap-[3px]">
                <span className="block h-[7px] w-[7px] rounded-full bg-[#00c896]" />
                <span className="block h-[7px] w-[7px] rounded-full bg-[#00c896]" />
              </div>
            </div>
            <span className="hidden sm:block h-4 w-px bg-[#d5f0e3]" />
            <span className="hidden sm:block text-xs font-semibold uppercase tracking-widest text-[#9dbdad]">Sales Sentiment Tool</span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="text-sm font-medium text-[#6b8a7a] hover:text-[#0d1c2e] transition-colors"
            >
              ← Analysis
            </Link>
            <span className="h-4 w-px bg-[#d5f0e3]" />
            <span className="text-sm font-semibold text-[#0d1c2e]">
              Action Queue
              {totalOpen > 0 && (
                <span className="ml-1.5 rounded-full bg-[#00c896] px-1.5 py-0.5 text-xs text-white">
                  {totalOpen}
                </span>
              )}
            </span>
          </div>
        </div>
      </nav>

      <main className="px-4 py-12">
        <div className="mx-auto max-w-3xl space-y-6">

          {/* Header */}
          <header className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-[#0d1c2e]">Action Queue</h1>
              <p className="mt-2 text-sm text-[#4a6670]">
                Work through your leads — mark done, snooze, or remove items as you go.
              </p>
            </div>
            {items.length > 0 && (
              <button
                onClick={clearAll}
                className="mt-1 shrink-0 flex items-center gap-1.5 rounded-full border border-red-100 bg-white px-4 py-1.5 text-xs font-semibold text-red-400 transition-all hover:border-red-300 hover:bg-red-50 hover:text-red-600"
              >
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                Clear All
              </button>
            )}
          </header>

          {/* Status tabs */}
          <div className="flex gap-1 rounded-xl bg-[#f4faf7] p-1">
            {(["open", "done", "snoozed", "all"] as FilterStatus[]).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`flex-1 rounded-lg py-1.5 text-xs font-semibold capitalize transition-all ${
                  filter === f
                    ? "bg-white text-[#0d1c2e] shadow-sm"
                    : "text-[#6b8a7a] hover:text-[#0d1c2e]"
                }`}
              >
                {f}
                {counts[f] > 0 && (
                  <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs ${
                    filter === f
                      ? f === "open" ? "bg-[#edf9f3] text-[#00a87e]" : "bg-[#f4faf7] text-[#6b8a7a]"
                      : "bg-[#e8f5ee] text-[#6b8a7a]"
                  }`}>
                    {counts[f]}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Secondary filter chips */}
          <div className="flex flex-wrap gap-2">
            {CHIP_CONFIG.map(({ id, label }) => (
              <button
                key={id}
                onClick={() => toggleChip(id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                  chips.has(id)
                    ? "border-[#00c896] bg-[#edf9f3] text-[#007a5a]"
                    : "border-[#d5f0e3] bg-white text-[#6b8a7a] hover:border-[#00c896] hover:text-[#0d1c2e]"
                }`}
              >
                {chips.has(id) && (
                  <span className="mr-1 inline-block">✓</span>
                )}
                {label}
              </button>
            ))}
            {chips.size > 0 && (
              <button
                onClick={() => setChips(new Set())}
                className="rounded-full border border-transparent px-3 py-1 text-xs text-[#9dbdad] hover:text-[#0d1c2e] transition-colors"
              >
                Clear filters
              </button>
            )}
          </div>

          {/* Item list */}
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-[#c8e8d8] bg-white p-12 text-center shadow-sm">
              {filter === "open" && chips.size === 0 ? (
                <>
                  <div className="mb-3 flex justify-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#edf9f3]">
                      <svg className="h-6 w-6 text-[#00c896]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                          d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                      </svg>
                    </div>
                  </div>
                  <p className="text-sm font-semibold text-[#0d1c2e]">Queue is empty</p>
                  <p className="mt-1 text-xs text-[#6b8a7a]">
                    Analyze leads and click &ldquo;Add to Queue&rdquo; or &ldquo;Generate Action Queue&rdquo; to start building your list.
                  </p>
                  <Link
                    href="/"
                    className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#00c896] px-5 py-2 text-sm font-semibold text-white hover:bg-[#00a87e] transition-colors"
                  >
                    Go to Analysis
                  </Link>
                </>
              ) : (
                <p className="text-sm text-[#6b8a7a]">No matching items.</p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {visible.map((item) => (
                <ActionQueueCard
                  key={item.id}
                  item={item}
                  onUpdate={reload}
                  onAutoProspect={setProspectItem}
                />
              ))}
            </div>
          )}
        </div>
      </main>

      {prospectItem && (
        <AutoProspectPanel
          item={prospectItem}
          onClose={() => setProspectItem(null)}
        />
      )}
    </>
  );
}
