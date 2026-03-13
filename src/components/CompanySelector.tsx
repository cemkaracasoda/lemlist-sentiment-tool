"use client";

import type { Lead } from "@/lib/types";

export interface CompanyGroup {
  key: string;
  companyName: string;
  companyDomain?: string;
  leads: Lead[];
}

interface Props {
  groups: CompanyGroup[];
  selected: string[]; // lead ids
  onChange: (ids: string[]) => void;
  query: string;
  onQueryChange: (q: string) => void;
}

export function CompanySelector({ groups, selected, onChange, query, onQueryChange }: Props) {
  const selectedSet = new Set(selected);

  const filtered = query.trim()
    ? groups.filter((g) => {
        const q = query.toLowerCase();
        return (
          g.companyName.toLowerCase().includes(q) ||
          g.companyDomain?.toLowerCase().includes(q)
        );
      })
    : groups;

  function toggleCompany(group: CompanyGroup) {
    const allSelected = group.leads.every((l) => selectedSet.has(l.id));
    if (allSelected) {
      const toRemove = new Set(group.leads.map((l) => l.id));
      onChange(selected.filter((id) => !toRemove.has(id)));
    } else {
      const toAdd = group.leads.map((l) => l.id).filter((id) => !selectedSet.has(id));
      onChange([...selected, ...toAdd]);
    }
  }

  function selectAll() {
    const toAdd = filtered.flatMap((g) => g.leads.map((l) => l.id));
    onChange(Array.from(new Set([...selected, ...toAdd])));
  }

  function deselectAll() {
    const toRemove = new Set(filtered.flatMap((g) => g.leads.map((l) => l.id)));
    onChange(selected.filter((id) => !toRemove.has(id)));
  }

  const allFilteredSelected =
    filtered.length > 0 &&
    filtered.every((g) => g.leads.every((l) => selectedSet.has(l.id)));

  return (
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
            placeholder="Search by company or domain…"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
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
        <p className="py-2 text-sm text-[#6b8a7a]">No companies match &ldquo;{query}&rdquo;</p>
      )}

      <ul className="max-h-80 space-y-0.5 overflow-y-auto">
        {filtered.map((group) => {
          const allSelected = group.leads.every((l) => selectedSet.has(l.id));
          const someSelected = !allSelected && group.leads.some((l) => selectedSet.has(l.id));
          const checkId = `company-${group.key}`;
          return (
            <li key={group.key}>
              <label
                htmlFor={checkId}
                className={`flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2 transition-colors ${
                  allSelected ? "bg-[#edf9f3]" : someSelected ? "bg-[#f4faf7]" : "hover:bg-[#f7fcfa]"
                }`}
              >
                <input
                  type="checkbox"
                  id={checkId}
                  checked={allSelected}
                  ref={(el) => { if (el) el.indeterminate = someSelected; }}
                  onChange={() => toggleCompany(group)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#b0dcc5]"
                />
                <div className="min-w-0 leading-snug">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold text-[#0d1c2e]">{group.companyName}</span>
                    <span className="text-xs text-[#9dbdad]">
                      {group.leads.length} lead{group.leads.length !== 1 ? "s" : ""}
                    </span>
                  </div>
                  {group.companyDomain && group.companyDomain !== group.companyName.toLowerCase() && (
                    <div className="text-xs text-[#9dbdad]">{group.companyDomain}</div>
                  )}
                </div>
              </label>
            </li>
          );
        })}
      </ul>
    </>
  );
}
