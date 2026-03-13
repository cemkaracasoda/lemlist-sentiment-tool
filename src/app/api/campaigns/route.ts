import { NextResponse } from "next/server";
import { fetchCampaigns } from "@/lib/lemlist";
import type { Campaign, LemlistCampaignRaw, ApiError } from "@/lib/types";

const DEV = process.env.NODE_ENV === "development";

function normalize(raw: LemlistCampaignRaw): Campaign {
  return {
    id: raw._id,
    name: raw.name,
    status: raw.status,
    createdAt: raw.createdAt,
  };
}

export async function GET(): Promise<NextResponse<{ campaigns: Campaign[] } | ApiError>> {
  try {
    const raw = await fetchCampaigns() as LemlistCampaignRaw[];

    if (DEV) {
      const statusBreakdown = raw.reduce<Record<string, number>>((acc, c) => {
        acc[c.status] = (acc[c.status] ?? 0) + 1;
        return acc;
      }, {});
      console.log(`[campaigns] total=${raw.length} statuses=`, statusBreakdown);
    }

    const campaigns = raw
      // Exclude archived campaigns — they have archived: true and status: "archived"
      .filter((c) => !c.archived && c.status !== "archived")
      .map(normalize)
      .sort((a, b) => a.name.localeCompare(b.name));

    return NextResponse.json({ campaigns });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
