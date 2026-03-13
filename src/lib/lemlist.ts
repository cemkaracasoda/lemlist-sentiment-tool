// Lemlist API client — server-side only, never import in client components.
// Auth: HTTP Basic, empty username, API key as password.
// Base URL: https://api.lemlist.com/api

import type {
  LemlistLeadStub,
  LemlistContactRaw,
  LemlistActivityRaw,
  LemlistInboxRaw,
} from "./types";

const BASE_URL = "https://api.lemlist.com/api";
const PAGE_SIZE = 100;
const CONTACT_BATCH_SIZE = 100;
const DEV = process.env.NODE_ENV === "development";

function getApiKey(): string {
  const key = process.env.LEMLIST_API_KEY;
  if (!key) throw new Error("LEMLIST_API_KEY is not set");
  return key;
}

function authHeader(): HeadersInit {
  const encoded = Buffer.from(`:${getApiKey()}`).toString("base64");
  return { Authorization: `Basic ${encoded}` };
}

const MAX_RETRIES = 4;
const RETRY_BASE_MS = 1500; // 1.5s → 3s → 6s → 12s

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Low-level fetch helper. Throws on non-2xx. Retries on 429 with exponential backoff. */
async function lemlistFetch(
  path: string,
  params: Record<string, string | number> = {}
): Promise<unknown> {
  const url = new URL(`${BASE_URL}${path}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }

  let attempt = 0;
  while (true) {
    const res = await fetch(url.toString(), {
      headers: authHeader(),
      cache: "no-store",
    });

    if (DEV) {
      console.log(`[lemlist] ${path} → ${res.status}${attempt > 0 ? ` (attempt ${attempt + 1})` : ""}`);
    }

    if (res.status === 429 && attempt < MAX_RETRIES) {
      const delay = RETRY_BASE_MS * Math.pow(2, attempt);
      if (DEV) console.log(`[lemlist] 429 on ${path}, retrying in ${delay}ms…`);
      await sleep(delay);
      attempt++;
      continue;
    }

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Lemlist ${res.status} on ${path}: ${body}`);
    }

    return res.json();
  }
}

/** Paginated fetch for endpoints that return bare arrays (campaigns only). */
async function fetchAllPages(path: string): Promise<unknown[]> {
  const results: unknown[] = [];
  let offset = 0;

  while (true) {
    const page = await lemlistFetch(path, { limit: PAGE_SIZE, offset });
    if (!Array.isArray(page)) break;
    results.push(...page);
    if (page.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return results;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function fetchCampaigns(): Promise<unknown[]> {
  return fetchAllPages("/campaigns");
}

/**
 * Lead stubs for a campaign.
 * The endpoint has a default limit of 100. We pass a high limit to get all leads.
 * Offset is ignored by this endpoint so we cannot paginate — one call must cover all.
 */
export async function fetchLeadStubs(campaignId: string): Promise<LemlistLeadStub[]> {
  const data = await lemlistFetch(`/campaigns/${campaignId}/leads`, { limit: 10000 });
  if (!Array.isArray(data)) return [];
  return data as LemlistLeadStub[];
}

/**
 * Batch-fetch contacts by ctc_xxx IDs.
 * GET /contacts?idsOrEmails=ctc_1,ctc_2,...
 */
export async function fetchContactsByIds(
  contactIds: string[]
): Promise<LemlistContactRaw[]> {
  if (contactIds.length === 0) return [];

  const results: LemlistContactRaw[] = [];

  for (let i = 0; i < contactIds.length; i += CONTACT_BATCH_SIZE) {
    const batch = contactIds.slice(i, i + CONTACT_BATCH_SIZE);
    const url = new URL(`${BASE_URL}/contacts`);
    url.searchParams.set("idsOrEmails", batch.join(","));

    const res = await fetch(url.toString(), {
      headers: authHeader(),
      cache: "no-store",
    });

    if (DEV) {
      console.log(`[lemlist] /contacts batch ${Math.floor(i / CONTACT_BATCH_SIZE) + 1} → ${res.status}`);
    }

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Lemlist ${res.status} on /contacts: ${body}`);
    }

    const data = await res.json();
    if (Array.isArray(data)) {
      results.push(...(data as LemlistContactRaw[]));
    }
  }

  return results;
}

/**
 * All activities for a lead (enriched metadata, but no message body text).
 * GET /activities?leadId=lea_xxx
 * Includes: emailsSent, emailsReplied, emailsOpened, linkedinInviteDone,
 *   linkedinInviteAccepted, linkedinReplied, conditionChosen, etc.
 * Fields: sendUserName, companyName, companyDomain, leadEmail, createdAt, etc.
 */
export async function fetchLeadActivities(
  leadId: string
): Promise<LemlistActivityRaw[]> {
  const data = await lemlistFetch("/activities", { leadId });
  if (!Array.isArray(data)) return [];
  if (DEV) {
    const types = [...new Set((data as LemlistActivityRaw[]).map((a) => a.type))];
    console.log(`[lemlist] activities for ${leadId}: ${data.length} items, types=${types.join(",")}`);
  }
  return data as LemlistActivityRaw[];
}

/**
 * Inbox messages for a contact — the only source of actual message text.
 * GET /inbox/:contactId
 * Returns { data: [...] } with emailsSent, emailsReplied, linkedinSent, linkedinReplied.
 * LinkedIn reply text is often empty — only email replies have reliable body content.
 */
export async function fetchInboxMessages(
  contactId: string
): Promise<LemlistActivityRaw[]> {
  const data = await lemlistFetch(`/inbox/${contactId}`);
  // Response shape: { data: [...] }
  const items =
    data &&
    typeof data === "object" &&
    !Array.isArray(data) &&
    Array.isArray((data as LemlistInboxRaw).data)
      ? (data as LemlistInboxRaw).data
      : [];

  if (DEV) {
    const types = [...new Set(items.map((a) => a.type))];
    console.log(`[lemlist] inbox for ${contactId}: ${items.length} items, types=${types.join(",")}`);
  }

  return items;
}
