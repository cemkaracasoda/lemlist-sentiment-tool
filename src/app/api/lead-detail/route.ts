import { NextRequest, NextResponse } from "next/server";
import { fetchLeadActivities, fetchInboxMessages } from "@/lib/lemlist";
import { buildLeadDetail } from "@/lib/lead-detail";
import type { Lead, LeadDetailResult, ApiError } from "@/lib/types";

const DEV = process.env.NODE_ENV === "development";

// GET /api/lead-detail?leadId=lea_xxx&contactId=ctc_xxx[&lead=<encoded JSON>]
export async function GET(
  req: NextRequest
): Promise<NextResponse<{ detail: LeadDetailResult } | ApiError>> {
  const { searchParams } = new URL(req.url);
  const leadId = searchParams.get("leadId");
  const contactId = searchParams.get("contactId");
  const leadJson = searchParams.get("lead");

  if (!leadId || !contactId) {
    return NextResponse.json(
      { error: "leadId and contactId query params are required" },
      { status: 400 }
    );
  }

  let leadMeta: Lead | null = null;
  if (leadJson) {
    try {
      leadMeta = JSON.parse(decodeURIComponent(leadJson)) as Lead;
    } catch {
      // ignore — fall back to activity-derived metadata
    }
  }

  try {
    const [activities, inboxMessages] = await Promise.all([
      fetchLeadActivities(leadId),
      fetchInboxMessages(contactId),
    ]);

    if (DEV) {
      const actTypes = [...new Set(activities.map((a) => a.type))];
      const msgTypes = [...new Set(inboxMessages.map((m) => m.type))];
      console.log(`[lead-detail] ${leadId} activities=${activities.length} (${actTypes})`);
      console.log(`[lead-detail] ${contactId} inbox=${inboxMessages.length} (${msgTypes})`);
    }

    const detail = buildLeadDetail(leadId, contactId, activities, inboxMessages, leadMeta);
    return NextResponse.json({ detail });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
