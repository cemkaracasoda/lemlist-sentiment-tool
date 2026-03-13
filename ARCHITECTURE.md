# ARCHITECTURE.md — Lemlist Sentiment Tool

> Single source of truth for all Claude sessions working on this project.
> Update this file as the implementation evolves.

---

## 1. Project Goal

A local web app that pulls leads from Lemlist campaigns and uses OpenAI to analyze the sentiment and engagement quality of each lead — giving sales reps a quick read on who is warm, cold, or disengaged.

---

## 2. MVP Scope

- Fetch all campaigns from Lemlist API
- Multi-select campaigns via checkbox UI
- Fetch leads across selected campaigns
- Select leads (multi-select with search)
- Fetch full lead detail: conversation thread, reply status, rep metadata
- Single OpenAI sentiment analysis per lead
- Display result in a clean card UI

---

## 3. Non-Goals (for MVP)

- Batch analysis of many leads simultaneously
- Company-level grouping
- Persistent storage / database
- User authentication
- Production deployment
- Email sending or Lemlist write operations

---

## 4. Tech Stack

| Layer      | Technology                       |
|------------|----------------------------------|
| Framework  | Next.js 15 (App Router)          |
| Language   | TypeScript (strict)              |
| Styling    | Tailwind CSS v4                  |
| AI         | OpenAI Chat Completions API      |
| CRM Data   | Lemlist REST API v1              |
| Runtime    | Node.js (local only)             |

---

## 5. Environment Variables

| Variable           | Required | Description                                  |
|--------------------|----------|----------------------------------------------|
| `LEMLIST_API_KEY`  | Yes      | Lemlist API key (Basic Auth, empty username) |
| `OPENAI_API_KEY`   | Yes      | OpenAI secret key                            |
| `OPENAI_MODEL`     | No       | OpenAI model ID, defaults to `gpt-4o-mini`   |

---

## 6. External APIs and Endpoints

### Lemlist API (`https://api.lemlist.com/api`)

Auth: HTTP Basic — username empty, password = API key. No version param needed anywhere.

| Endpoint                                       | Method | Description |
|------------------------------------------------|--------|-------------|
| `/campaigns`                                   | GET    | All campaigns. Paginated (limit+offset). Bare array. |
| `/campaigns/:id/leads`                         | GET    | Lead stubs. No pagination — all returned at once. |
| `/contacts?idsOrEmails=ctc_1,...`              | GET    | Batch-fetch contact details. Bare array. |
| `/activities?leadId=lea_xxx`                   | GET    | All activity events for a lead. Rich metadata. Bare array. |
| `/inbox/:contactId`                            | GET    | Message thread for a contact. Returns `{ data: [...] }`. |

#### `/campaigns` (verified Step 2)
Bare array. Fields: `_id`, `name`, `status`, `archived?` (absent when false), `createdAt`, `labels[]`, `errors[]` (HTML).
Paginated. 631 total in this account.

#### `/campaigns/:id/leads` (verified Step 3)
Bare array: `{ _id, contactId, state }`. Default limit is 100 — must pass `limit=10000` to get all leads. Offset is ignored (cannot paginate).

#### `/contacts?idsOrEmails=...` (verified Step 3)
Bare array. Fields: `_id`, `fullName`, `email`, `linkedinUrl`, `fields.company` (NOT `companyName`), `fields.jobTitle`, etc.

#### `/activities?leadId=...` (verified Step 4)
Bare array. One entry per event: emailsSent, emailsReplied, emailsOpened, linkedinInviteDone, linkedinInviteAccepted, linkedinReplied, conditionChosen, etc.
Key fields: `type`, `createdAt`, `sendUserName`, `sendUserEmail`, `leadEmail`, `leadFirstName`, `leadLastName`, `leadCompanyName`, `companyName`, `companyDomain`.
Does NOT include message body text.

#### `/inbox/:contactId` (verified Step 4)
Returns `{ data: [...activities] }` — subset of activities that have message content.
Only message types: `emailsSent`, `emailsReplied`, `linkedinSent`, `linkedinReplied`.

**Email messages:** body in `message` field (HTML — must strip tags). `fromEmail` set on inbound.
**LinkedIn messages:** body in `message` field for outbound; `text` field for replies (often empty — Lemlist does not reliably capture LinkedIn reply text).

Direction is derived from `type`:
- Inbound: `emailsReplied`, `linkedinReplied`, `emailsNotInterested`, `linkedinNotInterested`
- Outbound: `emailsSent`, `linkedinSent`, `linkedinInviteDone`

### OpenAI API (`https://api.openai.com/v1`)

| Endpoint            | Method | Description                          |
|---------------------|--------|--------------------------------------|
| `/chat/completions` | POST   | Sentiment analysis in JSON mode      |

---

## 7. Data Model

### Raw Lemlist types (verified)

```ts
LemlistCampaignRaw  { _id, name, status, archived?, sequenceId?, labels?, createdAt, createdBy, hasError?, errors? }
LemlistLeadStub     { _id, contactId, state }
LemlistContactRaw   { _id, fullName?, email?, linkedinUrl?, unsubscribed, fields?: { company?, jobTitle?, ... }, campaigns? }
LemlistActivityRaw  { _id, type, createdAt, leadId, contactId?, campaignId, sendUserName?, sendUserEmail?,
                      leadEmail?, leadFirstName?, leadLastName?, leadCompanyName?, companyName?, companyDomain?,
                      message? (HTML), text?, subject?, fromEmail?, messageId?, ... }
LemlistInboxRaw     { data: LemlistActivityRaw[] }
```

### Normalized UI types

```ts
Campaign         { id, name, status, createdAt? }
Lead             { id (lea_xxx), contactId (ctc_xxx), campaignId, campaignName?, state,
                   fullName, firstName?, lastName?, email?, company?, jobTitle?, linkedinUrl? }
ThreadMessage    { id?, type, direction: "inbound"|"outbound", text, createdAt, from?, representative?, subject? }
LeadDetailResult {
  lead: { id, contactId, campaignId?, campaignName?, fullName, email?, company?, companyDomain?, jobTitle?, linkedinUrl? }
  hasReplies: boolean
  latestInboundReplyText?: string
  latestInboundReplyAt?: string
  latestInboundReplyFrom?: string
  lastContactedAt?: string
  lastContactedRepresentative?: string
  fullThreadText: string           // for AI prompt
  messages: ThreadMessage[]
  state: "ready"|"no_reply"|"no_contact"|"error"
}
SentimentLabel   "negative" | "neutral" | "positive" | "no_reply"
SentimentAnalysisResult {
  score: number | null        // integer 0–5, or null for no_reply
  label: SentimentLabel
  reasoning: string           // 1–3 sentences
  actionPlan: [string, string, string]  // exactly 3 items
}
LeadAnalysisResult {
  leadDetail: LeadDetailResult
  analysis: SentimentAnalysisResult
}
```

---

## 8. End-to-End Data Flow

```
Browser (page.tsx)
  │
  ├─► GET /api/campaigns
  │     └─ fetchCampaigns() → paginate all pages → normalize → filter archived → sort
  │
  ├─► GET /api/leads?campaignIds=...&campaignNames=...
  │     ├─ fetchLeadStubs(id) × N campaigns (parallel)
  │     ├─ fetchContactsByIds(uniqueContactIds) in batches of 100
  │     └─ join, dedupe by contactId, sort by fullName
  │
  ├─► GET /api/lead-detail?leadId=&contactId=&lead=
  │     ├─ fetchLeadActivities(leadId) — metadata, rep info, company
  │     ├─ fetchInboxMessages(contactId) — message bodies (parallel)
  │     ├─ normalizeMessage() per inbox item → ThreadMessage[]
  │     ├─ derive direction from type (inbound/outbound)
  │     ├─ extract text: strip HTML from `message`; use `text` for LinkedIn
  │     ├─ determine state: ready / no_reply / no_contact
  │     └─ return LeadDetailResult
  │
  └─► POST /api/analyze  { leadId: string }
        ├─ fetchLeadActivities(leadId) → derive contactId
        ├─ fetchInboxMessages(contactId)
        ├─ buildLeadDetail() → LeadDetailResult
        ├─ if no_reply / no_contact / no latestInboundReplyText → short-circuit with NO_REPLY_ANALYSIS
        └─ runSentimentAnalysis() → buildSentimentPrompt() → OpenAI → SentimentAnalysisResult
           return: { leadDetail, analysis }
```

---

## 9. File Structure

```
src/
├── app/
│   ├── page.tsx                  # Main UI — fetches campaigns, leads, detail
│   ├── layout.tsx
│   ├── globals.css
│   └── api/
│       ├── campaigns/route.ts    # ✅ Real
│       ├── leads/route.ts        # ✅ Real — two-step join
│       ├── lead-detail/route.ts  # ✅ Real — activities + inbox, LeadDetailResult
│       └── analyze/route.ts      # ✅ Real — accepts { leadId }, derives contactId, returns LeadAnalysisResult
├── components/
│   ├── CampaignSelector.tsx      # ✅ Multi-select + search
│   ├── LeadSelector.tsx          # ✅ Leads/Companies tab switcher; multi-select + search
│   ├── CompanySelector.tsx       # ✅ Company-grouped view; checkbox per company
│   └── AnalysisResultCard.tsx    # ✅ Full result card: score badge, reasoning, action plan, collapsible thread
└── lib/
    ├── types.ts                  # ✅ All verified raw + normalized types (incl. SentimentAnalysisResult, LeadAnalysisResult)
    ├── lemlist.ts                # ✅ fetchCampaigns, fetchLeadStubs, fetchContactsByIds,
    │                             #     fetchLeadActivities, fetchInboxMessages
    ├── lead-detail.ts            # ✅ buildLeadDetail() — shared normalization helper
    ├── openai.ts                 # ✅ runSentimentAnalysis(LeadDetailResult) → SentimentAnalysisResult
    ├── prompts.ts                # ✅ buildSentimentPrompt() — rubric-based, primary signal = latest reply
    └── utils.ts                  # ✅ stripHtml, emailDomain, sentimentColor, getInitials
```

---

## 10. Selection State Model

### Single source of truth

`selectedLeadIds: string[]` in `page.tsx` is the only selection state. Both the Leads view and Companies view read from and write to this same array.

### Company grouping

`companyGroups: CompanyGroup[]` is derived via `useMemo` inside `LeadSelector` — never stored, never fetched separately.

Grouping key priority:
1. `lead.company` (trimmed, lowercased) — company name from contact fields
2. `emailDomain(lead.email)` — derived from email address
3. `"unknown"` fallback

Display name priority: `lead.company` → email domain → `"Unknown Company"`.

Leads sharing the same normalized company name are grouped together regardless of campaign.

### Cross-view synchronization

| Action | Effect |
|--------|--------|
| Check company checkbox | Adds all company lead IDs to `selectedLeadIds` |
| Uncheck company checkbox | Removes all company lead IDs from `selectedLeadIds` |
| Check/uncheck individual lead | Toggles that single lead ID |
| Switch tab (Leads ↔ Companies) | No state change — only `activeView` toggles |
| Company checkbox state | `checked` = all leads selected; `indeterminate` = some selected |

---

## 11. Sentiment Analysis Contract

### OpenAI model
Default: `gpt-4.1-mini`. Override with `OPENAI_MODEL` env var.

### POST /api/analyze

**Request body:** `{ "leadId": "lea_xxx" }`

**Server flow:**
1. Fetch `/activities?leadId=` → derive `contactId` from first activity that has it
2. Fetch `/inbox/:contactId` (skipped if no `contactId`)
3. Build `LeadDetailResult` via `buildLeadDetail()`
4. If `state === "no_reply" | "no_contact"` or `latestInboundReplyText` is absent → return `NO_REPLY_ANALYSIS` (no OpenAI call)
5. Otherwise call `runSentimentAnalysis(leadDetail)` → OpenAI → `SentimentAnalysisResult`

**Response body (200):**
```json
{
  "leadDetail": { ...LeadDetailResult },
  "analysis": {
    "score": 0–5 or null,
    "label": "negative" | "neutral" | "positive" | "no_reply",
    "reasoning": "...",
    "actionPlan": ["...", "...", "..."]
  }
}
```

**Error response (400/500):** `{ "error": "..." }` — never includes raw model output.

### Score-to-label normalization

| Score | Label |
|-------|-------|
| null  | `no_reply` |
| 0–2   | `negative` |
| 3     | `neutral` |
| 4–5   | `positive` |

### No-reply short-circuit

When `latestInboundReplyText` is absent (state = `no_reply` or `no_contact`), the route returns a static `NO_REPLY_ANALYSIS` object without calling OpenAI. The `leadDetail` is still returned so the card can display lead metadata.

### Current limitation
Only the **first selected lead** is analyzed per button click. Batch analysis is the next step.

---

## 12. Current Assumptions

- LinkedIn reply text is often absent — Lemlist does not reliably capture LinkedIn reply bodies; only email replies have `message` content
- `companyDomain` is available on some activities; falls back to `emailDomain(email)`
- The inbox endpoint returns messages newest-first (reversed for chronological display)
- `activities` endpoint is always available even when `inbox` returns nothing

---

## 13. Known Issues / Risks

| Issue | Risk | Notes |
|-------|------|-------|
| LinkedIn reply text absent | Medium | `linkedinReplied` activities rarely have body text — prompt will show "no reply text" |
| Garbled characters in reply text | Low | Some emails show UTF-8 encoding issues (e.g. `Société → SociÃ©tÃ©`) — Lemlist API issue |
| `fullThreadText` for AI prompt | ~~Low~~ | ✅ Fixed — `buildSentimentPrompt` now uses `fullThreadText` |
| analyze route still uses old `LeadDetail` type | ~~Medium~~ | ✅ Fixed — route now accepts `{ leadId }` and builds `LeadDetailResult` internally |
| `openai` npm package not installed | Low | Using raw fetch — switch to SDK before production |

---

## 14. Analysis Cache (Step 7)

### Strategy
Server-side in-memory `Map` in `src/lib/analysis-cache.ts`. Shared across all requests within the same Node.js process lifetime (i.e. until the dev server restarts). No TTL, no eviction, no persistence.

### Cache key derivation
SHA-256 hex digest (first 32 chars) of:
```json
{
  "leadId": "lea_xxx",
  "replyText": "...",       // latestInboundReplyText or null
  "replyAt": "...",         // latestInboundReplyAt or null
  "contactedAt": "..."      // lastContactedAt or null
}
```
The key changes whenever the lead's latest reply text, reply timestamp, or last-contacted timestamp changes — ensuring stale cached results are never returned after new activity.

### Cache hit behavior
1. Lemlist activities and inbox are still fetched (needed to build `leadDetail` to form the key)
2. If a cache entry exists for the key: return immediately with `cached: true` — OpenAI is **not** called
3. If no cache entry: call OpenAI, store result, return with `cached: false`
4. No-reply results are also cached (avoids repeated no-op checks on unchanged leads)

### Cache miss causes
- First time a lead is analyzed in this process
- Lead received a new inbound reply (different `replyText` or `replyAt`)
- Lead was re-contacted (different `lastContactedAt`)
- Dev server restarted

### Exposed API on `LeadAnalysisRecord`
```ts
interface LeadAnalysisRecord {
  leadId: string
  leadDetail: LeadDetailResult
  analysis: SentimentAnalysisResult
  cached?: boolean   // true = served from cache, false = fresh OpenAI call
}
```
Cache keys are **never** sent to the client.

### Current limitations
- Memory only: cache is lost on server restart
- No size limit: unbounded growth if many leads are analyzed in one session
- No TTL: a cached result will be reused indefinitely until the key changes
- No shared state: each worker process has its own cache (irrelevant for local dev, matters if deployed with multiple instances)

---

## 15. localStorage Persistence (Step 7)

### Keys
| Key | Contents |
|-----|----------|
| `lemlistSentiment.latestLeadResults` | `LeadAnalysisRecord[]` — most recent batch results |

### Behavior
- Results are saved to `localStorage` immediately after a successful batch analysis
- On next page load, saved results are restored and displayed without re-triggering any API calls
- Restored results are marked with a "Restored" pill badge in the results UI
- Loading states, errors, and campaign/lead selections are **not** persisted
- `localStorage.setItem` failures (quota exceeded, SSR) are silently swallowed

---

## 16. CSV Export (Step 7)

### Lead Results CSV (`lemlist_leads_YYYYMMDD_HHMM.csv`)

| Column | Source |
|--------|--------|
| `leadId` | `record.leadId` |
| `fullName` | `lead.fullName` |
| `email` | `lead.email` |
| `companyName` | `lead.company` |
| `companyDomain` | `lead.companyDomain` |
| `campaignId` | `lead.campaignId` |
| `campaignName` | `lead.campaignName` |
| `state` | `leadDetail.state` |
| `hasReplies` | `leadDetail.hasReplies` |
| `latestInboundReplyAt` | `leadDetail.latestInboundReplyAt` |
| `lastContactedAt` | `leadDetail.lastContactedAt` |
| `lastContactedRepresentative` | `leadDetail.lastContactedRepresentative` |
| `score` | `analysis.score` |
| `label` | `analysis.label` |
| `reasoning` | `analysis.reasoning` |
| `actionPlan1–3` | `analysis.actionPlan[0–2]` |
| `cached` | `record.cached` |

### Company Summaries CSV (`lemlist_companies_YYYYMMDD_HHMM.csv`)

| Column | Source |
|--------|--------|
| `companyKey` | derived key (domain or normalized name) |
| `companyName` | display name |
| `companyDomain` | email domain |
| `leadCount` | total leads in group |
| `analyzedLeadCount` | leads with non-null score |
| `noReplyCount` | leads with null score |
| `averageScore` | weighted average, 1 decimal |
| `sentimentLabel` | company-level label (incl. "mixed") |
| `topAction1–3` | best lead's action plan |
| `leadNames` | semicolon-separated list of all lead full names |

### Implementation
- Pure browser: `Blob` → `URL.createObjectURL` → `<a download>` click → `revokeObjectURL`
- All special chars escaped per RFC 4180 (double-quote wrapping)
- Exported from already-analyzed client-side state — no additional API calls

---

## 17. Build Log / Implementation Status

| Date       | Step | Status | Notes |
|------------|------|--------|-------|
| 2026-03-13 | 1    | ✅ Done | Project scaffold |
| 2026-03-13 | 2    | ✅ Done | Real campaign fetching |
| 2026-03-13 | 3    | ✅ Done | Real lead fetching (two-step join) |
| 2026-03-13 | 4    | ✅ Done | Real lead detail: inbox + activities, LeadDetailResult |
| 2026-03-13 | 5    | ✅ Done | OpenAI analysis: rubric-based scoring, no-reply short-circuit, LeadAnalysisResult card |
| 2026-03-13 | 6    | ✅ Done | Batch analysis: analyze-batch route, company summaries, batch UI |
| 2026-03-13 | 7    | ✅ Done | Cache (in-memory, key-stable), localStorage restore, CSV export (leads + companies) |

### Step 4 findings (2026-03-13)
- `/inbox/:contactId` (not `/inbox?userId=...`) is the correct message endpoint
- Inbox returns `{ data: [...] }` — not a bare array
- Direction derived from `type` — no explicit direction field
- Email reply text lives in `message` (HTML); LinkedIn messages in `message` for outbound, `text` for inbound (often empty)
- `fromEmail` is set on email inbound replies; LinkedIn replies have no `fromEmail`
- `/activities?leadId=...` does NOT contain message body text — only metadata
- `companyName` / `leadCompanyName` available from activities — supplements `fields.company` which is often absent on contacts
- State machine: messages.length === 0 → "no_contact"; inbound.length === 0 → "no_reply"; inbound.length > 0 → "ready"

---

## 18. Action Queue (Step 8A)

### Page
`/action-queue` (`src/app/action-queue/page.tsx`) — standalone working view for reps. Linked from the main nav.

### Data model

```ts
type QueuePriority = "high" | "medium" | "low"
type QueueAction   = "reply_now" | "send_breakup_email" | "book_meeting" | "nurture_later"
                   | "hand_off_to_ae" | "suppress_from_campaign" | "research_before_follow_up"
type QueueItemType = "lead" | "company"

interface ActionQueueItem {
  id: string                       // leadId + timestamp + random suffix
  type: QueueItemType
  leadId?: string
  title: string                    // lead.fullName
  subtitle?: string                // "company · email"
  priority: QueuePriority
  action: QueueAction
  reason: string
  sentimentLabel?: string
  score?: number | null
  lastContactedAt?: string
  daysSinceLastContact?: number | null
  createdAt: string
  source: "manual" | "automatic"
  status: "open" | "done" | "snoozed"
}
```

### localStorage key
`lemlistSentiment.actionQueue` — persists `ActionQueueItem[]`.

### Sentiment → action/priority mapping

| Score | Label | Default action | Priority |
|-------|-------|----------------|----------|
| 4–5 | positive | `reply_now` | **high** |
| 3 | neutral | `research_before_follow_up` | medium |
| 0–2 | negative | `suppress_from_campaign` | medium |
| null | no_reply | `nurture_later` | medium |

### Duplicate prevention
An item is a duplicate if there is already an **open** item with the same `leadId` AND the same `action`. Done/snoozed items do not block new additions. This allows the same lead to have multiple open actions (e.g. `reply_now` and `hand_off_to_ae`) but prevents re-adding an identical pending action.

### Manual add-to-queue workflow
1. User analyzes leads in batch
2. "Add to Queue" button appears on each `AnalysisResultCard` result
3. Clicking it calls `queueItemFromRecord()` → `addQueueItem()` → persists to localStorage
4. Button changes to "In Queue" (disabled) immediately
5. "Add All to Queue" button in the results tab bar adds all leads at once and shows `"Added N items, skipped M duplicates"` feedback with a link to the queue

### Queue card actions
- **Mark Done** — sets `status: "done"`; card becomes faded with strikethrough
- **Snooze** — sets `status: "snoozed"`; card fades and shows "Snoozed" badge
- **Re-open** — restores `status: "open"` from done/snoozed
- **Remove** — deletes item from localStorage entirely

### Current limitations
- Manual add only — no automatic queue generation yet (Step 8B)
- No company-level queue items yet
- No due dates / reminders / scheduling
- No CRM sync
- Queue is local-only (localStorage)

---

## 19. Next Recommended Steps

1. **Step 8B: Automatic queue generation** — after batch analysis, auto-generate queue items for high-priority leads (score ≥ 4 or no_reply > N days); show a "Review suggested queue items" modal before committing
2. **Persist analysis cache to disk** — write cache to `.cache/analysis-cache.json` on each set; load on startup to survive restarts
3. **Install `openai` npm package** — replace raw fetch in `openai.ts` for typed responses and retry handling
4. **Fix garbled UTF-8** — investigate encoding issues in some Lemlist activity text fields
5. **Cache size limit** — add LRU eviction (e.g. max 500 entries)
6. **Queue filtering/sorting** — filter by action type, sort by days-since-contact
