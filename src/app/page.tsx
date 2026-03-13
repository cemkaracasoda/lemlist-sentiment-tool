"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CampaignSelector } from "@/components/CampaignSelector";
import { LeadSelector } from "@/components/LeadSelector";
import { AnalysisResultCard } from "@/components/AnalysisResultCard";
import { CompanyAnalysisCard } from "@/components/CompanyAnalysisCard";
import { exportLeadResultsCsv, exportCompanySummariesCsv } from "@/lib/csv";
import {
  addQueueItem,
  addQueueItems,
  buildAutomaticQueueItems,
  getStoredQueueItems,
  queueItemFromRecord,
} from "@/lib/action-queue";
import type {
  Campaign,
  CompanyAnalysisSummary,
  CompanySentimentLabel,
  Lead,
  LeadAnalysisRecord,
} from "@/lib/types";

// ---------------------------------------------------------------------------
// localStorage keys
// ---------------------------------------------------------------------------

const LS_LEAD_RESULTS = "lemlistSentiment.latestLeadResults";

function loadFromStorage<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function saveToStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

// ---------------------------------------------------------------------------
// Company summary derivation
// ---------------------------------------------------------------------------

function emailDomain(email?: string): string | undefined {
  if (!email) return undefined;
  const at = email.indexOf("@");
  return at >= 0 ? email.slice(at + 1).toLowerCase() : undefined;
}

function deriveCompanySummaries(records: LeadAnalysisRecord[]): CompanyAnalysisSummary[] {
  const groups = new Map<string, LeadAnalysisRecord[]>();

  for (const record of records) {
    const { lead } = record.leadDetail;
    const domain = emailDomain(lead.email);
    const key = domain ?? (lead.company ? lead.company.toLowerCase() : "unknown-company");
    const existing = groups.get(key);
    if (existing) existing.push(record);
    else groups.set(key, [record]);
  }

  const summaries: CompanyAnalysisSummary[] = [];

  for (const [key, groupRecords] of groups) {
    const first = groupRecords[0];
    const { lead } = first.leadDetail;
    const domain = emailDomain(lead.email);
    const companyName = lead.company ? lead.company : domain ? domain : "Unknown Company";

    const scores = groupRecords
      .map((r) => r.analysis.score)
      .filter((s): s is number => s !== null);

    const analyzedLeadCount = scores.length;
    const noReplyCount = groupRecords.length - analyzedLeadCount;
    const averageScore =
      scores.length > 0
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
        : null;

    let sentimentLabel: CompanySentimentLabel;
    if (averageScore === null) sentimentLabel = "no_reply";
    else if (scores.some((s) => s >= 4) && scores.some((s) => s <= 2)) sentimentLabel = "mixed";
    else if (averageScore >= 4) sentimentLabel = "positive";
    else if (averageScore <= 2) sentimentLabel = "negative";
    else sentimentLabel = "neutral";

    const bestRecord =
      scores.length > 0
        ? groupRecords.reduce((best, r) => {
            if (r.analysis.score === null) return best;
            if (best.analysis.score === null) return r;
            return r.analysis.score > best.analysis.score ? r : best;
          })
        : first;

    summaries.push({
      companyKey: key,
      companyName,
      companyDomain: domain,
      leadCount: groupRecords.length,
      analyzedLeadCount,
      noReplyCount,
      averageScore,
      sentimentLabel,
      topActionPlan: bestRecord.analysis.actionPlan,
      leads: groupRecords,
    });
  }

  summaries.sort((a, b) => {
    if (a.averageScore === null && b.averageScore === null) return 0;
    if (a.averageScore === null) return 1;
    if (b.averageScore === null) return -1;
    return b.averageScore - a.averageScore;
  });

  return summaries;
}

// ---------------------------------------------------------------------------
// Export button with transient success feedback
// ---------------------------------------------------------------------------

function ExportButton({ label, onClick }: { label: string; onClick: () => void }) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handleClick() {
    onClick();
    setDone(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 2500);
  }

  return (
    <button
      onClick={handleClick}
      className="flex items-center gap-1.5 rounded-full border border-[#c8e8d8] bg-white px-4 py-1.5 text-xs font-semibold text-[#0d1c2e] shadow-sm transition-all hover:border-[#00c896] hover:text-[#00a87e]"
    >
      {done ? (
        <>
          <svg className="h-3.5 w-3.5 text-[#00c896]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
          </svg>
          Downloaded!
        </>
      ) : (
        <>
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          {label}
        </>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Results section
// ---------------------------------------------------------------------------

interface ResultsSectionProps {
  results: LeadAnalysisRecord[];
  errors: Array<{ leadId: string; message: string }>;
  leads: Lead[];
  isRestored: boolean;
}

function ResultsSection({ results, errors, leads, isRestored }: ResultsSectionProps) {
  const [tab, setTab] = useState<"leads" | "companies" | "previous">("leads");

  // visibleResults = what's shown in the current Leads/Companies tabs.
  // When Generate Queue fires, these are archived to previousResults and cleared.
  const [visibleResults, setVisibleResults] = useState<LeadAnalysisRecord[]>(results);
  const [previousResults, setPreviousResults] = useState<LeadAnalysisRecord[]>([]);

  // Sync when a new analysis batch arrives from the parent
  useEffect(() => {
    setVisibleResults(results);
    setTab("leads");
    setPrevSubTab("leads");
  }, [results]);

  // Track which leads have been added to queue this session
  const [queuedLeadIds, setQueuedLeadIds] = useState<Set<string>>(() => {
    const stored = getStoredQueueItems();
    return new Set(
      stored
        .filter((i) => i.status === "open" && i.leadId)
        .map((i) => i.leadId as string)
    );
  });

  const [addAllFeedback, setAddAllFeedback] = useState<string | null>(null);
  const addAllTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [generateThreshold, setGenerateThreshold] = useState(3);
  const [generateFeedback, setGenerateFeedback] = useState<string | null>(null);
  const generateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const companySummaries = useMemo(() => deriveCompanySummaries(visibleResults), [visibleResults]);
  const prevCompanySummaries = useMemo(() => deriveCompanySummaries(previousResults), [previousResults]);
  const leadNameMap = useMemo(() => new Map(leads.map((l) => [l.id, l.fullName])), [leads]);
  const cachedCount = visibleResults.filter((r) => r.cached).length;

  function handleAddOne(record: LeadAnalysisRecord) {
    const item = queueItemFromRecord(record);
    const added = addQueueItem(item);
    if (added) {
      setQueuedLeadIds((prev) => new Set([...prev, record.leadId]));
    }
  }

  function handleAddAll() {
    const items = visibleResults.map(queueItemFromRecord);
    const { added, skipped } = addQueueItems(items);
    if (added > 0) {
      setQueuedLeadIds((prev) => {
        const next = new Set(prev);
        visibleResults.forEach((r) => next.add(r.leadId));
        return next;
      });
    }
    const msg =
      skipped > 0
        ? `Added ${added} item${added !== 1 ? "s" : ""}, skipped ${skipped} duplicate${skipped !== 1 ? "s" : ""}`
        : `Added ${added} item${added !== 1 ? "s" : ""} to queue`;
    setAddAllFeedback(msg);
    if (addAllTimer.current) clearTimeout(addAllTimer.current);
    addAllTimer.current = setTimeout(() => setAddAllFeedback(null), 3000);
  }

  function handleGenerate() {
    const items = buildAutomaticQueueItems({
      leadResults: visibleResults,
      companySummaries,
      followUpThresholdDays: generateThreshold,
    });
    const { added, skipped } = addQueueItems(items);
    // Archive current results → Previous Results tab, clear the active list
    setPreviousResults(visibleResults);
    setVisibleResults([]);
    setTab("previous");
    const msg =
      added === 0
        ? `No new items — all ${skipped} matched existing queue entries`
        : skipped > 0
          ? `Generated ${added} item${added !== 1 ? "s" : ""}, skipped ${skipped} duplicate${skipped !== 1 ? "s" : ""}`
          : `Generated ${added} item${added !== 1 ? "s" : ""} added to queue`;
    setGenerateFeedback(msg);
    if (generateTimer.current) clearTimeout(generateTimer.current);
    generateTimer.current = setTimeout(() => setGenerateFeedback(null), 4000);
  }

  const showPreviousTab = previousResults.length > 0;
  const [prevSubTab, setPrevSubTab] = useState<"leads" | "companies">("leads");

  return (
    <div className="rounded-2xl border border-[#c8e8d8] bg-white shadow-sm overflow-hidden">
      {/* Tab bar */}
      <div className="flex items-center gap-1 border-b border-[#e4f5ec] bg-[#f7fcfa] px-5 pt-4 pb-0">
        <button
          onClick={() => setTab("leads")}
          className={`pb-3 px-4 text-sm font-medium transition-colors border-b-2 ${
            tab === "leads"
              ? "border-[#00c896] text-[#00a87e]"
              : "border-transparent text-[#6b8a7a] hover:text-[#0d1c2e]"
          }`}
        >
          Lead Results ({visibleResults.length})
        </button>
        <button
          onClick={() => setTab("companies")}
          className={`pb-3 px-4 text-sm font-medium transition-colors border-b-2 ${
            tab === "companies"
              ? "border-[#00c896] text-[#00a87e]"
              : "border-transparent text-[#6b8a7a] hover:text-[#0d1c2e]"
          }`}
        >
          Company Summaries ({companySummaries.length})
        </button>
        {showPreviousTab && (
          <button
            onClick={() => setTab("previous")}
            className={`pb-3 px-4 text-sm font-medium transition-colors border-b-2 ${
              tab === "previous"
                ? "border-[#00c896] text-[#00a87e]"
                : "border-transparent text-[#6b8a7a] hover:text-[#0d1c2e]"
            }`}
          >
            Previous Results ({previousResults.length})
          </button>
        )}

        {/* Right-side metadata + actions */}
        <div className="ml-auto flex items-center gap-2 pb-3">
          {isRestored && (
            <span className="rounded-full bg-[#edf9f3] px-2.5 py-0.5 text-xs font-semibold text-[#00a87e]">
              Restored
            </span>
          )}
          {cachedCount > 0 && (
            <span className="rounded-full bg-[#f4faf7] px-2.5 py-0.5 text-xs font-medium text-[#6b8a7a]">
              {cachedCount} cached
            </span>
          )}
          {tab === "leads" && visibleResults.length > 0 && (
            <>
              <ExportButton label="Export CSV" onClick={() => exportLeadResultsCsv(visibleResults)} />
              <button
                onClick={handleAddAll}
                className="flex items-center gap-1.5 rounded-full border border-[#c8e8d8] bg-white px-4 py-1.5 text-xs font-semibold text-[#0d1c2e] shadow-sm transition-all hover:border-[#00c896] hover:text-[#00a87e]"
              >
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
                Add All to Queue
              </button>
            </>
          )}
          {tab === "previous" && previousResults.length > 0 && (
            <ExportButton label="Export CSV" onClick={() => exportLeadResultsCsv(previousResults)} />
          )}
          {tab === "companies" && companySummaries.length > 0 && (
            <ExportButton label="Export CSV" onClick={() => exportCompanySummariesCsv(companySummaries)} />
          )}
          {visibleResults.length > 0 && (
            <div className="flex items-center gap-1.5">
              <select
                value={generateThreshold}
                onChange={(e) => setGenerateThreshold(Number(e.target.value))}
                className="rounded-lg border border-[#c8e8d8] bg-white px-2 py-1.5 text-xs text-[#0d1c2e] focus:outline-none focus:ring-1 focus:ring-[#00c896]"
              >
                {[1, 3, 5, 7, 14].map((d) => (
                  <option key={d} value={d}>{d}d threshold</option>
                ))}
              </select>
              <button
                onClick={handleGenerate}
                className="flex items-center gap-1.5 rounded-full bg-[#0c3028] px-4 py-1.5 text-xs font-semibold text-[#00c896] shadow-sm transition-all hover:bg-[#0f3d32]"
              >
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                Generate Queue
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="p-5">
        {/* Add-all feedback */}
        {addAllFeedback && (
          <div className="mb-4 flex items-center gap-2 rounded-xl bg-[#edf9f3] px-4 py-2.5 text-sm font-medium text-[#00a87e]">
            <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
            </svg>
            {addAllFeedback}
            <Link href="/action-queue" className="ml-auto text-xs underline hover:no-underline">
              View Queue →
            </Link>
          </div>
        )}

        {/* Generate queue feedback */}
        {generateFeedback && (
          <div className="mb-4 flex items-center gap-2 rounded-xl bg-[#0c3028] px-4 py-2.5 text-sm font-medium text-[#00c896]">
            <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            {generateFeedback}
            <Link href="/action-queue" className="ml-auto text-xs underline hover:no-underline">
              View Queue →
            </Link>
          </div>
        )}

        {/* Errors banner */}
        {errors.length > 0 && (
          <div className="mb-4 rounded-xl border border-red-100 bg-red-50 p-4">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-red-500">
              {errors.length} lead{errors.length !== 1 ? "s" : ""} failed to analyze
            </p>
            <ul className="space-y-0.5 text-xs text-red-600">
              {errors.map(({ leadId, message }) => (
                <li key={leadId}>
                  <span className="font-semibold">{leadNameMap.get(leadId) ?? leadId}</span>: {message}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Lead Results tab */}
        {tab === "leads" && (
          <div className="divide-y divide-[#edf7f2]">
            {visibleResults.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-[#0d1c2e]">Results moved to queue</p>
                <p className="mt-1 text-xs text-[#6b8a7a]">
                  Run a new analysis or view{" "}
                  {showPreviousTab && (
                    <button onClick={() => setTab("previous")} className="underline hover:no-underline">
                      previous results
                    </button>
                  )}
                  {!showPreviousTab && "previous results"}.
                </p>
                <Link
                  href="/action-queue"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#00c896] px-5 py-2 text-sm font-semibold text-white hover:bg-[#00a87e] transition-colors"
                >
                  View Action Queue →
                </Link>
              </div>
            ) : (
              visibleResults.map((record) => (
                <AnalysisResultCard
                  key={record.leadId}
                  result={record}
                  loading={false}
                  error={null}
                  standalone={false}
                  showCachedBadge={record.cached}
                  onAddToQueue={() => handleAddOne(record)}
                  addedToQueue={queuedLeadIds.has(record.leadId)}
                />
              ))
            )}
          </div>
        )}

        {/* Company Summaries tab */}
        {tab === "companies" && (
          <div className="space-y-3">
            {companySummaries.length === 0 && (
              <p className="py-4 text-sm text-[#6b8a7a]">No company summaries to display.</p>
            )}
            {companySummaries.map((summary) => (
              <CompanyAnalysisCard key={summary.companyKey} summary={summary} />
            ))}
          </div>
        )}

        {/* Previous Results tab */}
        {tab === "previous" && (
          <div>
            {/* Info banner */}
            <div className="mb-4 flex items-center gap-2 rounded-xl bg-[#f7fcfa] px-4 py-2.5">
              <svg className="h-4 w-4 shrink-0 text-[#9dbdad]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p className="text-xs text-[#6b8a7a]">
                {previousResults.length} leads queued and cleared from the active list.
              </p>
            </div>

            {/* Sub-tabs */}
            <div className="mb-4 flex gap-1 rounded-xl bg-[#f4faf7] p-1">
              <button
                onClick={() => setPrevSubTab("leads")}
                className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-all ${
                  prevSubTab === "leads"
                    ? "bg-white text-[#0d1c2e] shadow-sm"
                    : "text-[#6b8a7a] hover:text-[#0d1c2e]"
                }`}
              >
                Leads ({previousResults.length})
              </button>
              <button
                onClick={() => setPrevSubTab("companies")}
                className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-all ${
                  prevSubTab === "companies"
                    ? "bg-white text-[#0d1c2e] shadow-sm"
                    : "text-[#6b8a7a] hover:text-[#0d1c2e]"
                }`}
              >
                Companies ({prevCompanySummaries.length})
              </button>
            </div>

            {/* Sub-tab: Leads */}
            {prevSubTab === "leads" && (
              <div className="divide-y divide-[#edf7f2]">
                {previousResults.map((record) => (
                  <AnalysisResultCard
                    key={record.leadId}
                    result={record}
                    loading={false}
                    error={null}
                    standalone={false}
                    showCachedBadge={record.cached}
                  />
                ))}
              </div>
            )}

            {/* Sub-tab: Companies */}
            {prevSubTab === "companies" && (
              <div className="space-y-3">
                {prevCompanySummaries.length === 0 ? (
                  <p className="py-4 text-sm text-[#6b8a7a]">No company summaries available.</p>
                ) : (
                  prevCompanySummaries.map((summary) => (
                    <CompanyAnalysisCard key={summary.companyKey} summary={summary} />
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function HomePage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(true);
  const [campaignsError, setCampaignsError] = useState<string | null>(null);

  const [selectedCampaignIds, setSelectedCampaignIds] = useState<string[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);

  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);

  const [batchResults, setBatchResults] = useState<LeadAnalysisRecord[]>([]);
  const [batchErrors, setBatchErrors] = useState<Array<{ leadId: string; message: string }>>([]);
  const [analyzeLoading, setAnalyzeLoading] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [hasResults, setHasResults] = useState(false);
  const [isRestored, setIsRestored] = useState(false);

  // Queue item count for nav badge
  const [queueOpenCount, setQueueOpenCount] = useState(0);

  const campaignMap = useMemo(
    () => new Map(campaigns.map((c) => [c.id, c.name])),
    [campaigns]
  );

  // Restore persisted results + queue count on first mount
  useEffect(() => {
    const saved = loadFromStorage<LeadAnalysisRecord[]>(LS_LEAD_RESULTS);
    if (saved && saved.length > 0) {
      setBatchResults(saved);
      setHasResults(true);
      setIsRestored(true);
    }
    setQueueOpenCount(
      getStoredQueueItems().filter((i) => i.status === "open").length
    );
  }, []);

  useEffect(() => {
    fetch("/api/campaigns")
      .then((r) => r.json())
      .then((data) => {
        if (data.error) throw new Error(data.error);
        setCampaigns(data.campaigns ?? []);
      })
      .catch((err) => setCampaignsError(err.message ?? "Failed to load campaigns"))
      .finally(() => setCampaignsLoading(false));
  }, []);

  useEffect(() => {
    if (selectedCampaignIds.length === 0) {
      setLeads([]);
      setLeadsError(null);
      setSelectedLeadIds([]);
      return;
    }

    setLeadsLoading(true);
    setLeadsError(null);
    setSelectedLeadIds([]);

    const ids = selectedCampaignIds.join(",");
    const names = selectedCampaignIds
      .map((id) => encodeURIComponent(campaignMap.get(id) ?? ""))
      .join(",");

    fetch(`/api/leads?campaignIds=${encodeURIComponent(ids)}&campaignNames=${names}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.error) throw new Error(data.error);
        setLeads(data.leads ?? []);
      })
      .catch((err) => setLeadsError(err.message ?? "Failed to load leads"))
      .finally(() => setLeadsLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCampaignIds]);

  useEffect(() => {
    const validIds = new Set(leads.map((l) => l.id));
    setSelectedLeadIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [leads]);

  useEffect(() => {
    setAnalyzeError(null);
  }, [selectedLeadIds]);

  async function handleAnalyze() {
    if (selectedLeadIds.length === 0) return;

    const selectedSet = new Set(selectedLeadIds);
    const orderedIds = leads.filter((l) => selectedSet.has(l.id)).map((l) => l.id);

    setAnalyzeLoading(true);
    setAnalyzeError(null);
    setBatchResults([]);
    setBatchErrors([]);
    setHasResults(false);
    setIsRestored(false);

    try {
      const res = await fetch("/api/analyze-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadIds: orderedIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Batch analysis failed");

      const results: LeadAnalysisRecord[] = data.results ?? [];
      const errors = data.errors ?? [];

      setBatchResults(results);
      setBatchErrors(errors);
      setHasResults(true);
      saveToStorage(LS_LEAD_RESULTS, results);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setAnalyzeLoading(false);
    }
  }

  const n = selectedLeadIds.length;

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
            <span className="text-sm font-semibold text-[#0d1c2e]">Analysis</span>
            <span className="h-4 w-px bg-[#d5f0e3]" />
            <Link
              href="/action-queue"
              className="flex items-center gap-1.5 text-sm font-medium text-[#6b8a7a] hover:text-[#0d1c2e] transition-colors"
            >
              Action Queue
              {queueOpenCount > 0 && (
                <span className="rounded-full bg-[#00c896] px-1.5 py-0.5 text-xs text-white">
                  {queueOpenCount}
                </span>
              )}
            </Link>
          </div>
        </div>
      </nav>

      <main className="px-4 py-12">
        <div className="mx-auto max-w-3xl space-y-6">

          {/* Hero header */}
          <header className="mb-10 text-center">
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-[#9dbdad]">
              Sales Sentiment Tool
            </p>
            <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#b0dcc5] bg-[#eaf7f1] px-3.5 py-1 text-xs font-semibold text-[#00a87e]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#00c896]" />
              AI-Powered Lead Intelligence
            </div>
            <h1 className="text-4xl font-bold tracking-tight text-[#0d1c2e]">
              Stop guessing how leads feel
            </h1>
            <p className="mt-3 text-base text-[#4a6670]">
              Analyze sentiment across your Lemlist campaigns in seconds.
              <br className="hidden sm:block" />
              Catch disengaged contacts before they go cold.
            </p>
          </header>

          <CampaignSelector
            campaigns={campaigns}
            selected={selectedCampaignIds}
            onChange={setSelectedCampaignIds}
            loading={campaignsLoading}
            error={campaignsError}
          />

          <LeadSelector
            leads={leads}
            selected={selectedLeadIds}
            onChange={setSelectedLeadIds}
            loading={leadsLoading}
            error={leadsError}
            campaignsSelected={selectedCampaignIds.length > 0}
          />

          <div className="flex items-center justify-end gap-3">
            {analyzeError && <p className="text-sm text-red-500">{analyzeError}</p>}
            <button
              onClick={handleAnalyze}
              disabled={n === 0 || analyzeLoading}
              className="rounded-full bg-[#00c896] px-7 py-2.5 text-sm font-semibold text-white shadow-md shadow-[#00c896]/20 transition-all hover:bg-[#00a87e] hover:shadow-[#00a87e]/30 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {analyzeLoading ? "Analyzing…" : `Analyze ${n} Lead${n !== 1 ? "s" : ""}`}
            </button>
          </div>

          {analyzeLoading && (
            <div className="rounded-2xl border border-[#c8e8d8] bg-white p-8 text-center shadow-sm">
              <div className="mb-3 flex justify-center">
                <div className="h-10 w-10 animate-spin rounded-full border-2 border-[#d5f0e3] border-t-[#00c896]" />
              </div>
              <p className="text-sm font-medium text-[#0d1c2e]">
                Analyzing {n} lead{n !== 1 ? "s" : ""}…
              </p>
              <p className="mt-1 text-xs text-[#6b8a7a]">
                Cached leads return instantly · fresh leads call OpenAI
              </p>
            </div>
          )}

          {!analyzeLoading && hasResults && (
            <ResultsSection
              results={batchResults}
              errors={batchErrors}
              leads={leads}
              isRestored={isRestored}
            />
          )}
        </div>
      </main>
    </>
  );
}
