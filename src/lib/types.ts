// Canonical types for the lemlist-sentiment-tool.
// Raw* types reflect what Lemlist actually returns.
// The normalized types are what the frontend consumes.

// ---------------------------------------------------------------------------
// Lemlist raw shapes (verified against real API 2026-03-13)
// ---------------------------------------------------------------------------

export interface LemlistCampaignRaw {
  _id: string;
  name: string;
  status: "running" | "paused" | "draft" | "ended" | "archived";
  archived?: true;       // present and true, or absent (never false)
  sequenceId?: string;
  labels?: string[];
  createdAt: string;     // ISO 8601
  createdBy: string;
  hasError?: boolean;
  errors?: string[];     // HTML strings — do not display raw
}

/** Raw lead stub from GET /campaigns/:id/leads (verified 2026-03-13).
 *  Default limit is 100; pass limit=10000 to get all leads.
 */
export interface LemlistLeadStub {
  _id: string;       // lead ID: lea_xxx
  contactId: string; // contact ID: ctc_xxx
  state: string;     // e.g. "emailsSent", "emailsReplied", "linkedinInviteAccepted"
}

/** Raw contact from GET /contacts?idsOrEmails=... (verified 2026-03-13). */
export interface LemlistContactRaw {
  _id: string;
  fullName?: string;
  email?: string;
  linkedinUrl?: string;
  unsubscribed: boolean;
  createdAt: string;
  createdBy?: string;
  ownerId?: string;
  teamId?: string;
  fields?: {
    firstName?: string;
    lastName?: string;
    company?: string;   // NOTE: "company", NOT "companyName"
    jobTitle?: string;
    phone?: string;
    phone1?: string;
    leadStatus?: string;
    [key: string]: unknown;
  };
  campaigns?: Array<{
    campaignId: string;
    campaignState: string;
    leadState: string;
    leadId: string;
  }>;
}

/**
 * Raw activity from GET /activities?leadId=... (verified 2026-03-13).
 * Also returned by GET /inbox/:contactId but with fewer fields.
 */
export interface LemlistActivityRaw {
  _id: string;
  type: string;           // "emailsSent" | "emailsReplied" | "linkedinSent" | "linkedinReplied" | "emailsOpened" | ...
  createdAt: string;      // ISO 8601
  leadId: string;
  contactId?: string;
  campaignId: string;
  campaignName?: string;
  // Sender / rep
  sendUserId?: string;
  sendUserName?: string;
  sendUserEmail?: string;
  sendUserLoginEmail?: string;
  // Lead metadata (duplicated from contact)
  leadEmail?: string;
  leadFirstName?: string;
  leadLastName?: string;
  leadCompanyName?: string;
  companyName?: string;
  companyDomain?: string;
  // Message content
  message?: string;       // HTML string — present on emailsSent, emailsReplied
  text?: string;          // Plain text — present on linkedinSent, sometimes linkedinReplied (often empty)
  subject?: string;       // Email subject
  fromEmail?: string;     // Set on inbound replies (emailsReplied) — the lead's email
  messageId?: string;     // RFC 5322 Message-ID
  emailId?: string;       // Lemlist internal email ref
  sequenceStep?: number;
  // Optional: everything else
  [key: string]: unknown;
}

/**
 * Raw inbox response from GET /inbox/:contactId (verified 2026-03-13).
 * Contains only message-type activities (emailsSent, emailsReplied, linkedinSent, linkedinReplied).
 * Key difference from /activities: includes actual message body text.
 */
export interface LemlistInboxRaw {
  data: LemlistActivityRaw[];
}

// ---------------------------------------------------------------------------
// Normalized UI types
// ---------------------------------------------------------------------------

export interface Campaign {
  id: string;
  name: string;
  status: string;
  createdAt?: string;
}

export interface Lead {
  id: string;           // lea_xxx
  contactId: string;    // ctc_xxx
  campaignId: string;
  campaignName?: string;
  state: string;
  fullName: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  company?: string;     // from fields.company — often absent
  jobTitle?: string;
  linkedinUrl?: string;
}

/**
 * A single normalized message in the conversation thread.
 * Direction is derived from activity type, not from an explicit field.
 */
export interface ThreadMessage {
  id?: string;                              // messageId
  type: string;                             // raw activity type
  direction: "inbound" | "outbound";        // derived: *Replied → inbound, *Sent → outbound
  text: string;                             // stripped plain text (HTML stripped for emails)
  createdAt: string;
  from?: string;                            // lead's email for inbound, rep name for outbound
  representative?: string;                  // sendUserName
  subject?: string;
}

/**
 * Fully normalized lead detail result.
 * Populated from /inbox/:contactId + /activities?leadId=...
 */
export interface LeadDetailResult {
  lead: {
    id: string;
    contactId: string;
    campaignId?: string;
    campaignName?: string;
    fullName: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    company?: string;
    companyDomain?: string;        // derived from email domain if not available
    jobTitle?: string;
    linkedinUrl?: string;
  };
  hasReplies: boolean;
  latestInboundReplyText?: string;
  latestInboundReplyAt?: string;
  latestInboundReplyFrom?: string;
  lastContactedAt?: string;
  lastContactedRepresentative?: string;
  fullThreadText: string;            // all messages joined for AI prompt
  messages: ThreadMessage[];
  state: "ready" | "no_reply" | "no_contact" | "error";
}

// ---------------------------------------------------------------------------
// Sentiment analysis types
// ---------------------------------------------------------------------------

/**
 * Sentiment label derived from score:
 *   0–2 → negative | 3 → neutral | 4–5 → positive | null score → no_reply
 */
export type SentimentLabel = "negative" | "neutral" | "positive" | "no_reply";

/**
 * Structured result from OpenAI sentiment analysis.
 * score is null when there is no inbound reply to analyze.
 */
export interface SentimentAnalysisResult {
  score: number | null;               // integer 0–5, or null for no_reply
  label: SentimentLabel;
  reasoning: string;                  // 1–3 sentences
  actionPlan: [string, string, string]; // exactly 3 action items
}

/**
 * Combined result returned by POST /api/analyze (single lead).
 * Contains both the normalized lead detail and the AI analysis.
 */
export interface LeadAnalysisResult {
  leadDetail: LeadDetailResult;
  analysis: SentimentAnalysisResult;
}

/**
 * Per-lead record returned by POST /api/analyze-batch.
 * Includes leadId for stable keying in batch results.
 * cached=true means the result was served from in-memory cache.
 */
export interface LeadAnalysisRecord {
  leadId: string;
  leadDetail: LeadDetailResult;
  analysis: SentimentAnalysisResult;
  cached?: boolean;
}

/**
 * Entry stored in the server-side analysis cache.
 * Key is a SHA-256 hex digest of stable analysis inputs.
 */
export interface CachedAnalysisEntry {
  key: string;
  createdAt: string;    // ISO 8601
  leadDetail: LeadDetailResult;
  analysis: SentimentAnalysisResult;
}

/**
 * Company-level sentiment label — extends SentimentLabel with "mixed"
 * for companies where leads have divergent scores.
 */
export type CompanySentimentLabel =
  | "negative"
  | "neutral"
  | "positive"
  | "mixed"
  | "no_reply";

/**
 * Company-level rollup derived on the client from LeadAnalysisRecord[].
 * Never fetched from the server — always computed from batch results.
 */
export interface CompanyAnalysisSummary {
  companyKey: string;
  companyName: string;
  companyDomain?: string;
  leadCount: number;
  analyzedLeadCount: number;     // leads with score !== null
  noReplyCount: number;
  averageScore: number | null;   // null when all leads have no_reply
  sentimentLabel: CompanySentimentLabel;
  topActionPlan: [string, string, string];
  leads: LeadAnalysisRecord[];
}

// ---------------------------------------------------------------------------
// Apollo / Auto-Prospect types (Step 9A)
// ---------------------------------------------------------------------------

/** Raw person shape returned by Apollo People Search API. */
export interface ApolloPersonRaw {
  id: string;
  first_name?: string;
  last_name?: string;
  last_name_obfuscated?: string;  // Apollo returns this instead of last_name in search results
  name?: string;
  title?: string;
  headline?: string;
  seniority?: string;
  departments?: string[];
  organization?: {
    name?: string;
    website_url?: string;
    primary_domain?: string;
  };
  linkedin_url?: string;
  linkedin_profile_url?: string;
  city?: string;
  state?: string;
  country?: string;
  [key: string]: unknown;
}

/** Normalized scored prospect returned by the auto-prospect feature. */
export interface ProspectedLead {
  id: string;
  name: string;
  title?: string;
  company?: string;
  companyDomain?: string;
  apolloUrl: string;    // https://app.apollo.io/#/people/{id}
  seniority?: string;
  department?: string;
  location?: string;
  score: number;        // 0–100
  scoreReason: string;
}

// ---------------------------------------------------------------------------
// API response envelopes
// ---------------------------------------------------------------------------

export interface CampaignsApiResponse {
  campaigns: Campaign[];
}

export interface LeadsApiResponse {
  leads: Lead[];
}

export interface LeadDetailApiResponse {
  detail: LeadDetailResult;
}

export interface AnalyzeApiResponse {
  leadDetail: LeadDetailResult;
  analysis: SentimentAnalysisResult;
}

export interface BatchAnalyzeApiResponse {
  results: LeadAnalysisRecord[];
  errors: Array<{ leadId: string; message: string }>;
}

export interface ApiError {
  error: string;
}

// ---------------------------------------------------------------------------
// Action Queue types (Step 8)
// ---------------------------------------------------------------------------

export type QueuePriority = "high" | "medium" | "low";

export type QueueAction =
  | "reply_now"
  | "send_breakup_email"
  | "book_meeting"
  | "nurture_later"
  | "hand_off_to_ae"
  | "suppress_from_campaign"
  | "research_before_follow_up";

export type QueueItemType = "lead" | "company";

export interface ActionQueueItem {
  id: string;
  type: QueueItemType;
  leadId?: string;
  companyKey?: string;
  companyName?: string;
  companyDomain?: string;
  title: string;
  subtitle?: string;
  priority: QueuePriority;
  action: QueueAction;
  reason: string;
  sentimentLabel?: string;
  score?: number | null;
  lastContactedAt?: string;
  daysSinceLastContact?: number | null;
  createdAt: string;
  source: "manual" | "automatic";
  status: "open" | "done" | "snoozed";
}
