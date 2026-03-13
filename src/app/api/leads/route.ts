import { NextRequest, NextResponse } from "next/server";
import { fetchLeadStubs, fetchContactsByIds } from "@/lib/lemlist";
import type { Lead, LemlistContactRaw, ApiError } from "@/lib/types";

const DEV = process.env.NODE_ENV === "development";

function normalizeContact(
  stub: { _id: string; contactId: string; state: string; campaignId: string },
  contact: LemlistContactRaw
): Lead {
  const firstName = contact.fields?.firstName;
  const lastName = contact.fields?.lastName;
  const fullName =
    contact.fullName?.trim() ||
    [firstName, lastName].filter(Boolean).join(" ") ||
    contact.email ||
    "Unknown";

  return {
    id: stub._id,
    contactId: contact._id,
    campaignId: stub.campaignId,
    state: stub.state,
    fullName,
    firstName,
    lastName,
    email: contact.email,
    company: contact.fields?.company,
    jobTitle: contact.fields?.jobTitle,
    linkedinUrl: contact.linkedinUrl,
  };
}

// GET /api/leads?campaignIds=id1,id2&campaignNames=name1,name2
export async function GET(
  req: NextRequest
): Promise<NextResponse<{ leads: Lead[] } | ApiError>> {
  const { searchParams } = new URL(req.url);
  const campaignIdsParam = searchParams.get("campaignIds");

  if (!campaignIdsParam) {
    return NextResponse.json({ error: "campaignIds query param required" }, { status: 400 });
  }

  const campaignIds = campaignIdsParam.split(",").filter(Boolean);

  // Optional: parallel array of campaign names for display
  const campaignNamesParam = searchParams.get("campaignNames") ?? "";
  const campaignNameMap: Record<string, string> = {};
  campaignNamesParam.split(",").forEach((name, i) => {
    if (campaignIds[i] && name) campaignNameMap[campaignIds[i]] = decodeURIComponent(name);
  });

  try {
    // Step 1: fetch lead stubs for all campaigns in parallel
    const stubResults = await Promise.all(
      campaignIds.map(async (id) => {
        const stubs = await fetchLeadStubs(id);
        return stubs.map((s) => ({ ...s, campaignId: id }));
      })
    );

    const allStubs = stubResults.flat();

    if (DEV) {
      console.log(`[leads] stubs fetched: ${allStubs.length} across ${campaignIds.length} campaigns`);
    }

    if (allStubs.length === 0) {
      return NextResponse.json({ leads: [] });
    }

    // Step 2: collect unique contactIds, batch-fetch contacts
    const seenContactIds = new Set<string>();
    const uniqueContactIds: string[] = [];
    for (const stub of allStubs) {
      if (stub.contactId && !seenContactIds.has(stub.contactId)) {
        seenContactIds.add(stub.contactId);
        uniqueContactIds.push(stub.contactId);
      }
    }

    const contacts = await fetchContactsByIds(uniqueContactIds);
    const contactMap = new Map(contacts.map((c) => [c._id, c]));

    if (DEV) {
      console.log(`[leads] contacts resolved: ${contacts.length}`);
    }

    // Step 3: join stubs with contacts.
    // Deduplicate by contactId — if the same contact appears in multiple campaigns,
    // keep only their first occurrence (first campaign in the request order).
    const seenForDedup = new Set<string>();
    const leads: Lead[] = [];

    for (const stub of allStubs) {
      if (!stub.contactId || seenForDedup.has(stub.contactId)) continue;
      const contact = contactMap.get(stub.contactId);
      if (!contact) continue;
      seenForDedup.add(stub.contactId);

      const lead = normalizeContact(stub, contact);
      if (campaignNameMap[stub.campaignId]) {
        lead.campaignName = campaignNameMap[stub.campaignId];
      }
      leads.push(lead);
    }

    leads.sort((a, b) => a.fullName.localeCompare(b.fullName));

    return NextResponse.json({ leads });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
