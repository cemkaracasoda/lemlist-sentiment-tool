"use client";

import { useMemo, useState } from "react";
import type { Lead } from "@/lib/types";
import { CompanySelector, type CompanyGroup } from "@/components/CompanySelector";
import { emailDomain } from "@/lib/utils";

interface Props {
  leads: Lead[];
  selected: string[]; // lead ids — multi-select
  onChange: (ids: string[]) => void;
  loading?: boolean;
  error?: string | null;
  campaignsSelected?: boolean;
}

type ActiveView = "leads" | "companies";

export function LeadSelector({
  leads,
  selected,
  onChange,
  loading,
  error,
  campaignsSelected,
}: Props) {
  const [activeView, setActiveView] = useState<ActiveView>("leads");
  const [query, setQuery] = useState("");

  const companyGroups = useMemo<CompanyGroup[]>(() => {
    const map = new Map<string, CompanyGroup>();

    for (const lead of leads) {
      const domain = emailDomain(lead.email);
      const key = lead.company?.trim().toLowerCase() || domain || "unknown";
      const displayName = lead.company?.trim() || domain || "Unknown Company";

      if (!map.has(key)) {
        map.set(key, { key, companyName: displayName, companyDomain: domain, leads: [] });
      }
      map.get(key)!.leads.push(lead);
    }

    return Array.from(map.values()).sort((a, b) =>
      a.companyName.localeCompare(b.companyName)
    );
  }, [leads]);

  const filteredLeads = useMemo(() => {
    if (!query.trim()) return leads;
    const q = query.toLowerCase();
    return leads.filter(
      (l) =>
        l.fullName.toLowerCase().includes(q) ||
        l.email?.toLowerCase().includes(q) ||
        l.company?.toLowerCase().includes(q) ||
        l.jobTitle?.toLowerCase().includes(q)
    );
  }, [leads, query]);

  function toggleLead(id: string) {
    if (selected.includes(id)) {
      onChange(selected.filter((s) => s !== id));
    } else {
      onChange([...selected, id]);
    }
  }

  function selectAllLeads() {
    const ids = filteredLeads.map((l) => l.id);
    onChange(Array.from(new Set([...selected, ...ids])));
  }

  function deselectAllLeads() {
    const toRemove = new Set(filteredLeads.map((l) => l.id));
    onChange(selected.filter((id) => !toRemove.has(id)));
  }

  const allFilteredLeadsSelected =
    filteredLeads.length > 0 && filteredLeads.every((l) => selected.includes(l.id));

  return (
    <section className="rounded-2xl border border-[#c8e8d8] bg-white p-6 shadow-sm">
      {/* Step header */}
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0c3028] text-xs font-bold text-[#00c896]">
          2
        </div>
        <h2 className="text-sm font-semibold text-[#0d1c2e]">Select Leads to Analyze</h2>
        {selected.length > 0 && (
          <span className="ml-auto rounded-full bg-[#edf9f3] px-2.5 py-0.5 text-xs font-semibold text-[#00a87e]">
            {selected.length}{leads.length > 0 ? ` / ${leads.length}` : ""} selected
          </span>
        )}
      </div>

      {loading && (
        <div className="flex items-center gap-2 py-2 text-sm text-[#6b8a7a]">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#d5f0e3] border-t-[#00c896]" />
          Loading leads…
        </div>
      )}
      {error && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-500">
          Failed to load leads: {error}
        </p>
      )}

      {!loading && !error && leads.length === 0 && (
        <p className="text-sm text-[#6b8a7a]">
          {campaignsSelected
            ? "No leads found in the selected campaigns."
            : "Select at least one campaign above to see leads."}
        </p>
      )}

      {!loading && !error && leads.length > 0 && (
        <>
          {/* Tab switcher */}
          <div className="mb-4 flex gap-1 rounded-xl bg-[#f4faf7] p-1">
            {(["leads", "companies"] as const).map((view) => (
              <button
                key={view}
                onClick={() => { setActiveView(view); setQuery(""); }}
                className={`flex-1 rounded-lg py-1.5 text-xs font-semibold capitalize transition-all ${
                  activeView === view
                    ? "bg-white text-[#0d1c2e] shadow-sm"
                    : "text-[#6b8a7a] hover:text-[#0d1c2e]"
                }`}
              >
                {view === "leads" ? `Leads (${leads.length})` : `Companies (${companyGroups.length})`}
              </button>
            ))}
          </div>

          {/* Leads view */}
          {activeView === "leads" && (
            <>
              <div className="mb-3 flex items-center gap-2">
                <div className="relative flex-1">
                  <svg
                    className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9dbdad]"
                    fill="none" stroke="currentColor" viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  <input
                    type="search"
                    placeholder="Search by name, email, company…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="w-full rounded-xl border border-[#d5f0e3] bg-[#f7fcfa] py-2 pl-8 pr-3 text-sm text-[#0d1c2e] outline-none placeholder:text-[#9dbdad] focus:border-[#00c896] focus:ring-2 focus:ring-[#00c896]/10"
                  />
                </div>
                <button
                  onClick={allFilteredLeadsSelected ? deselectAllLeads : selectAllLeads}
                  className="shrink-0 text-xs font-medium text-[#00a87e] hover:text-[#00c896]"
                >
                  {allFilteredLeadsSelected ? "Deselect all" : "Select all"}
                </button>
              </div>

              {filteredLeads.length === 0 && (
                <p className="py-2 text-sm text-[#6b8a7a]">No leads match &ldquo;{query}&rdquo;</p>
              )}

              <ul className="max-h-80 space-y-0.5 overflow-y-auto">
                {filteredLeads.map((lead) => (
                  <li key={lead.id}>
                    <label
                      htmlFor={`lead-${lead.id}`}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2 transition-colors ${
                        selected.includes(lead.id) ? "bg-[#edf9f3]" : "hover:bg-[#f7fcfa]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        id={`lead-${lead.id}`}
                        checked={selected.includes(lead.id)}
                        onChange={() => toggleLead(lead.id)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#b0dcc5]"
                      />
                      <div className="min-w-0 leading-snug">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-sm font-semibold text-[#0d1c2e]">{lead.fullName}</span>
                          {lead.jobTitle && (
                            <span className="text-xs text-[#6b8a7a]">{lead.jobTitle}</span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-[#9dbdad]">
                          {lead.company && <span>{lead.company}</span>}
                          {lead.company && lead.email && <span>·</span>}
                          {lead.email && <span>{lead.email}</span>}
                          {lead.campaignName && (
                            <span className="italic text-[#b0c8bc]">({lead.campaignName})</span>
                          )}
                        </div>
                      </div>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}

          {/* Companies view */}
          {activeView === "companies" && (
            <CompanySelector
              groups={companyGroups}
              selected={selected}
              onChange={onChange}
              query={query}
              onQueryChange={setQuery}
            />
          )}
        </>
      )}
    </section>
  );
}
