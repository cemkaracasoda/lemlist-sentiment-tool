import { NextRequest, NextResponse } from "next/server";
import { getLeadAnalysisRecord } from "@/lib/analyze-helpers";
import type { LeadAnalysisRecord, ApiError } from "@/lib/types";

const DEV = process.env.NODE_ENV === "development";
const CONCURRENCY = 3; // max simultaneous lead fetches (each uses 2 Lemlist calls)

/** Run tasks with a fixed concurrency limit. */
async function runConcurrent<T>(
  items: string[],
  fn: (id: string) => Promise<T>,
  concurrency: number
): Promise<T[]> {
  const results: T[] = new Array(items.length);
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

interface BatchError {
  leadId: string;
  message: string;
}

interface BatchResponse {
  results: LeadAnalysisRecord[];
  errors: BatchError[];
}

// POST /api/analyze-batch
// Body:    { leadIds: string[] }
// Returns: { results: LeadAnalysisRecord[], errors: { leadId, message }[] }
//
// Partial failure strategy:
//   - no_reply leads return a valid result, not an error
//   - only true failures (network, API errors) go into errors[]
//   - results are returned in the same order as the input leadIds
export async function POST(
  req: NextRequest
): Promise<NextResponse<BatchResponse | ApiError>> {
  let leadIds: string[];

  try {
    const body = await req.json();
    if (!Array.isArray(body.leadIds) || body.leadIds.length === 0) {
      return NextResponse.json(
        { error: "leadIds must be a non-empty array" },
        { status: 400 }
      );
    }
    // Dedupe while preserving order
    const seen = new Set<string>();
    leadIds = body.leadIds.filter((id: unknown) => {
      if (typeof id !== "string" || !id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (DEV) {
    console.log(`[analyze-batch] processing ${leadIds.length} leads`);
  }

  // Process leads with a concurrency cap to avoid Lemlist 429s.
  // Each lead requires 2 API calls (/inbox + /activities), so CONCURRENCY=5
  // means at most 10 simultaneous requests to Lemlist.
  const settled = await runConcurrent(
    leadIds,
    async (leadId) => {
      try {
        const record = await getLeadAnalysisRecord(leadId);
        return { ok: true as const, record };
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        if (DEV) console.error(`[analyze-batch] failed leadId=${leadId}:`, message);
        return { ok: false as const, leadId, message };
      }
    },
    CONCURRENCY
  );

  const results: LeadAnalysisRecord[] = [];
  const errors: BatchError[] = [];

  for (const item of settled) {
    if (item.ok) {
      results.push(item.record);
    } else {
      errors.push({ leadId: item.leadId, message: item.message });
    }
  }

  if (DEV) {
    console.log(
      `[analyze-batch] done: ${results.length} ok, ${errors.length} failed`
    );
  }

  return NextResponse.json({ results, errors });
}
