import { NextRequest, NextResponse } from "next/server";
import { getLeadAnalysisRecord } from "@/lib/analyze-helpers";
import type { LeadAnalysisRecord, ApiError } from "@/lib/types";

const DEV = process.env.NODE_ENV === "development";

// POST /api/analyze
// Body:    { leadId: string }
// Returns: LeadAnalysisRecord  ({ leadId, leadDetail, analysis })
export async function POST(
  req: NextRequest
): Promise<NextResponse<LeadAnalysisRecord | ApiError>> {
  let leadId: string;

  try {
    const body = await req.json();
    leadId = body.leadId;
    if (!leadId || typeof leadId !== "string") {
      return NextResponse.json({ error: "leadId is required" }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    if (DEV) console.log(`[analyze] leadId=${leadId}`);
    const record = await getLeadAnalysisRecord(leadId);
    return NextResponse.json(record);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    if (DEV) console.error("[analyze] error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
