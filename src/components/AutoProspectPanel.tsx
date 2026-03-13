"use client";

import { useEffect, useState } from "react";
import type { ActionQueueItem, ProspectedLead } from "@/lib/types";

interface Props {
  item: ActionQueueItem;
  onClose: () => void;
}

type PanelState = "idle" | "loading" | "done" | "error";

function ScoreBadge({ score }: { score: number }) {
  const color =
    score >= 70
      ? "bg-[#edf9f3] text-[#00a87e] border-[#c8e8d8]"
      : score >= 40
      ? "bg-amber-50 text-amber-700 border-amber-200"
      : "bg-[#f4faf7] text-[#9dbdad] border-[#d5f0e3]";
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-bold ${color}`}>
      {score}
    </span>
  );
}

function ProspectRow({ p }: { p: ProspectedLead }) {
  return (
    <div className="rounded-xl border border-[#e4f0eb] bg-white p-3 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-[#0d1c2e]">{p.name}</p>
            <a
              href={p.apolloUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="View on Apollo"
              className="shrink-0 flex items-center gap-1 rounded-md bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-600 hover:bg-orange-100 transition-colors"
            >
              {/* Apollo logomark */}
              <svg className="h-3 w-3" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="12" cy="12" r="10"/>
                <circle cx="12" cy="12" r="4" fill="white"/>
              </svg>
              Apollo
            </a>
          </div>
          {p.title && (
            <p className="mt-0.5 text-xs text-[#4a6670]">{p.title}</p>
          )}
          {(p.company || p.companyDomain) && (
            <p className="mt-0.5 text-xs text-[#9dbdad]">
              {p.company ?? p.companyDomain}
            </p>
          )}
        </div>
        <div className="shrink-0 flex flex-col items-end gap-1">
          <ScoreBadge score={p.score} />
          {p.seniority && (
            <span className="text-xs text-[#9dbdad] capitalize">{p.seniority}</span>
          )}
        </div>
      </div>

      <p className="mt-1.5 text-xs text-[#6b8a7a]">{p.scoreReason}</p>

      {p.location && (
        <p className="mt-1 text-xs text-[#9dbdad]">{p.location}</p>
      )}
    </div>
  );
}

export function AutoProspectPanel({ item, onClose }: Props) {
  const [state, setState] = useState<PanelState>("idle");
  const [prospects, setProspects] = useState<ProspectedLead[]>([]);
  const [icpUsed, setIcpUsed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    setError(null);

    // subtitle format: "Company · email@domain.com"
    const subtitleParts = item.subtitle?.split(" · ") ?? [];
    const companyFromSubtitle = subtitleParts[0];

    const body = {
      leadName: item.title,
      company: companyFromSubtitle,
      companyDomain: item.companyDomain,
    };

    fetch("/api/auto-prospect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.error) {
          setError(data.error);
          setState("error");
        } else {
          setProspects(data.prospects ?? []);
          setIcpUsed(data.icpUsed ?? false);
          setState("done");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message ?? "Network error");
        setState("error");
      });

    return () => {
      cancelled = true;
    };
  }, [item]);

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-30 bg-black/20 backdrop-blur-[1px]"
        onClick={onClose}
      />

      {/* Panel */}
      <aside className="fixed right-0 top-0 z-40 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e4f0eb] px-5 py-4">
          <div>
            <h2 className="text-sm font-bold text-[#0d1c2e]">Auto Prospect</h2>
            <p className="mt-0.5 text-xs text-[#9dbdad] truncate max-w-[260px]">
              Similar contacts for <span className="text-[#4a6670]">{item.title}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9dbdad] hover:bg-[#f4faf7] hover:text-[#0d1c2e] transition-colors"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* ICP badge */}
        {state === "done" && (
          <div className="border-b border-[#e4f0eb] px-5 py-2">
            {icpUsed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#edf9f3] px-2.5 py-0.5 text-xs font-medium text-[#00a87e]">
                <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
                Scored against icp.txt
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#f4faf7] px-2.5 py-0.5 text-xs text-[#9dbdad]">
                No icp.txt — using default scoring
              </span>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {state === "loading" && (
            <div className="flex flex-col items-center justify-center py-16">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#e4f0eb] border-t-[#00c896]" />
              <p className="mt-3 text-xs text-[#9dbdad]">Searching Apollo…</p>
            </div>
          )}

          {state === "error" && (
            <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-600">
              <p className="font-semibold">Failed to fetch prospects</p>
              <p className="mt-1 text-xs">{error}</p>
            </div>
          )}

          {state === "done" && prospects.length === 0 && (
            <div className="py-12 text-center">
              <p className="text-sm font-semibold text-[#0d1c2e]">No prospects found</p>
              <p className="mt-1 text-xs text-[#9dbdad]">
                Apollo returned no matches for this company.
              </p>
            </div>
          )}

          {state === "done" && prospects.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs text-[#9dbdad]">
                Top {prospects.length} prospect{prospects.length !== 1 ? "s" : ""} · sorted by ICP score
              </p>
              {prospects.map((p) => (
                <ProspectRow key={p.id} p={p} />
              ))}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
