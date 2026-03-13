// Shared lead-detail normalization helper.
// Used by both /api/lead-detail and /api/analyze to avoid duplicating logic.
// Never import this in client components.

import type {
  Lead,
  LemlistActivityRaw,
  LeadDetailResult,
  ThreadMessage,
} from "./types";
import { stripHtml, emailDomain } from "./utils";

// Activity types that carry an inbound message from the lead
export const INBOUND_TYPES = new Set([
  "emailsReplied",
  "linkedinReplied",
  "emailsNotInterested",
  "linkedinNotInterested",
]);

// Activity types that carry an outbound message from the rep
export const OUTBOUND_TYPES = new Set([
  "emailsSent",
  "linkedinSent",
  "linkedinInviteDone",
]);

function extractText(activity: LemlistActivityRaw): string {
  if (activity.message) return stripHtml(activity.message as string);
  if (activity.text) return (activity.text as string).trim();
  return "";
}

function normalizeMessage(activity: LemlistActivityRaw): ThreadMessage | null {
  const isInbound = INBOUND_TYPES.has(activity.type);
  const isOutbound = OUTBOUND_TYPES.has(activity.type);
  if (!isInbound && !isOutbound) return null;

  const text = extractText(activity);
  if (!text) return null; // skip empty messages (common for LinkedIn replies)

  return {
    id: activity.messageId,
    type: activity.type,
    direction: isInbound ? "inbound" : "outbound",
    text,
    createdAt: activity.createdAt,
    from: isInbound
      ? (activity.fromEmail ?? activity.leadEmail)
      : activity.sendUserName,
    representative: activity.sendUserName,
    subject: activity.subject,
  };
}

/**
 * Build a normalized LeadDetailResult from raw Lemlist API responses.
 * @param leadId    - lea_xxx
 * @param contactId - ctc_xxx (can be empty string if unknown; state will be no_contact)
 * @param activities  - from GET /activities?leadId=
 * @param inboxMessages - from GET /inbox/:contactId
 * @param leadMeta  - optional Lead object from frontend (enriches name/company/email)
 */
export function buildLeadDetail(
  leadId: string,
  contactId: string,
  activities: LemlistActivityRaw[],
  inboxMessages: LemlistActivityRaw[],
  leadMeta?: Lead | null
): LeadDetailResult {
  // Normalize inbox messages into ThreadMessage[]
  // Inbox is sorted newest-first; reverse to get chronological order
  const messages: ThreadMessage[] = [...inboxMessages]
    .reverse()
    .map(normalizeMessage)
    .filter((m): m is ThreadMessage => m !== null);

  // Identify inbound messages
  const inboundMessages = messages.filter((m) => m.direction === "inbound");
  const hasReplies = inboundMessages.length > 0;

  // Latest inbound reply
  const latestInbound = inboundMessages.at(-1);

  // Last contacted: latest activity by createdAt
  const sorted = [...activities].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const latestActivity = sorted[0];

  // Representative: prefer latest outbound message, fall back to latest activity
  const latestOutbound = [...messages]
    .reverse()
    .find((m) => m.direction === "outbound");
  const representative =
    latestOutbound?.representative ?? latestActivity?.sendUserName;

  // Build full thread text for AI prompt
  const fullThreadText = messages
    .map((m) => {
      const label =
        m.direction === "inbound"
          ? `[LEAD - ${m.from ?? "lead"}]`
          : `[REP - ${m.representative ?? "rep"}]`;
      const ts = m.createdAt ? ` (${m.createdAt.slice(0, 10)})` : "";
      return `${label}${ts}:\n${m.text}`;
    })
    .join("\n\n---\n\n");

  // Derive lead metadata: prefer leadMeta, fall back to activity fields
  const activityMeta = activities[0] ?? {};
  const email = leadMeta?.email ?? activityMeta.leadEmail;
  const company =
    leadMeta?.company ??
    activityMeta.leadCompanyName ??
    activityMeta.companyName;

  return {
    lead: {
      id: leadId,
      contactId,
      campaignId: leadMeta?.campaignId ?? activityMeta.campaignId,
      campaignName: leadMeta?.campaignName ?? activityMeta.campaignName,
      fullName:
        leadMeta?.fullName ||
        [activityMeta.leadFirstName, activityMeta.leadLastName]
          .filter(Boolean)
          .join(" ") ||
        email ||
        "Unknown",
      firstName: leadMeta?.firstName ?? activityMeta.leadFirstName,
      lastName: leadMeta?.lastName ?? activityMeta.leadLastName,
      email,
      company,
      companyDomain: activityMeta.companyDomain ?? emailDomain(email),
      jobTitle: leadMeta?.jobTitle,
      linkedinUrl: leadMeta?.linkedinUrl,
    },
    hasReplies,
    latestInboundReplyText: latestInbound?.text,
    latestInboundReplyAt: latestInbound?.createdAt,
    latestInboundReplyFrom: latestInbound?.from,
    lastContactedAt: latestActivity?.createdAt,
    lastContactedRepresentative: representative,
    fullThreadText: fullThreadText || "No conversation recorded.",
    messages,
    state:
      messages.length === 0
        ? "no_contact"
        : hasReplies
        ? "ready"
        : "no_reply",
  };
}
