import { NextRequest, NextResponse } from "next/server";
import { getTopProspectsForQueueLead } from "@/lib/apollo";
import { readIcpText } from "@/lib/icp";
import type { ProspectedLead, ApiError } from "@/lib/types";

interface AutoProspectRequest {
  leadName?: string;
  company?: string;
  companyDomain?: string;
  jobTitle?: string;
}

interface AutoProspectResponse {
  prospects: ProspectedLead[];
  icpUsed: boolean;
}

// POST /api/auto-prospect
// Body:    { leadName?, company?, companyDomain?, jobTitle? }
// Returns: { prospects: ProspectedLead[], icpUsed: boolean }
export async function POST(
  req: NextRequest
): Promise<NextResponse<AutoProspectResponse | ApiError>> {
  let body: AutoProspectRequest;

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.company?.trim() && !body.companyDomain?.trim()) {
    return NextResponse.json(
      { error: "At least one of company or companyDomain is required" },
      { status: 400 }
    );
  }

  const icpText = readIcpText();

  try {
    const { prospects, icpUsed } = await getTopProspectsForQueueLead(body, icpText);
    return NextResponse.json({ prospects, icpUsed });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
