/**
 * Apollo.io API client — server-side only.
 * Uses Apollo People Search (POST /api/v1/mixed_people/search).
 * Read-only: no writes to Apollo or Lemlist.
 */

import type { ApolloPersonRaw, ProspectedLead } from "./types";
import { extractIcpKeywords, extractIcpTitles } from "./icp";

const APOLLO_BASE = "https://api.apollo.io";
const DEV = process.env.NODE_ENV === "development";

function getApiKey(): string {
  const key = process.env.APOLLO_API_KEY;
  if (!key) throw new Error("APOLLO_API_KEY is not set");
  return key;
}

// ---------------------------------------------------------------------------
// Low-level fetch
// ---------------------------------------------------------------------------

interface ApolloSearchPayload {
  page?: number;
  per_page?: number;
  person_titles?: string[];
  organization_domains?: string[];
  q_organization_name?: string;
  q_keywords?: string;
  person_seniorities?: string[];
}

interface ApolloSearchResponse {
  people?: ApolloPersonRaw[];
  contacts?: ApolloPersonRaw[];
  pagination?: {
    page: number;
    per_page: number;
    total_entries: number;
  };
}

async function apolloSearchPeople(
  payload: ApolloSearchPayload
): Promise<ApolloPersonRaw[]> {
  const url = `${APOLLO_BASE}/api/v1/mixed_people/api_search`;

  if (DEV) {
    console.log("[apollo] POST /api/v1/mixed_people/api_search", JSON.stringify(payload));
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": getApiKey(),
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Apollo ${res.status}: ${text}`);
  }

  const data = (await res.json()) as ApolloSearchResponse;

  const results = data.people ?? data.contacts ?? [];

  if (DEV) {
    console.log(`[apollo] got ${results.length} results`);
    if (results.length > 0) {
      console.log(`[apollo] sample person (full):`, JSON.stringify(results[0], null, 2));
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// ICP scoring
// ---------------------------------------------------------------------------

/**
 * Score a single person against ICP keywords (0–100).
 * Deterministic: counts keyword matches in title + seniority + department.
 */
// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

/** Seniority tier → base points (0–40). Higher = more senior. */
const SENIORITY_POINTS: Record<string, number> = {
  c_suite:   40,
  vp:        35,
  director:  30,
  manager:   22,
  senior:    18,
  entry:      5,
  // Apollo also uses these labels:
  owner:     38,
  partner:   35,
  head:      28,
};

/**
 * Title keyword boosts (+points on top of seniority).
 * Checked as lowercase substring of person.title.
 * Order matters — first match wins the boost.
 */
const TITLE_BOOSTS: { pattern: string; points: number; label: string }[] = [
  { pattern: "data quality",        points: 40, label: "Data Quality title" },
  { pattern: "chief data",          points: 35, label: "Chief Data Officer" },
  { pattern: "data governance",     points: 30, label: "Data Governance title" },
  { pattern: "data architect",      points: 25, label: "Data Architect title" },
  { pattern: "data manager",        points: 22, label: "Data Manager title" },
  { pattern: "enterprise architect",points: 20, label: "Enterprise Architect" },
  { pattern: "data",                points: 10, label: "Data role" },
];

function scorePersonAgainstIcp(
  person: ApolloPersonRaw,
  icpKeywords: string[]
): { score: number; reason: string } {
  const titleLower = (person.title ?? "").toLowerCase();
  const seniorityLower = (person.seniority ?? "").toLowerCase();
  const reasons: string[] = [];

  // 1. Seniority points (0–40)
  const seniorityPoints = SENIORITY_POINTS[seniorityLower] ?? 8;
  if (person.seniority) {
    reasons.push(`${person.seniority} seniority`);
  }

  // 2. Title boost (0–40) — first matching pattern wins
  let titleBoost = 0;
  for (const { pattern, points, label } of TITLE_BOOSTS) {
    if (titleLower.includes(pattern)) {
      titleBoost = points;
      reasons.push(label);
      break;
    }
  }

  // 3. ICP keyword matches (0–20)
  let icpPoints = 0;
  if (icpKeywords.length > 0) {
    const haystack = [titleLower, seniorityLower, ...(person.departments ?? [])].join(" ");
    const matched = icpKeywords.filter((kw) => haystack.includes(kw));
    icpPoints = Math.round(Math.min(matched.length / Math.max(icpKeywords.length, 1), 1) * 20);
    if (matched.length > 0) {
      reasons.push(`${matched.length} ICP match${matched.length > 1 ? "es" : ""}`);
    }
  }

  const score = Math.min(seniorityPoints + titleBoost + icpPoints, 100);
  const reason = reasons.length > 0 ? reasons.join(" · ") + "." : "No strong ICP match.";

  return { score, reason };
}

/** Normalize an Apollo person into a ProspectedLead. */
function normalizePerson(
  person: ApolloPersonRaw,
  icpKeywords: string[]
): ProspectedLead {
  const { score, reason } = scorePersonAgainstIcp(person, icpKeywords);
  const domain =
    person.organization?.primary_domain ??
    (person.organization?.website_url
      ? new URL(
          person.organization.website_url.startsWith("http")
            ? person.organization.website_url
            : `https://${person.organization.website_url}`
        ).hostname.replace(/^www\./, "")
      : undefined);

  const location = [person.city, person.state, person.country]
    .filter(Boolean)
    .join(", ") || undefined;

  return {
    id: person.id,
    name: person.name ||
          [person.first_name, person.last_name ?? person.last_name_obfuscated].filter(Boolean).join(" ") ||
          person.first_name ||
          "Unknown",
    title: person.title,
    company: person.organization?.name,
    companyDomain: domain,
    apolloUrl: `https://app.apollo.io/#/people/${person.id}`,
    seniority: person.seniority,
    department: person.departments?.[0],
    location,
    score,
    scoreReason: reason,
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface LeadProspectContext {
  leadName?: string;
  company?: string;
  companyDomain?: string;
  jobTitle?: string;
}

/**
 * Search Apollo for prospects based on lead context, score them against the
 * ICP, and return the top 10 sorted by score descending.
 */
export async function getTopProspectsForQueueLead(
  context: LeadProspectContext,
  icpText: string,
  topN = 10
): Promise<{ prospects: ProspectedLead[]; icpUsed: boolean }> {
  const icpKeywords = extractIcpKeywords(icpText);
  const icpTitles = extractIcpTitles(icpText, 10);
  const icpUsed = icpKeywords.length > 0;

  // Build search payload
  const payload: ApolloSearchPayload = {
    per_page: 100,
    page: 1,
  };

  const companyName = context.company?.trim();
  const companyDomain = context.companyDomain?.trim();

  if (companyName) {
    // q_organization_name is a better "current employer" filter than organization_domains
    payload.q_organization_name = companyName;
  } else if (companyDomain) {
    payload.organization_domains = [companyDomain];
  } else {
    throw new Error("Cannot search Apollo without a company name or domain.");
  }

  if (DEV) {
    console.log("[apollo] company context:", { companyDomain, companyName });
  }

  // Use ICP job titles as title filter (most effective Apollo filter)
  const titleHints: string[] = [];
  if (icpTitles.length > 0) {
    titleHints.push(...icpTitles);
  } else if (context.jobTitle) {
    titleHints.push(context.jobTitle);
  }
  if (titleHints.length > 0) {
    payload.person_titles = titleHints.slice(0, 10);
  }

  const raw = await apolloSearchPeople(payload);

  const scored = raw
    .filter((p) => !p.title?.toLowerCase().includes("product manager"))
    .map((p) => normalizePerson(p, icpKeywords))
    .sort((a, b) => b.score - a.score)
    .slice(0, topN);

  return { prospects: scored, icpUsed };
}
