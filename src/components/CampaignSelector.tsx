"use client";

import { useState } from "react";
import type { Campaign } from "@/lib/types";

interface Props {
  campaigns: Campaign[];
  selected: string[];
  onChange: (ids: string[]) => void;
  loading?: boolean;
  error?: string | null;
}

export function CampaignSelector({ campaigns, selected, onChange, loading, error }: Props) {
  const [query, setQuery] = useState("");

  const filtered = query.trim()
    ? campaigns.filter((c) => c.name.toLowerCase().includes(query.toLowerCase()))
    : campaigns;

  function toggle(id: string) {
    if (selected.includes(id)) {
      onChange(selected.filter((s) => s !== id));
    } else {
      onChange([...selected, id]);
    }
  }

  function selectAll() {
    const filteredIds = filtered.map((c) => c.id);
    onChange(Array.from(new Set([...selected, ...filteredIds])));
  }

  function deselectAll() {
    const filteredIds = new Set(filtered.map((c) => c.id));
    onChange(selected.filter((id) => !filteredIds.has(id)));
  }

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((c) => selected.includes(c.id));

  return (
    <section className="rounded-2xl border border-[#c8e8d8] bg-white p-6 shadow-sm">
      {/* Step header */}
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0c3028] text-xs font-bold text-[#00c896]">
          1
        </div>
        <h2 className="text-sm font-semibold text-[#0d1c2e]">Select Campaigns</h2>
        {selected.length > 0 && (
          <span className="ml-auto rounded-full bg-[#edf9f3] px-2.5 py-0.5 text-xs font-semibold text-[#00a87e]">
            {selected.length} selected
          </span>
        )}
      </div>

      {loading && (
        <div className="flex items-center gap-2 py-2 text-sm text-[#6b8a7a]">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#d5f0e3] border-t-[#00c896]" />
          Loading campaigns…
        </div>
      )}
      {error && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-500">
          Failed to load campaigns: {error}
        </p>
      )}

      {!loading && !error && campaigns.length === 0 && (
        <p className="text-sm text-[#6b8a7a]">
          No active campaigns found. Archived and ended campaigns are hidden.
        </p>
      )}

      {!loading && !error && campaigns.length > 0 && (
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
                placeholder="Search campaigns…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full rounded-xl border border-[#d5f0e3] bg-[#f7fcfa] py-2 pl-8 pr-3 text-sm text-[#0d1c2e] outline-none placeholder:text-[#9dbdad] focus:border-[#00c896] focus:ring-2 focus:ring-[#00c896]/10"
              />
            </div>
            <button
              onClick={allFilteredSelected ? deselectAll : selectAll}
              className="shrink-0 text-xs font-medium text-[#00a87e] hover:text-[#00c896]"
            >
              {allFilteredSelected ? "Deselect all" : "Select all"}
            </button>
          </div>

          {filtered.length === 0 && (
            <p className="py-2 text-sm text-[#6b8a7a]">No campaigns match &ldquo;{query}&rdquo;</p>
          )}

          <ul className="max-h-64 space-y-1 overflow-y-auto">
            {filtered.map((c) => (
              <li key={c.id}>
                <label
                  htmlFor={`campaign-${c.id}`}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 transition-colors ${
                    selected.includes(c.id)
                      ? "bg-[#edf9f3]"
                      : "hover:bg-[#f7fcfa]"
                  }`}
                >
                  <input
                    type="checkbox"
                    id={`campaign-${c.id}`}
                    checked={selected.includes(c.id)}
                    onChange={() => toggle(c.id)}
                    className="h-4 w-4 rounded border-[#b0dcc5]"
                  />
                  <span className="flex-1 text-sm font-medium text-[#0d1c2e]">{c.name}</span>
                  <span className={`text-xs capitalize ${
                    c.status === "running" ? "text-[#00a87e]" : "text-[#9dbdad]"
                  }`}>
                    {c.status}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
