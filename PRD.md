# Agency OS — Product Requirements Document

> **Status: In development (pre-alpha).** Requirements marked as implemented in the [README](./README.md#core-features) exist in code; everything else is not built yet. Deviations: [Architecture §0](./Architecture.md#0-implementation-status-2026-12-07).
> This PRD defines *what* Agency OS must do and how correct behavior is verified.
> [`Architecture.md`](./Architecture.md) defines *how*. `INV-xx` and `ADR-xxx` refer to that document.

| Field | Value |
|---|---|
| Product | Agency OS |
| Repository | `agency-os` |
| PRD version | 0.1.0 |
| Status | Draft for owner review |
| Last updated | 2026-12-06 |
| Product owner | Repository owner (placeholder: `<PRODUCT_OWNER>`) |

**Priority legend:** **P0** essential for the first functional release (MVP). **P1** important next release. **P2** future enhancement.

---

## 1. Product Overview

| Item | Definition |
|---|---|
| **Product name** | Agency OS |
| **Purpose** | A self-hostable, open-source CRM and marketing analytics workspace: manage relationships, sales opportunities, follow-ups, and your own (or your clients') marketing performance in one place. |
| **Problem statement** | Freelancers and agencies split their work across a CRM subscription, spreadsheets of follow-ups, and a pile of analytics exports from different tools, then hand-assemble client reports. CRMs are costly per seat and hold sensitive client data on third-party servers. Analytics exports use inconsistent column names and definitions, which leads to wrong totals (for example summing unique visitors or treating missing data as zero). |
| **Target audience** | Freelancers, digital agencies, marketers, consultants, small businesses (about 1–50 people), and the operator who self-hosts the instance |
| **Value proposition** | A clean CRM with a reliable pipeline, plus an honest analytics layer that ingests any CSV or Excel export through mappings, respects metric definitions, never invents data, and produces client-ready PDF reports. Self-hosted, no telemetry, no per-seat fees. |
| **Product boundaries** | Not accounting or invoicing (optional Finance OS integration), not a web analytics tracker, not a scraper or social listening tool, not a content-research tool (Viral Trend Analyzer), not a marketing automation or email campaign tool. No regulatory compliance claims. |

### 1.1 Glossary

| Term | Definition |
|---|---|
| **Workspace** | Isolated container of data, members, and settings (Better Auth organization). Personal or business. |
| **Company** | An organization record (prospect, client, partner, any). Stored once. |
| **Contact** | A person record, optionally linked to one primary company. Stored once. |
| **Client** | A **relationship** record marking that the workspace serves a company, or an individual contact without a company. It anchors client reporting, analytics accounts, and Finance OS linkage. |
| **Lead** | An unqualified prospect (who), captured from a form, referral, event, import, or by hand. It lives outside the canonical contacts and companies until **converted**. |
| **Deal** | A sales opportunity (what) with an optional value and currency, moving through pipeline stages. |
| **Pipeline / Stage** | An ordered list of stages. Each stage is *open*, *won*, or *lost*. Default stages: New Lead, Qualified, Proposal, Negotiation, Won, Lost. |
| **Deal status** | Open, Won, or Lost, determined by the deal's current stage kind |
| **Activity** | A record of an interaction or note (call, email, meeting, note, follow-up, custom) associated with one or more records |
| **Task** | A to-do with a due date (optionally a time), priority, assignee, and status |
| **Marketing account** | A measured property: a website, social profile, newsletter, or store. It may belong to a client. |
| **Dataset** | A stream of imported observations for one marketing account from one kind of export (for example "daily traffic") |
| **Metric definition** | The canonical meaning of a metric (for example `unique_visitors`), its unit, and how it may be aggregated |
| **Observation** | One value of one metric for one account (optionally one content item or dimension) over one period |
| **Source adapter / mapping template** | The import machinery that turns an export's columns into observations, without code changes per provider |
| **Previous equivalent period** | The period of equal length immediately before the selected one |

---

## 2. Vision and Product Philosophy

**Vision:** Every independent marketer and small agency can run their client relationships and reporting on software they own, with numbers they can defend in front of a client.

1. **Ownership and privacy first.** Self-hosted. No telemetry. Export everything. CRM contacts are real people's data and are treated carefully.
2. **One record per real thing.** People and companies exist once. Leads stay separate until qualified.
3. **Reliable pipeline.** Every move is saved and recorded. Nothing is lost on a drag-and-drop.
4. **Honest analytics.** Missing is not zero. Unique visitors are not summed. Every number has a definition and a source.
5. **Any source, no hardcoding.** Map columns once, reuse forever. Official APIs later, never scraping.
6. **Humans decide.** Suggestions (dedupe matches, mappings, AI later) are reviewed.
7. **Independent but connectable.** Works alone. Optionally talks to Finance OS and Viral Trend Analyzer.

---

## 3. Target Users and Personas

### P-1 Freelance marketer or consultant ("the solo")
- **Background:** Manages 3–15 clients' social and web marketing. Uses spreadsheets for leads and follow-ups, and exports reports from several tools monthly.
- **Goals:** Never miss a follow-up. See pipeline value. Produce monthly client reports quickly.
- **Problems:** Scattered data, hours spent assembling reports, inconsistent metrics across tools.
- **Workflow:** Daily: check today's tasks, log calls and emails, move deals. Monthly: import client exports, review the analytics overview, generate PDFs.
- **Key requirements:** Fast logging, a reliable board, flexible imports, good-looking honest PDFs.

### P-2 Agency owner ("the owner")
- **Background:** Runs a 5–30 person agency with account managers and a sales lead.
- **Goals:** Team pipeline visibility, accountability (assignments, overdue tasks), consistent client reporting, optional Finance OS link to see payment status.
- **Problems:** Data silos, staff turnover losing history, per-seat CRM costs.
- **Key requirements:** Roles, assignment and reassignment, audit log, activity history, client view combining CRM and analytics.

### P-3 Account manager ("the team member")
- **Background:** Owns several client relationships.
- **Goals:** A client page with contacts, deals, activities, tasks, analytics, and (if connected) invoice status in one place.
- **Key requirements:** Client context, quick task creation from activities, reminders in their own time zone.

### P-4 Sales or business development lead ("the closer")
- **Goals:** Qualify leads quickly, keep deals moving, report won value.
- **Key requirements:** Lead conversion with dedupe, board filters (owner, date, stage), precise dashboard numbers.

### P-5 Small business owner ("the in-house marketer")
- **Background:** Markets their own business, with no clients.
- **Goals:** Understand their own website and social performance. Track inbound leads.
- **Key requirements:** Analytics for the workspace's own accounts (not tied to a client), simple CRM.

### P-6 Client stakeholder ("the viewer")
- **Background:** A client contact or executive given read-only access (in a dedicated workspace, or a business workspace if appropriate).
- **Key requirements:** Viewer role, reports, no editing, no bulk contact export.

### P-7 Operator
- **Goals:** Easy install, safe upgrades, backups, no unexpected outbound traffic, a secure PDF renderer.

---

## 4. Jobs to Be Done

| # | When… | I want to… | So that… |
|---|---|---|---|
| J1 | a prospect reaches out | capture them as a lead with source | nobody falls through the cracks |
| J2 | a lead looks promising | convert it into a contact, company, and deal without duplicates | my CRM stays clean |
| J3 | deals progress | drag them across stages and trust it's saved | the pipeline reflects reality |
| J4 | I talk to someone | log the activity and set the next action | context and follow-ups are never lost |
| J5 | I start my day | see today's and overdue follow-ups | I act on time |
| J6 | I review sales | see leads, open deals, pipeline value, and won deals with clear definitions | I make good decisions |
| J7 | a client's monthly data arrives | import exports from any tool with a reusable mapping | analytics stay current with little effort |
| J8 | I prepare a client meeting | see their traffic, sources, top content, and audience location compared with last period | I explain performance credibly |
| J9 | the client wants a report | export a branded, defined, sourced PDF | I save hours and look professional |
| J10 | I invoice with Finance OS | send the client over and see payment status here | I don't double-enter, and I know who has paid |
| J11 | I want content insights | send content metrics to Viral Trend Analyzer and get patterns back | I plan better content (P2) |

---

## 5. Goals and Non-Goals

### 5.1 Goals

| ID | Goal | Measure (see §20) |
|---|---|---|
| PG-1 | Reliable pipeline | Zero lost or inconsistent stage changes in concurrency tests and field reports |
| PG-2 | Clean CRM | Duplicate contact emails and company domains impossible. Dedupe suggestions at conversion. |
| PG-3 | Honest analytics | Zero defects of fabricated or zero-filled values or invalid aggregation. Definitions on every card. |
| PG-4 | Fast reporting | Monthly client report (import + PDF) in ≤ 15 min after mappings are saved (usability target) |
| PG-5 | Team trust | Isolation and permission suites green. Audit coverage. |
| PG-6 | Easy self-hosting | Fresh install from README succeeds for ≥ 90% of testers |

### 5.2 Non-Goals (out of scope)

Accounting, invoicing, payments, expenses (Finance OS). Scraping platforms or websites. Visitor tracking scripts. Content research and viral pattern detection (Viral Trend Analyzer). Email campaigns and marketing automation. Ad management. Built-in email or calendar sync in the MVP. Individual visitor location inference. Currency conversion. Hosted SaaS. Native mobile apps. Compliance certifications.

---

## 6. Product Modules

| Module | Purpose | MVP |
|---|---|---|
| Accounts & Security | Registration, sessions, verification, reset, OAuth and 2FA later | P0 (OAuth and 2FA P1) |
| Workspaces & Members | Personal and business workspaces, invitations, roles, settings | P0 |
| CRM Records | Companies, contacts, clients | P0 |
| Leads | Capture, qualification, conversion | P0 |
| Pipelines & Deals | Configurable pipelines, board, deal lifecycle, history | P0 |
| CRM Dashboard | Leads, open deals, pipeline value, won deals | P0 |
| Activities | Timeline logging with multi-record associations | P0 |
| Tasks & Follow-ups | Tasks, assignment, reminders, today and overdue | P0 |
| Search | Cross-entity search and filters | P0 |
| Marketing Accounts | Accounts, datasets, client association | P0 |
| Data Import | Adapter and mapping pipeline, history, corrections, revert | P0 (CRM CSV import P1) |
| Analytics | Overview with comparisons, traffic over time, sources, top content, audience location | P0 (custom ranges P1) |
| Reports | PDF report exports | P0 |
| Exports | CSV and XLSX lists (P0), full export (P1) | P0/P1 |
| Integrations & API | REST API, Finance OS (P1), VTA (P2) | P1/P2 |
| AI Assistance | Optional narratives and suggestions | P2 |
| Audit & Operations | Audit log, health, config validation | P0 |

---

## 7. Functional Requirements

Format per requirement: priority, permissions (Architecture §21.3), dependencies, user story, preconditions, expected behavior, acceptance criteria, error scenarios.

### 7.1 Accounts and Security (AUTH)

#### AUTH-001 · Instance bootstrap and registration policy
- **Priority:** P0 · **Permissions:** public · **Dependencies:** OPS-002
- **User story:** As an operator, I want the first registrant to bootstrap the instance and later sign-ups to follow my policy.
- **Expected behavior:** With zero users, sign-up is open. Afterwards `REGISTRATION_MODE` applies: `invite_only` (default), `open`, or `closed`.
- **Acceptance criteria:** 1. First sign-up creates the user, a personal workspace, and the Owner role. 2. `invite_only` rejects sign-up without a valid invitation (UI and API). 3. `closed` permits sign-in only. 4. Concurrent first sign-ups → exactly one bootstrap user.
- **Error scenarios:** Invalid mode → startup failure naming the variable.

#### AUTH-002 · Sign in, sign out, sessions
- **Priority:** P0
- **Acceptance criteria:** Generic invalid-credential message. HttpOnly, SameSite=Lax cookie, Secure on https. Session list with revoke one or all others. A revoked session is rejected on the next request. Inactivity expiry (default 7 days, Provisional).

#### AUTH-003 · Email verification
- **Priority:** P0 (when SMTP configured)
- **Acceptance criteria:** Unverified users are redirected to verification. Links are single-use and expire (≤ 24 h). Resend is rate-limited. Without SMTP, verification is disabled and Owners and Admins see a persistent notice.

#### AUTH-004 · Password reset
- **Priority:** P0
- **Acceptance criteria:** Identical response for known and unknown emails. A single-use link valid ≤ 1 h. All sessions revoked on reset. Policy ≥ 12 characters (Provisional). Without SMTP, the UI explains the operator reset (planned, OQ-09).

#### AUTH-005 · OAuth sign-in (GitHub, Google)
- **Priority:** P1
- **Acceptance criteria:** Shown only when configured. Links only verified matching emails. The registration policy still applies.

#### AUTH-006 · Two-factor authentication (TOTP)
- **Priority:** P1
- **Acceptance criteria:** Enrollment with backup codes. Required at sign-in when enabled. Owners see 2FA status per member.

#### AUTH-007 · Brute-force protection
- **Priority:** P0
- **Acceptance criteria:** Repeated failures give 429 with `Retry-After` (thresholds Provisional). Limits persist across restarts (DB storage).

### 7.2 Workspaces and Members (WORKSPACE)

#### WORKSPACE-001 · Personal workspace on registration
- **Priority:** P0
- **Acceptance criteria:** One personal workspace per new user, with the user as Owner. Default pipeline "Sales" with six stages. System activity types (Call, Email, Meeting, Note, Follow-up). Time zone from the browser (fallback UTC). Default currency chosen in onboarding. Any failure rolls back registration.

#### WORKSPACE-002 · Create business workspace
- **Priority:** P0
- **Acceptance criteria:** Name 1–100 chars. Unique slug `[a-z0-9-]{3,48}`. Creator becomes Owner. Same seeds as WORKSPACE-001. Onboarding asks for currency and time zone.

#### WORKSPACE-003 · Switch workspaces
- **Priority:** P0
- **Acceptance criteria:** Switcher lists memberships. URLs carry the slug. Two tabs can use two workspaces independently. Non-member slug → "Not found".

#### WORKSPACE-004 · Invite members
- **Priority:** P0 · **Permissions:** `members.invite`
- **Acceptance criteria:** 1. Role choice (Admin, Member, Viewer. Owner only by Owners), enforced server-side. 2. Email sent when SMTP is configured, otherwise a copyable link with a privacy warning. 3. 48 h expiry, single use, revocable, resendable. 4. With SMTP, acceptance requires a verified matching email. 5. Audited. 6. Inviting an existing member → "Already a member".

#### WORKSPACE-005 · Manage roles and removal
- **Priority:** P0
- **Acceptance criteria:** 1. Admins manage non-owners. Only Owners manage Owners. 2. No self role change. 3. Last Owner protected. 4. On removal, the remover chooses a reassignment target for the member's open deals, open leads, and open tasks (or leaves them unassigned). 5. Removed members lose access on the next request. 6. Audited.

#### WORKSPACE-006 · Transfer ownership
- **Priority:** P1
- **Acceptance criteria:** Typed confirmation. Target becomes Owner. The previous Owner becomes Admin unless co-ownership is chosen. Audited.

#### WORKSPACE-007 · Workspace settings
- **Priority:** P0 · **Permissions:** `workspace.settings.update`
- **Acceptance criteria:** Name, slug, time zone (IANA), default currency, locale, week start. Time zone change affects dashboard periods and analytics presets from the next request. Users can set a personal time zone (used for "today" in tasks).

#### WORKSPACE-008 · Delete workspace
- **Priority:** P1
- **Acceptance criteria:** Owner only. Typed confirmation. Export recommended. 7-day read-only grace period with cancel. Then full deletion of rows and files.

### 7.3 CRM Records (CRM)

#### CRM-001 · Companies
- **Priority:** P0 · **Permissions:** `crm.write`
- **User story:** As a user, I want to store each organization once with its details and see everything related to it.
- **Expected behavior:** Fields: name (required), website, domain (derived from website, editable), industry, size band, phone, address, owner (assigned user), notes. Company page: contacts, client status, deals, activities timeline, tasks, marketing accounts (via client).
- **Acceptance criteria:** 1. A company domain is unique per workspace among non-deleted companies. Creating a duplicate shows "A company with this domain exists" with a link. 2. A similar name (trigram similarity ≥ 0.6, Provisional) shows a non-blocking possible-duplicate warning. 3. Contacts reference the company, so company data is never copied to contacts. 4. Optimistic concurrency conflict prompt on simultaneous edits. 5. Archive and unarchive. Delete (Admin+) is soft with a 30-day restore.
- **Error scenarios:** Invalid URL. A domain that cannot be normalized.

#### CRM-002 · Contacts
- **Priority:** P0 · **Permissions:** `crm.write`
- **Expected behavior:** First name, last name (at least one name or email required), email, phone, job title, primary company (optional), owner, notes. Contact page: company, client status, deals (as primary contact), activities, tasks.
- **Acceptance criteria:** 1. Email unique per workspace (case-insensitive) among non-deleted contacts. 2. A company can have many contacts. A contact has at most one primary company in MVP. 3. Changing a contact's company keeps their historical activities linked to the contact (not moved). 4. Archive, soft delete (Admin+), restore.
- **Error scenarios:** Duplicate email (blocked with link). Invalid email format.

#### CRM-003 · Clients
- **Priority:** P0 · **Permissions:** `crm.write`
- **User story:** As an agency, I want to mark companies (or individual people) as clients and manage everything about each client in one place.
- **Expected behavior:** "Mark as client" on a company or a contact without a company. Client fields: status (Active, Paused, Former), client since, account manager, notes. The client page aggregates: profile, contacts, deals, activities, tasks, marketing accounts and analytics summary, reports, and (P1, if connected) Finance OS invoice status.
- **Acceptance criteria:** 1. At most one client record per company or contact (INV-07). 2. A contact who belongs to a company cannot become a separate individual client without confirmation (the UI suggests making the company the client). 3. The client list filters by status and account manager. 4. Changing status to Former does not delete anything.
- **Error scenarios:** Deleting a company that is a client is blocked until the client relationship is ended (status Former) or deleted (Admin+, only if no reports or integration links exist).

#### CRM-004 · Merge duplicates
- **Priority:** P1 · **Permissions:** `crm.merge`
- **Acceptance criteria:** Select two contacts (or companies), pick surviving field values, and move all associations (activities, deals, tasks, client, external references) to the survivor. The merged record is soft-deleted with a pointer. Audited. Not undoable after the restore window.

#### CRM-005 · Record lists
- **Priority:** P0
- **Acceptance criteria:** Server-paginated lists for companies, contacts, clients, and leads with column sorting (allow-listed), filters (owner, created date range, archived, client status, lead status), and quick search. Default page 25.

### 7.4 Leads (LEAD)

#### LEAD-001 · Capture leads
- **Priority:** P0 · **Permissions:** `crm.write`
- **Expected behavior:** Fields: full name, email, phone, company name (free text), source (website form, referral, social, event, import, manual, other), source detail, owner, notes. Status New by default.
- **Acceptance criteria:** 1. A lead can be created with just a name or email. 2. A lead whose email matches an existing contact or lead shows a duplicate hint (non-blocking: leads are unverified). 3. Leads do not appear in contact or company lists until converted.

#### LEAD-002 · Qualify and disqualify
- **Priority:** P0
- **Acceptance criteria:** Status transitions New → Working → (Converted | Disqualified). Disqualify requires a reason (preset list plus free text). Disqualified leads can be reopened to Working (audited).

#### LEAD-003 · Convert lead
- **Priority:** P0 · **Permissions:** `leads.convert`
- **User story:** As a user, I want to turn a qualified lead into proper CRM records without creating duplicates.
- **Expected behavior:** The conversion dialog shows: the contact match (existing contact by email, or create new), the company match (existing by domain from the email or by similar name, or create new, or none), and optionally create a deal (title prefilled, pipeline, first open stage default, value, currency, owner).
- **Acceptance criteria:** 1. Conversion happens in one transaction. Either all selected records are created or linked, or nothing. 2. Existing matches are linked, not duplicated. 3. The lead becomes Converted with immutable links (INV-08), and its activities are re-associated to the new contact (kept on the lead too). 4. Converting an already converted lead is rejected (409). 5. Audited, with a system activity on the created records.
- **Error scenarios:** The email now conflicts with a contact created concurrently → the dialog refreshes, offering to link.

### 7.5 Pipelines and Deals (PIPELINE, DEAL)

#### PIPELINE-001 · Configure pipelines and stages
- **Priority:** P0 (single pipeline editing). P1 (multiple pipelines). **Permissions:** `pipelines.configure`
- **Acceptance criteria:** 1. Rename, reorder, add, or remove open stages. 2. Each pipeline always has ≥ 1 open stage and exactly one Won and one Lost stage (INV-05). 3. A stage holding deals cannot be deleted. The UI offers "move deals to…" first. 4. Optional probability % per open stage (used by P1 weighted pipeline). 5. Audited.

#### DEAL-001 · Create and edit deals
- **Priority:** P0 · **Permissions:** `crm.write`
- **Expected behavior:** Fields: title (required), pipeline, stage (default first open stage), value (optional, ≥ 0, up to 4 decimals) and currency (default pipeline or workspace currency), expected close date, owner (assigned user), company, primary contact, client, notes.
- **Acceptance criteria:** 1. Value stored exactly (decimal). 2. Stage must belong to the selected pipeline (INV-02). 3. The deal page shows details, stage history, activities, tasks, related records, and (P1) Finance OS draft invoice links. 4. Concurrency conflict prompt on stale edits. 5. Double submission creates one deal.

#### DEAL-002 · Visual pipeline board with drag and drop
- **Priority:** P0 · **Permissions:** `deals.move`
- **User story:** As a user, I want to see deals as cards in stage columns and drag them to update their stage reliably.
- **Expected behavior:** Columns per stage with cards (title, company or contact, value and currency, owner avatar, expected close date, days in stage). Column header: deal count and total value per currency. Won and Lost shown as drop zones (collapsed columns). Drag with mouse, touch, and keyboard (dnd-kit sensors) with screen-reader announcements. Reorder within a column.
- **Acceptance criteria:**
  1. A drop updates the UI immediately (optimistic) and persists. On server rejection the card returns to its original position with a message.
  2. A move is idempotent (repeat requests with the same mutation ID do not create extra history).
  3. If someone else moved the deal meanwhile, the move fails with "This deal was updated by someone else" and the board refreshes that card.
  4. Dropping on Lost opens a dialog requiring a lost reason. Cancelling reverts.
  5. Dropping on Won opens a confirmation, optionally with "mark company or contact as client" (default on if none exists).
  6. Every successful move writes exactly one stage-history entry (INV-04).
  7. Columns load 50 cards at a time with "load more". Totals reflect all deals in the column, not only loaded cards.
  8. Keyboard-only users can pick up, move between columns, reorder, and drop.
- **Error scenarios:** Network failure → revert with retry. Permission denied (Viewer) → drag disabled. Server re-validates anyway.

#### DEAL-003 · Board totals and pipeline value
- **Priority:** P0
- **Acceptance criteria:** Per-column totals per currency. Board header "Pipeline value (open deals)" per currency = Σ value of open deals visible under current filters (excluding Won and Lost columns). Count of open deals without a value shown separately. Won and Lost totals are labeled separately and never included in pipeline value.

#### DEAL-004 · Deal lifecycle: won, lost, reopen, archive
- **Priority:** P0
- **Acceptance criteria:** 1. Won sets the won date, and Lost sets the lost date and reason (required). 2. Reopen (Admin+ or deal owner) moves to a chosen open stage and clears outcome fields. History kept. 3. Archive hides the deal from the board and metrics without deleting. Unarchive restores. 4. Each transition creates a system activity on the deal and is audited.

#### DEAL-005 · Search and filter deals
- **Priority:** P0
- **Acceptance criteria:** Board and list support: text search (title, company, contact), filter by stage, owner (assigned user, including "unassigned" and "me"), status, date filter on created date, expected close date, or won/lost date (selectable field plus range), pipeline, and value range. Filters persist in the URL. Results respect workspace isolation.

#### DEAL-006 · Deal list view
- **Priority:** P0
- **Acceptance criteria:** Tabular alternative to the board with the same filters, sortable columns, and server pagination. Accessible alternative for users who prefer tables.

#### DEAL-007 · Stage history and timeline
- **Priority:** P0
- **Acceptance criteria:** The deal page shows a chronological history (from → to stage, by whom, when, value at change). Time in each stage computed from history.

### 7.6 CRM Dashboard (DASH)

#### DASH-001 · CRM dashboard cards
- **Priority:** P0 · **Permissions:** `workspace.read`
- **Expected behavior:** Cards with definitions shown in tooltips (Architecture §13.3):
  - **Total leads:** leads created in the selected period (any status), with open, converted, and disqualified split.
  - **Open deals:** count of deals currently open (not archived), unaffected by the period.
  - **Pipeline value:** Σ value of currently open deals per currency. Excludes won and lost. Count of deals without a value shown.
  - **Won deals:** count and Σ value per currency of deals won within the period and still won.
- **Acceptance criteria:** 1. Filters: period presets (this month (default), last month, this quarter, last 30 and 90 days, year to date, custom), pipeline, owner. 2. Fixture tests verify each formula, including a reopened deal (excluded from won) and a lost deal (excluded from pipeline value). 3. No cross-currency totals. 4. Period boundaries use the workspace time zone. 5. Each card links to the matching filtered list.

#### DASH-002 · Additional sales metrics
- **Priority:** P1
- **Acceptance criteria:** Weighted pipeline value (labeled "weighted by stage probability"), win rate for deals closed in the period (won ÷ (won + lost)), average days to close, and stage conversion funnel from history.

### 7.7 Activities (ACTIVITY)

#### ACTIVITY-001 · Log activities
- **Priority:** P0 · **Permissions:** `activities.log`
- **User story:** As a user, I want to record calls, emails, meetings, notes, and follow-ups against the right records so history is preserved.
- **Expected behavior:** Type (system or custom), occurred at (default now, editable, in the user's time zone), duration (optional), subject, description (plain text with a safe Markdown subset), associations (one or more of company, contact, deal, lead, client), optional next action (text plus due date) that can create a task.
- **Acceptance criteria:** 1. Logging on a deal auto-associates the deal's company and primary contact (the user can remove them before saving). 2. The activity appears on the timeline of every associated record. 3. A next action with "Create task" creates a linked task assigned to the logger by default. 4. At least one association is required. 5. Markdown renders without raw HTML, and links are limited to http and https.
- **Error scenarios:** No association → validation error. Occurred-at more than 1 year in the future → validation error.

#### ACTIVITY-002 · Activity timelines
- **Priority:** P0
- **Acceptance criteria:** Each company, contact, client, deal, and lead page shows a reverse-chronological, paginated timeline with type filters. System activities (stage changes, conversions, integration events) are visually distinct and not editable.

#### ACTIVITY-003 · Edit and delete with preserved history
- **Priority:** P0 · **Permissions:** own activities (Member), any (Admin+)
- **Acceptance criteria:** 1. Edits show "edited" with a timestamp, and the previous content is captured in the audit log. 2. Delete is soft (30-day restore by Admin+). 3. System activities cannot be edited or deleted (INV-19).

#### ACTIVITY-004 · Custom activity types
- **Priority:** P0 · **Permissions:** `activity_types.configure`
- **Acceptance criteria:** Admins add, rename, choose an icon for, and archive custom types. System types cannot be removed. Archived types remain on historical activities.

### 7.8 Tasks and Follow-ups (TASK)

#### TASK-001 · Create and manage tasks
- **Priority:** P0 · **Permissions:** `tasks.manage`
- **Expected behavior:** Title, description, priority (Low, Normal, High, Urgent), due date with an optional time, reminder (optional), assignee (any member, default self), related record (optional: company, contact, client, deal, or lead), status (Open, Completed, Cancelled).
- **Acceptance criteria:** 1. Assigning to another member notifies them in-app (and by email if enabled). 2. Completing records who and when. 3. Reopening a completed task is allowed. 4. A task without a due date appears under "No date".

#### TASK-002 · Today, overdue, and upcoming views (reminder list)
- **Priority:** P0
- **Acceptance criteria:** 1. "Today" = open tasks assigned to me due today in **my** time zone (date-only tasks by calendar date. Timed tasks by instant converted to my time zone). 2. "Overdue" = date-only tasks with a due date before today, or timed tasks whose due time has passed. 3. "Upcoming" = the next 7 days. 4. Filters: owner (assignee), status, priority, related record type. 5. Counts shown in navigation. 6. Tested at time-zone boundaries (UTC−12 and UTC+14, DST transitions).

#### TASK-003 · Email reminders and digest (optional)
- **Priority:** P0 (when SMTP configured)
- **Acceptance criteria:** 1. Per-user preferences: reminder emails at the reminder time, a daily digest at 08:00 local (Provisional), and assignment emails. Defaults: digest on, others off. 2. Emails contain minimal detail by default (title and link, no notes). 3. Each reminder is sent at most once (idempotent). 4. No emails to users removed from the workspace. 5. Without SMTP, in-app reminders still work.

#### TASK-004 · Bulk task actions
- **Priority:** P1
- **Acceptance criteria:** Multi-select complete, reassign, or reschedule with confirmation. Audited for reassignments.

### 7.9 Search and Filters (SEARCH)

#### SEARCH-001 · Global search
- **Priority:** P0
- **Acceptance criteria:** 1. Search box returns grouped results across companies, contacts, clients, leads, deals, activities (subject), and tasks (title). Up to 5 per type, with "see all" leading to the filtered list. 2. Fuzzy matching on names and emails (trigram). Graceful fallback to prefix search when the extension is unavailable. 3. Results only from the current workspace (isolation test). 4. Response within 1 s at the design envelope (provisional). 5. Keyboard shortcut to open search.

#### SEARCH-002 · List filters
- **Priority:** P0
- **Acceptance criteria:** Every list supports the filters listed in its requirement, server-side pagination, and URL-persisted filter state. Saved views are P2.

### 7.10 Marketing Accounts and Analytics (ANALYTICS)

#### ANALYTICS-001 · Marketing accounts and datasets
- **Priority:** P0 · **Permissions:** `analytics.accounts.manage`
- **Expected behavior:** Create a marketing account (name, platform, handle or URL, optional client, reporting time zone as declared, currency for revenue metrics). Datasets are created during the first import (or manually) per account and export type.
- **Acceptance criteria:** 1. An account without a client counts as the workspace's own marketing. 2. Changing an account's client re-scopes its analytics in client views immediately. 3. Archive hides the account from default analytics selections. Delete (Admin+) requires typed confirmation and removes its observations.

#### ANALYTICS-002 · Manual data entry
- **Priority:** P0 · **Permissions:** `analytics.manual_entry`
- **Acceptance criteria:** 1. Enter values for an account: period (day, week, month, or custom start and end), canonical metric, value, and optional content item or dimension (traffic source or geography). 2. Manual values supersede imported values for the same key and are labeled "manual" with the author. 3. Validation follows metric units (counts ≥ 0, durations in seconds, currency requires a currency code). 4. Clearing a manual value restores the previously superseded value, if any.

#### ANALYTICS-003 · Analytics overview cards with comparison
- **Priority:** P0 · **Permissions:** `workspace.read`
- **Expected behavior:** Cards: **Total views**, **Unique visitors**, **Average time on page**, **Conversions**, for selected accounts (default: all own accounts, or a client's accounts in client context) and range preset (Last 7, 30, or 90 days, complete days ending yesterday).
- **Acceptance criteria:**
  1. Each card shows the value, the previous-equivalent-period value, Δ absolute, and Δ %. Δ % is "—" when the previous value is 0 or unavailable.
  2. **Unique visitors** is shown only when an observation exists for exactly the selected range (single account). Otherwise "Not available for this range" with an explanation, plus an optional secondary "Σ daily unique visitors" value clearly labeled as not deduplicated (INV-11).
  3. **Average time on page** is weighted by views (or total time ÷ views). If weights are missing → not available.
  4. **Conversions** tooltip lists the contributing sources and their conversion definitions.
  5. Missing data is never shown as 0 (INV-10). A card with no data says "No data for this range".
  6. A coverage indicator appears when either period has incomplete daily data ("Data for 24 of 30 days").
  7. A data freshness label shows the latest data date per account.
  8. Every card has a definition tooltip.
- **Error scenarios:** Accounts with mixed metric support → cards include only accounts providing that metric, with "based on 2 of 3 accounts".

#### ANALYTICS-004 · Traffic over time (line chart)
- **Priority:** P0
- **Acceptance criteria:** Daily series (weekly or monthly bucketing for 90 days optional) of views (or sessions where chosen) per selected account or combined. Days without data are rendered as **gaps**, not zeros. A previous-period overlay toggle. Data table alternative. Values match the overview totals for the same filters.

#### ANALYTICS-005 · Traffic sources (donut chart)
- **Priority:** P0
- **Acceptance criteria:** Shares by canonical traffic source (Direct, Organic search, Paid search, Organic social, Paid social, Email, Referral, Display, Affiliate, Other, Unknown) from breakdown data. The raw source labels are available in a detail table. If breakdown totals ≠ account total, an "Unattributed" slice is shown with explanation. If the account has no source breakdown → "This source does not provide traffic-source data". Percentages sum to 100% (rounding residue on the largest slice). Accessible table alternative.

#### ANALYTICS-006 · Top-performing content
- **Priority:** P0
- **Acceptance criteria:** Table of content items (title, type, account, published date, views, conversions, other available metrics) for the range, sortable by **views** or **conversions** (descending default). Items lacking the sort metric are listed last as "no data". Each row links to its source account, dataset, and latest import batch. Server pagination.

#### ANALYTICS-007 · Audience location
- **Priority:** P0
- **Acceptance criteria:** 1. Shows a breakdown by the finest geography level **available** for the selected account (country, region, city) with a level selector limited to available levels. 2. Messages like "City-level data is not provided by this source". 3. No inference of locations (INV-16). 4. Table with values and shares. A map visualization is P2. 5. Unknown or unmapped locations shown as "Unknown/Other".

#### ANALYTICS-008 · Client analytics view
- **Priority:** P0
- **Acceptance criteria:** The client page has an Analytics tab showing ANALYTICS-003…007 scoped to the client's marketing accounts. CRM data (deals, activities) remains separate from observations. Reported revenue and orders are labeled "reported by source" and are never added to deal values (INV-17).

#### ANALYTICS-009 · Custom date range
- **Priority:** P1
- **Acceptance criteria:** Arbitrary start and end (≤ 2 years, Provisional) with the same comparison rules. Uniques available only for exact-range observations.

#### ANALYTICS-010 · Workspace custom metrics
- **Priority:** P1
- **Acceptance criteria:** Admins define custom metrics (key, label, unit, aggregation type) for source-specific columns. Custom metrics are never merged into canonical cards (INV-15) but are available in tables and charts.

### 7.11 Data Import (IMPORT)

#### IMPORT-001 · Upload file
- **Priority:** P0 · **Permissions:** `imports.run`
- **Acceptance criteria:** CSV, TSV, or XLSX up to 20 MB (configurable). Other types rejected with a clear message. Duplicate-file warning per dataset. Background processing with progress. The user can leave and return.

#### IMPORT-002 · Inspect structure and identify supported fields
- **Priority:** P0
- **Acceptance criteria:** Shows detected delimiter, encoding, header row (overridable from the first 20 rows), sheet selection. Proposes an adapter (time series, content performance, or breakdown) and a matching template if the header signature is known. Lists recognized columns (mapped to canonical fields and metrics) and unrecognized columns (ignored unless mapped).

#### IMPORT-003 · Column mapping and templates
- **Priority:** P0
- **Acceptance criteria:** 1. The user selects the account and dataset, adapter, and maps columns to fields and metrics, including declaring meaning (for example "Users" → `unique_visitors` or `sessions`), units (percent, duration format), date format, and missing-value tokens. 2. The mapping can be saved as a template and auto-suggested next time. 3. Templates are data. No provider-specific code is required to support a new export layout. 4. Wide (metric columns) and long (metric name and value columns) layouts are both supported.

#### IMPORT-004 · Validate and normalize
- **Priority:** P0
- **Acceptance criteria:** 1. Ambiguous date formats require a user choice. 2. Number formats (separators, percent, durations) are normalized exactly. 3. Missing tokens produce **no value**, never 0 (INV-10). 4. Summary rows ("Total") are skipped with reason. 5. Negative counts are rejected with a reason. 6. Traffic sources are mapped to the canonical taxonomy, keeping raw labels. Countries are mapped to ISO codes. Regions and cities are kept as reported. 7. Content keys are canonicalized (tracking parameters removed).

#### IMPORT-005 · Duplicate and conflict detection
- **Priority:** P0
- **Acceptance criteria:** 1. In-file duplicate keys are flagged and must be resolved (keep first, keep last, or exclude) before commit. 2. Values identical to current data are counted as "unchanged" (no write). 3. Differing values are "conflicting" and resolved by the batch policy: **Replace with new values** (default) or **Keep existing**. 4. The preview shows sample before and after values.

#### IMPORT-006 · Preview accepted and rejected rows
- **Priority:** P0
- **Acceptance criteria:** Tabs for accepted, rejected (with reason codes and messages), and skipped rows. Summary: date span, metrics recognized, observations new, unchanged, and conflicting per metric, and content items new and existing. Raw values shown safely escaped.

#### IMPORT-007 · Confirm and process
- **Priority:** P0
- **Acceptance criteria:** Commit happens in one transaction: all or nothing. Re-running is safe. Completion notification. Analytics reflect the new data immediately after completion. Audited.

#### IMPORT-008 · Import history
- **Priority:** P0
- **Acceptance criteria:** List of batches (account, dataset, file, adapter and version, template, user, time, status, counts). Batch detail with row outcomes (raw rows available for 90 days by default) and the observations written or superseded. Admins can download the source file while retained.

#### IMPORT-009 · Corrections, re-imports, revert
- **Priority:** P0 (re-import), P0 (revert newest batch)
- **Acceptance criteria:** 1. Re-importing a corrected file supersedes changed values and leaves unchanged ones untouched. 2. Revert (Admin+) is available for the newest batch affecting given keys. It removes its observations and restores superseded ones. If newer batches depend on it, the UI lists them and requires reverting them first. 3. Manual entries are never removed by a revert. 4. Audited.

#### IMPORT-010 · Validated presets for common exports
- **Priority:** P1
- **Acceptance criteria:** Built-in mapping templates for common website analytics and social insights exports, each validated against real sample exports (anonymized) and versioned. Users can copy and modify presets.

#### IMPORT-011 · CRM CSV import (companies, contacts, leads)
- **Priority:** P1
- **Acceptance criteria:** Same pipeline with CRM targets: mapping, validation, dedupe against existing emails and domains (match → update or skip as the user chooses), preview, commit, history, revert of created records.

### 7.12 Reports (REPORT)

#### REPORT-001 · Export analytics view to PDF
- **Priority:** P0 · **Permissions:** `reports.generate`
- **User story:** As an account manager, I want a polished PDF of a client's analytics for a period.
- **Expected behavior:** From the analytics overview (workspace or client context), "Export PDF" produces a report containing: workspace or client identity (name, plus workspace logo when available, P1), generation date and time (with time zone), selected range and comparison period, overview cards with Δ, definitions of each metric shown, traffic-over-time chart, traffic-sources chart, top content table, audience location table, and a data-sources section (accounts, datasets, adapters, latest data date, coverage notes, "reported by source" labels).
- **Acceptance criteria:**
  1. Generated server-side in the background. Download link when ready. Kept 30 days.
  2. No external network requests during rendering (verified in tests). No third-party PDF service.
  3. The PDF's numbers equal the on-screen values for the same parameters at generation time (records `data as of`).
  4. "Not available" and coverage notes appear exactly as on screen (no zero-filling).
  5. Text from imports (titles, captions) is rendered as escaped text.
  6. Generation and download are audited.
- **Error scenarios:** Renderer failure → export marked Failed with a retry option. Too many pages (> 50) → asks the user to narrow the scope.

#### REPORT-002 · Report history
- **Priority:** P0
- **Acceptance criteria:** List of generated reports (client, range, generated by, date, status) with download while retained.

#### REPORT-003 · Scheduled report emails
- **Priority:** P2
- **Acceptance criteria:** Monthly scheduled generation and email to selected recipients (SMTP required), opt-in per client.

### 7.13 Exports (EXPORT)

#### EXPORT-001 · List and analytics exports (CSV and XLSX)
- **Priority:** P0 · **Permissions:** `exports.crm` (CRM lists), `exports.analytics` (analytics views)
- **Acceptance criteria:** 1. Export current filtered lists (companies, contacts, leads, deals, activities, tasks) and analytics tables (series, sources, top content, location). 2. Dates in ISO format, deal values numeric with a currency column, metric values numeric with a unit column, missing values as empty cells (not 0). 3. Formula-injection neutralization for text cells. 4. Large exports run in the background (7-day link). 5. Audited with row counts.

#### EXPORT-002 · Full workspace export
- **Priority:** P1 · **Permissions:** `data_export.full`
- **Acceptance criteria:** ZIP with versioned JSON per entity, CSV equivalents, a manifest with checksums, retained source files and reports. Background job. 7-day link. Audited.

#### EXPORT-003 · Per-person data export
- **Priority:** P1
- **Acceptance criteria:** For a contact or lead: all fields, associations, activities, and tasks in JSON and CSV. Audited.

### 7.14 Integrations and API (API, INTEGRATION)

> No integration is enabled by default. Agency OS is complete without them.

#### API-001 · REST API v1 and OpenAPI
- **Priority:** P1
- **Acceptance criteria:** Endpoints per Architecture §14.3. OpenAPI 3.1 at `/api/v1/openapi.json` matching the committed snapshot. Problem Details errors. Cursor pagination. Idempotency keys on creates, moves, and conversions. 404 for cross-workspace IDs. 429 with `Retry-After`. API keys created by Admins, shown once, scoped, revocable, capped at Member permissions.

#### INTEGRATION-001 · Connect Finance OS
- **Priority:** P1 · **Permissions:** `integrations.manage`
- **Acceptance criteria:** 1. Admin enters the Finance OS base URL, the API key, and the webhook signing secret issued by Finance OS (stored encrypted, never shown again). 2. Agency OS shows the receiver URL to register in Finance OS. 3. "Verify" calls Finance OS `whoami` and displays the peer workspace name and granted scopes. 4. A test event from Finance OS activates the connection. 5. Status visible (Pending, Active, Degraded, Revoked). 6. Audited.
- **Error scenarios:** Unreachable URL or SSRF-blocked host → clear message (operators may need `OUTBOUND_ALLOWED_PRIVATE_HOSTS`). Invalid key → 401 shown. Scope missing → the specific action disabled with an explanation.

#### INTEGRATION-002 · Send client to Finance OS
- **Priority:** P1 · **Permissions:** `integrations.send`
- **Acceptance criteria:** 1. "Send to Finance OS" on a client shows exactly which fields will be sent (name, company name, billing email, billing address, tax IDs) for confirmation. 2. The call uses Finance OS `customers:upsert-by-external-ref` with the Agency OS client ID as the external reference and an idempotency key. 3. Success stores the external reference and shows "Linked to Finance OS customer". 4. Failures retry automatically (about 1 h), then show Failed with manual retry. 5. Optional per-client "keep in sync" re-sends on changes to those fields. 6. Contacts' notes, deals, and activities are never sent.

#### INTEGRATION-003 · Request a draft invoice
- **Priority:** P1 · **Permissions:** `integrations.send`
- **Acceptance criteria:** From a won deal or a client: compose line proposals (description, quantity, unit price, currency) prefilled from the deal title and value. Preview. Send. Finance OS creates a **draft** (never issued). Agency OS stores the reference and shows "Draft invoice created in Finance OS". Duplicate submissions are prevented by an idempotency key.

#### INTEGRATION-004 · Receive invoice and payment status
- **Priority:** P1
- **Acceptance criteria:** 1. Signed webhooks are verified (HMAC, ±5 min timestamp, de-duplication by webhook ID) before any processing. 2. Events (`invoice.issued`, `invoice.partially_paid`, `invoice.paid`, `invoice.overdue`, `invoice.voided`, `payment.recorded`, `payment.voided`) update a read-only "Billing (from Finance OS)" panel on the linked client: invoice number, dates, total, paid, balance, status, per currency, with "as of" time. 3. Each event adds a system activity on the client. 4. Out-of-order events never overwrite newer data. 5. Events for unlinked customers are ignored and logged. 6. No deal values, dashboards, or analytics are affected. 7. An invalid signature is rejected (401) and no data is stored.

#### INTEGRATION-005 · Integration log and revocation
- **Priority:** P1
- **Acceptance criteria:** Admins see outbound sync attempts and inbound events (time, type, status, sanitized error) for 30–90 days. Revoking deletes stored peer secrets, stops syncs, rejects further webhooks, and keeps references and mirrors read-only (with an option to delete them). Audited.

#### INTEGRATION-006 · Export content data to Viral Trend Analyzer
- **Priority:** P2 · **Dependency:** VTA contract (OQ-11)
- **Acceptance criteria:** Select an account, range, and content items. Choose eligible metrics (views, likes, comments, shares, saves, reach where present). Choose whether to include titles and captions. Preview, then send to VTA via its API, or download a portable export file (JSON/CSV) when no connection exists. Request an analysis. No CRM data is ever included.

#### INTEGRATION-007 · Receive analysis results from Viral Trend Analyzer
- **Priority:** P2
- **Acceptance criteria:** Verified signed webhooks store analysis summaries, winning hooks, topic and format patterns, recommendations, and the report link on the account or client. Displayed as attributed, untrusted text ("From Viral Trend Analyzer, <date>"). Can be deleted by Admins.

### 7.15 AI Assistance (AI)

> P2. Off unless the instance allows AI and a workspace Owner or Admin configures it with a disclosure.

#### AI-001 · Configure AI provider
- **Priority:** P2 · **Permissions:** `ai.configure`
- **Acceptance criteria:** Hidden unless `AI_FEATURES_ENABLED=true`. Provider (OpenAI-compatible including local servers, or Anthropic), base URL, model, key (encrypted, never shown again). Per-feature toggles with a disclosure listing the exact data fields sent per feature, which must be accepted. Members see that AI is enabled. Disabling stops all calls immediately.

#### AI-002 · Analytics change narrative
- **Priority:** P2
- **Acceptance criteria:** "Explain changes" sends only aggregated numbers (no PII) and returns a short narrative labeled AI-generated, citing only provided figures. All displayed numbers come from the analytics engine, never from AI. Failure → no narrative and no impact.

#### AI-003 · Import mapping suggestion
- **Priority:** P2
- **Acceptance criteria:** Sends header names and masked sample type hints only. Pre-fills the mapping, which the user must confirm. Invalid suggestions (unknown fields) are discarded.

#### AI-004 · Record timeline summary and follow-up draft
- **Priority:** P2
- **Acceptance criteria:** Explicit per-use action. Emails and phone numbers masked. Output displayed or copied only, never saved or sent automatically. A separate disclosure applies because activity notes contain personal data.

### 7.16 Audit, Operations, Data Rights (AUDIT, OPS, DATA)

#### AUDIT-001 · Audit log
- **Priority:** P0 · **Permissions:** `audit.read`
- **Acceptance criteria:** Records all operations in Architecture §21.4 with actor, time, entity, summary, and a redacted change set. Filterable. Immutable through the app. No secrets or full note contents stored.

#### OPS-001 · Health checks
- **Priority:** P0
- **Acceptance criteria:** `/api/health/live` and `/api/health/ready` (DB, migrations, storage, worker heartbeat → degraded if stale, PDF renderer availability reported). No sensitive data.

#### OPS-002 · Configuration validation
- **Priority:** P0
- **Acceptance criteria:** Missing or weak secrets, an invalid DB URL, an unwritable storage path, an invalid registration mode, or a missing `INTERNAL_APP_URL` when reports are enabled → the process refuses to start, naming the variable (never its value). Optional subsystems log whether they are enabled. Missing `pg_trgm` logs a search-degradation warning.

#### DATA-001 · Erase person
- **Priority:** P1 · **Permissions:** `crm.delete`
- **Acceptance criteria:** Immediate hard deletion of a contact or lead and their personal data per Architecture §23.4, with typed confirmation. The audit entry keeps only the record ID. Warn if the person is linked to a Finance OS customer (the peer data must be handled in Finance OS separately).

#### DATA-002 · Delete user account
- **Priority:** P1
- **Acceptance criteria:** Not allowed while the user is the last Owner anywhere. Password re-entry. Attribution becomes "Deleted user". Assignments are cleared or reassigned by workspace Admins.

---

## 8. User Workflows

### 8.1 First-time setup

1. The operator installs (README), sets secrets, `APP_URL`, `DATABASE_URL`, `INTERNAL_APP_URL`, and optionally SMTP.
2. Migrations run. App and worker start. Readiness OK.
3. The first user registers → personal workspace with the default pipeline and activity types.
4. Onboarding: currency, time zone, optionally create a business workspace, invite teammates, add the first marketing account.
5. The empty dashboard suggests: "Add a lead", "Create a deal", "Import marketing data".

### 8.2 Registration through invitation

```mermaid
sequenceDiagram
    autonumber
    actor Admin
    participant AOS as Agency OS
    participant Mail as SMTP (optional)
    actor Invitee
    Admin->>AOS: Invite email as Member
    AOS->>AOS: Create invitation (48 h, single use) and audit
    alt SMTP configured
        AOS->>Mail: Send invitation
        Mail-->>Invitee: Email with link
    else no SMTP
        AOS-->>Admin: Copyable link with privacy warning
        Admin-->>Invitee: Share privately
    end
    Invitee->>AOS: Open link, then sign in or register
    AOS->>AOS: Check expiry, unused, email match, then create membership
    AOS-->>Invitee: Workspace dashboard
```

### 8.3 Workspace creation

User menu → New workspace → name, slug, currency, time zone → seeded pipeline and activity types → invite members.

### 8.4 Daily: lead to deal

1. Create a lead (or receive one via API, P1) → status New.
2. Call the lead → log a call activity with next action "Send proposal" due Friday → task created.
3. Qualify → Convert: the dialog matches the existing company "Acme" by email domain and creates the contact → creates the deal "Acme website redesign" in New Lead with value 12,000 USD.
4. Over the following weeks, drag the deal to Qualified, Proposal, Negotiation. Each move is saved and recorded.
5. Drop on Won → confirm → "Mark Acme as client" checked → client created.

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant B as Board (client)
    participant S as Server
    participant DB as PostgreSQL
    U->>B: Drag deal card to Proposal
    B->>B: Optimistic move
    B->>S: moveDeal(dealId, toStage, neighbors, expectedVersion, mutationId)
    S->>S: Authorize, validate stage belongs to pipeline
    S->>DB: BEGIN, check version, compute rank, update deal, insert stage history, activity and audit, COMMIT
    alt success
        S-->>B: New version and rank
    else conflict or error
        S-->>B: 409 or error
        B->>B: Revert card and show message
    end
```

### 8.5 Daily: follow-ups

Open Tasks → Today (my time zone) and Overdue → open the related record → log the outcome → complete the task or reschedule. Optional 08:00 email digest.

### 8.6 Monthly: import marketing data and report

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant W as Web
    participant J as Worker
    participant DB as PostgreSQL
    U->>W: Upload traffic.csv for account acme.com
    W->>DB: Create batch (UPLOADED) and store file
    W->>J: import.parse
    J->>DB: Structure and adapter proposal (NEEDS_MAPPING)
    U->>W: Confirm template, map Users to unique_visitors, choose date format
    W->>J: import.validate
    J->>DB: Normalize, skip total rows, classify new, unchanged and conflicting (IN_REVIEW)
    U->>W: Review rejected rows, choose Replace with new values, confirm
    W->>J: import.commit
    J->>DB: Single transaction writes and supersedes observations (COMPLETED)
    U->>W: Open client analytics, Last 30 days
    U->>W: Export PDF
    W->>J: report.render
    J->>W: Headless render of the token-protected print route
    J->>DB: Store PDF and mark ready
    W-->>U: Download report
```

### 8.7 Export

Lists and analytics tables → "Export CSV/XLSX" → immediate download, or a background job with notification for large exports.

### 8.8 Settings

Workspace (time zone, currency, locale), members and invitations, pipelines and stages, activity types, marketing accounts and templates, notifications (per user), integrations (P1), AI (P2), data (exports, deletion), personal account (sessions, password, time zone, 2FA P1).

### 8.9 Integration setup (Finance OS, P1)

Per Architecture §16.2: create the connection in Finance OS → copy the key and secret → Agency OS Settings → Integrations → Connect Finance OS → paste → copy the receiver URL into Finance OS → Verify → test event → Active. Then "Send to Finance OS" on clients.

### 8.10 Error recovery

| Situation | Recovery |
|---|---|
| Deal moved to the wrong stage | Move it back (both moves are recorded in history) |
| Deal wrongly marked Won or Lost | Reopen (Admin or deal owner). History preserved. |
| Duplicate contacts created before dedupe | Merge (P1). Until then, archive one and re-associate manually. |
| Wrong import mapping committed | Revert the batch (newest first) → re-import with the correct mapping |
| Corrected export from the source | Re-import with "Replace with new values" |
| Report generation failed | Retry. If it fails repeatedly, check renderer readiness (operator). |
| Finance OS sync failed | Automatic retries, then manual retry from the client page or integration log |
| Concurrent edit conflict | Reload, re-apply, save |
| Locked out without SMTP | Operator reset procedure (planned, OQ-09) |

---

## 9. User Roles and Permissions

| Capability | Owner | Admin | Member | Viewer |
|---|:-:|:-:|:-:|:-:|
| View all CRM and analytics data, timelines, dashboards | ✓ | ✓ | ✓ | ✓ |
| Generate PDF reports, export analytics views | ✓ | ✓ | ✓ | ✓ |
| Create and edit companies, contacts, clients, leads, deals | ✓ | ✓ | ✓ | — |
| Archive records | ✓ | ✓ | ✓ | — |
| Delete, restore, merge (P1), erase person (P1) | ✓ | ✓ | — | — |
| Convert leads, move deals on the board, mark won or lost | ✓ | ✓ | ✓ | — |
| Reopen won or lost deals | ✓ | ✓ | own deals | — |
| Log activities, edit own activities | ✓ | ✓ | ✓ | — |
| Edit or delete anyone's activities | ✓ | ✓ | — | — |
| Create, assign, and complete tasks | ✓ | ✓ | ✓ | — |
| Manage marketing accounts, run imports, manual entry | ✓ | ✓ | ✓ | — |
| Revert imports, download source files | ✓ | ✓ | — | — |
| Export CRM lists (bulk personal data) | ✓ | ✓ | ✓ | — |
| Configure pipelines, stages, activity types | ✓ | ✓ | — | — |
| Workspace settings, members (non-owners), integrations, AI, audit log | ✓ | ✓ | — | — |
| Send data via integrations (Finance OS, VTA) | ✓ | ✓ | ✓ | — |
| Manage Owners, transfer ownership, delete workspace | ✓ | — | — | — |

Product-specific rules: nobody changes their own role. The last Owner is protected. API keys never exceed Member and their scopes. All members see all workspace records in MVP (no private records, OQ-04). Assignment (`owner` of a deal or lead) means responsibility, not visibility. Permission failures show clear messages and are enforced on the server.

---

## 10. Interface Requirements

### 10.1 Navigation

Sidebar (desktop) or drawer and bottom bar (mobile):

- **Dashboard**
- **Sales**: Leads, Deals (Board or List), Companies, Contacts, Clients
- **Work**: Tasks (Today, Overdue, Upcoming), Activities
- **Analytics**: Overview, Traffic, Content, Audience, Accounts, Imports
- **Reports**
- **Settings**

Top bar: workspace switcher, global search (⌘/Ctrl-K), quick-add (lead, deal, task, activity), notifications, user menu.

### 10.2 Key pages

| Page | Key components |
|---|---|
| CRM dashboard | Four cards with definitions and filters, recent activities, today's tasks, deals closing soon |
| Deals board | Stage columns (virtualized cards, paged), column totals per currency, Won and Lost drop zones, filters bar (search, owner, date field and range, stage, value), board or list toggle |
| Deal detail | Header (value, stage, owner, status), stage history, timeline, tasks, related records, quick actions (log activity, add task, mark won or lost) |
| Company, contact, client, and lead pages | Profile, related records, timeline, tasks. Client page adds Analytics, Reports, and Billing (Finance OS, P1) tabs. |
| Tasks | Today, Overdue, Upcoming, No date. Filters. Quick complete. |
| Analytics overview | Account and client selector, range presets, four cards with comparison and coverage, freshness labels, Export PDF |
| Traffic | Line chart with gaps, previous-period overlay, sources donut with table |
| Content | Top content table sortable by views or conversions |
| Audience | Location table by available level, level selector |
| Imports | Wizard: Upload → Structure → Mapping → Review → Confirm → Result. History list and batch detail. |
| Reports | Generated reports list and status |

### 10.3 Design system

Product-specific design on shadcn/ui and Radix: calm, dense-enough layouts for daily use, tabular numerals for values, consistent currency and metric formatting (display only), status communicated by text and icon (not color alone), restrained motion (drag feedback only, respects reduced motion). Charts share a consistent palette and always offer data-table alternatives. Dark mode P1.

### 10.4 Responsive behavior

Usable from 360 px. On mobile the board shows one stage column at a time with swipe and stage tabs, and moves are also possible via a "Move to stage" menu (no drag required). Tables become cards. Touch targets ≥ 44 px.

### 10.5 States

- **Loading:** skeletons and streaming. Pending buttons are disabled during submission.
- **Empty:** guided next actions (for example "No deals yet. Create your first deal").
- **Error:** inline field errors, toasts plus banners, segment error boundaries with request ID, "Not found" for foreign or missing records.
- **Analytics:** explicit "No data", "Not available for this range", "Partial data", and "Data through <date>" states.
- **Background:** import, report, and export status chips with completion notifications.

### 10.6 Accessibility

WCAG 2.2 AA target. Keyboard drag-and-drop with live-region announcements on the board. Focus management in dialogs. Labels on all inputs. Charts with tables. axe checks in E2E.

---

## 11. Data Requirements

(Technical model: Architecture §11.)

| Entity | Required | Optional | Validation |
|---|---|---|---|
| Company | name | website, domain, industry, size, phone, address, owner, notes | unique domain per workspace. URL format. |
| Contact | first or last name, or email | phone, title, company, owner, notes | unique email per workspace. Email format. |
| Client | company XOR contact, status | client since, account manager, notes | one per company or contact |
| Lead | name or email, source | phone, company name, source detail, owner, notes | email format |
| Pipeline stage | name, kind, position | probability | one won and one lost per pipeline |
| Deal | title, pipeline, stage | value + currency, expected close, owner, company, contact, client | value ≥ 0. Stage in pipeline. ISO currency. |
| Activity | type, occurred at, ≥ 1 association | subject, description, duration, next action | description ≤ 20,000 chars |
| Task | title, assignee, status | description, priority, due date and time, reminder, related record | reminder ≤ due (warning) |
| Marketing account | name, platform | handle or URL, client, reporting time zone, currency | — |
| Observation | account, metric, period, value | content, traffic source, geography, currency | unit rules. No negative counts. |
| Import batch | dataset, file | template | size and type limits |

**Retention:** Architecture §23.5. **Import sources:** CSV, TSV, XLSX exports from any tool (via mappings). Manual entry. API ingestion (P1). Connectors (future). **Exports:** CSV and XLSX lists and analytics (P0), PDF reports (P0), full workspace and per-person exports (P1).

---

## 12. Business Rules

### 12.1 CRM

- One company per domain, one contact per email (per workspace, among non-deleted).
- Leads are separate until converted. Conversion links are permanent.
- A client is a relationship on a company, or on a contact without a company. One per record.
- Assignment ("owner") never restricts visibility in MVP.

### 12.2 Deals

- Status comes from the stage kind. Won and Lost are terminal unless reopened.
- Lost requires a reason. Won records the won date. Reopen clears outcome fields.
- Every stage change creates a history entry. Archive hides without changing status.
- **Pipeline value** = open deals only, per currency. **Won deals** = won within the period and still won. **Open deals** = currently open. **Total leads** = leads created in the period.

### 12.3 Tasks

- Date-only tasks are due on a calendar date in the viewer's time zone. Timed tasks are due at an instant.
- Overdue: date-only after the due date ends. Timed after the due time.
- Reminders are sent once. Completed or cancelled tasks never remind.

### 12.4 Analytics

- Missing ≠ zero. Non-additive metrics (unique visitors, reach) are never summed across days, accounts, or dimensions.
- Average time on page is a weighted average by views.
- Conversions are summed with source definitions disclosed.
- Totals and breakdowns are never added together. An unattributed remainder is shown explicitly.
- Presets are complete days ending yesterday (workspace time zone). The previous period has equal length, immediately before.
- Δ % is unavailable when the previous value is 0 or unavailable. Coverage differences are flagged.
- Geography only at reported granularity.
- Imported revenue and orders are "reported by source", never financial records.

### 12.5 Imports

- One current value per observation key. Newer imports replace changed values by default. Identical values are no-ops.
- Revert newest first. Manual entries outlive reverts.
- Rows are never silently dropped (accepted, rejected, or skipped with reasons).

### 12.6 Edge cases

- A deal with no value counts in open deals but not in pipeline value (reported separately).
- A deal moved Won → Open → Won within the period counts once, with the latest won date.
- A deal whose currency changes keeps history entries with the value and currency at each change.
- A company archived while having open deals → warning. The deals stay open.
- A content item appearing in two accounts is two separate items.
- A month-grain observation partially overlapping a day range is excluded and flagged.
- A user changes time zone → "Today" changes accordingly. Stored data does not change.
- A reopened deal no longer counts in "Won deals" for its original period.

---

## 13. Integration Requirements

| Integration | Mandatory? | Requirement |
|---|---|---|
| PostgreSQL 18 | **Yes** | Own database. `pg_trgm` recommended. |
| Persistent file storage | **Yes** | Local volume |
| Chromium (worker) | Yes for PDF reports | Bundled in the worker image. Native installs need the browser dependencies. |
| SMTP | Optional | Verification, reset, invitations, reminders, digest |
| OAuth providers | Optional (P1) | Sign-in |
| Finance OS | Optional (P1) | Customer upsert and draft invoice requests outbound. Invoice and payment status inbound. |
| Viral Trend Analyzer | Optional (P2) | Content dataset export and analysis results |
| Official marketing APIs | Future | Authorized connectors only. No scraping. |
| AI provider | Optional (P2) | User-supplied credentials |

Every integration has scoped permissions, validation, error handling with visible status, audit, and revocation.

---

## 14. AI Requirements

| Aspect | Requirement |
|---|---|
| Features | All P2: analytics change narrative, import mapping suggestion, record timeline summary, follow-up draft |
| Availability | `AI_FEATURES_ENABLED` instance flag + workspace provider configuration + per-feature toggle + accepted disclosure |
| Configuration | Owner and Admin only. OpenAI-compatible (including local) or Anthropic. Encrypted key. |
| Disclosure | Exact fields per feature. Personal data only in timeline and follow-up features, with masking of emails and phones. |
| Authority | Display-only or user-confirmed. Never computes or alters metrics, deal outcomes, or stored fields on its own. |
| Fallback | All core features work without AI. Failures are silent and non-blocking (with notice). |
| Validation | Schema-validated outputs. Escaped rendering. No tool use. |
| Limitations | May be inaccurate. Clearly labeled. Prompt injection via imported text limited to misleading display text. |

---

## 15. Non-Functional Requirements

| Category | Requirement |
|---|---|
| Security | Threat model Architecture §22. OWASP ASVS L2 as a review checklist (provisional, not a certification). Sandboxed PDF renderer. Verified webhooks. SSRF guard. Secure cookies and CSP. Encrypted secrets. |
| Privacy | No telemetry. Third-party PII handled with minimal fields, export, and erasure (P1). Logs free of PII. |
| Performance (provisional) | List and board column p95 ≤ 500 ms. Global search ≤ 1 s. Analytics overview ≤ 1 s for 90 days and 10 accounts. Board move perceived instantly (optimistic) with server confirmation ≤ 500 ms. 50k-row import ready for review ≤ 2 min. Report PDF ≤ 60 s. |
| Reliability | Transactional moves, conversions, and commits. Idempotent jobs and moves. No lost inbound events (de-dup plus peer retries). Outbox-backed outbound sync. |
| Scalability | Single instance default. Stateless web. Documented envelope (Architecture §26.1). |
| Accessibility | WCAG 2.2 AA target. Keyboard board operation. |
| Maintainability | Module boundaries, pure domain logic, ADRs, strict TypeScript |
| Compatibility | Node.js 24, PostgreSQL 18. Latest two versions of Chrome, Firefox, Safari, Edge. Mobile Safari and Chrome. |
| Data integrity | INV-01…INV-26 enforced in code and DB where specified. Concurrency tests in CI. |
| Usability | First deal on the board within 5 minutes of sign-up (provisional, usability tests). Every metric explained. |
| Internationalization | Locale-aware formatting. ISO currencies and countries. English-only UI in MVP, strings externalized. |
| Operability | Health checks, structured logs, documented backup, restore, and upgrade |

---

## 16. Error and Edge-Case Requirements

| # | Scenario | Required behavior |
|---|---|---|
| E1 | Invalid input | Field errors. Nothing saved. |
| E2 | Duplicate submissions (double-click, retries) | Idempotency → one record or one move |
| E3 | Two users move the same deal | One succeeds. The other gets a conflict and the card refreshes. |
| E4 | Two users drop cards into the same position | Both persist with deterministic order. No lost cards. |
| E5 | Network drop during drag | Optimistic state reverts. Retry offered. |
| E6 | Permission failures | Server-enforced. Clear message. UI hides actions but never relies on it. |
| E7 | Cross-workspace ID manipulation | Not found. No leakage (including search). |
| E8 | Time zones and DST for tasks and periods | Rules in §12.3 and §12.4. Boundary tests. |
| E9 | Malformed import (preambles, totals rows, merged headers, BOM, mixed encodings) | Detected, overridable, rows rejected or skipped with reasons, never dropped silently |
| E10 | Hostile files (zip bombs, macros, huge rows) | Rejected or capped with clear messages |
| E11 | Ambiguous dates | User must choose |
| E12 | Missing metrics | Absent, shown as "No data" or "Not available", never 0 |
| E13 | Conflicting re-import | Policy applies (default replace). Preview shows diffs. |
| E14 | Revert out of order | Blocked with a list of newer dependent batches |
| E15 | Source lacks unique visitors, geography, or source breakdown | Cards and sections show "not provided by this source" |
| E16 | Comparison period with less data | Partial-data warning with coverage figures |
| E17 | Report renderer down | Export Failed with retry. Readiness reports degraded. |
| E18 | Finance OS unreachable | Sync retries, then Failed with manual retry. Nothing else affected. |
| E19 | Forged or replayed webhook | 401 or duplicate-ignored. No data change. |
| E20 | Webhook for an unlinked customer | Ignored and logged |
| E21 | Out-of-order finance events | Newer state wins by `occurredAt` |
| E22 | SMTP failure | Reminder retried. In-app still works. Invitations still creatable via link. |
| E23 | Member removed with open deals and tasks | Reassignment prompt. Jobs for them stop. |
| E24 | Database unavailable | 503 and retry guidance. No partial writes. |
| E25 | Storage full | Uploads, reports, and exports fail clearly. Readiness degraded. |
| E26 | Stage deleted while a user is dragging into it | Move rejected (stage not found). The board refreshes. |
| E27 | Lead converted concurrently by two users | One succeeds. The other gets "Already converted". |

---

## 17. MVP Scope

### 17.1 P0 — Essential (first functional release)

- AUTH-001, 002, 003, 004, 007
- WORKSPACE-001 … 005, 007
- CRM-001, 002, 003, 005
- LEAD-001, 002, 003
- PIPELINE-001 (single pipeline editing)
- DEAL-001 … 007
- DASH-001
- ACTIVITY-001 … 004
- TASK-001, 002, 003
- SEARCH-001, 002
- ANALYTICS-001 … 008
- IMPORT-001 … 009
- REPORT-001, 002
- EXPORT-001
- AUDIT-001, OPS-001, OPS-002

### 17.2 P1 — Important

AUTH-005, AUTH-006, WORKSPACE-006, WORKSPACE-008, CRM-004 (merge), multiple pipelines (PIPELINE-001 extension), DASH-002, TASK-004, ANALYTICS-009 (custom range), ANALYTICS-010 (custom metrics), IMPORT-010 (validated presets), IMPORT-011 (CRM CSV import), EXPORT-002, EXPORT-003, API-001, INTEGRATION-001 … 005 (Finance OS), DATA-001, DATA-002, dark mode, workspace logo on reports.

### 17.3 P2 — Future

INTEGRATION-006, 007 (Viral Trend Analyzer), AI-001 … 004, REPORT-003 (scheduled emails), official API connectors, outbound generic webhooks, email and calendar sync, custom fields, saved views, map visualization, private records and teams, multiple companies per contact, S3 storage, rollups and partitioning, translations.

---

## 18. Release Roadmap

No dates. Releases ship when exit criteria are met.

| Release | Theme | Contents | Exit criteria |
|---|---|---|---|
| 0.1 Foundation | Run it | Repo setup, Compose and native, config validation, auth, workspaces, roles, invitations, settings, audit, health, CI with isolation harness | Isolation and permission suites green. README install by a fresh tester. |
| 0.2 CRM core | Records | Companies, contacts, clients, leads with conversion and dedupe, lists, search | Dedupe and conversion tests. Search isolation tests. |
| 0.3 Pipeline | Sell | Pipeline configuration, board with drag and drop, deal lifecycle, history, CRM dashboard | Concurrency and idempotency tests. Dashboard formula fixtures. Keyboard drag E2E. |
| 0.4 Follow-through | Act | Activities, timelines, tasks, reminders, digest | Time-zone boundary tests. Reminder idempotency. |
| 0.5 Analytics | Measure | Accounts, datasets, import pipeline, manual entry, overview, traffic, sources, content, audience, client analytics | Import corpus, aggregation property tests, no-zero-fill tests |
| 0.6 Reports | Deliver (**MVP / first alpha**) | PDF reports, report history, CSV and XLSX exports | Renderer sandbox tests. PDF parity with screen. All P0 criteria verified. Security review. |
| 0.7 Connect | Interoperate | REST API, API keys, Finance OS integration, CRM CSV import, merge, full export | Contract tests against Finance OS fixtures. Webhook security tests. |
| 0.8 Extend | Grow | Custom ranges and metrics, validated presets, weighted pipeline, 2FA, OAuth, erase person | Beta readiness review |
| 1.0 Stable | Production | Hardening, docs, upgrade guarantees | No known critical defects. Upgrade path tested. |
| Later | P2 | VTA integration, AI, connectors, scheduled reports | Per feature |

---

## 19. Acceptance and Definition of Done

A requirement is **done** when:

1. All acceptance criteria are verified (automated where feasible, documented manual checks otherwise).
2. Server-side Zod validation is complete, with clear errors.
3. Permission matrix tests are added. New tenant resources are registered in the isolation test matrix.
4. Tests are written: unit (domain), integration (DB, transactions), component (UI states), E2E for critical journeys, and regression tests for fixed bugs.
5. Loading, empty, error, conflict, permission, and (for analytics) "not available" and partial-data states are implemented.
6. Security review is done for new inputs, files, outbound calls, rendered text, and links. Audit events are added. No PII or secrets in logs.
7. Accessibility is checked (keyboard path, axe clean).
8. Documentation is updated (PRD, Architecture, README, OpenAPI snapshot, migration notes).
9. Migrations are non-destructive and tested from empty and from the previous release.
10. CI is fully green (lint, typecheck, unit, integration, isolation, E2E).
11. No invariant (`INV-xx`) is weakened without an approved ADR.

---

## 20. Success Metrics

No telemetry exists. Metrics come from tests, moderated usability sessions, voluntary feedback, and the public repository.

| Area | Metric | Target (provisional) | How measured |
|---|---|---|---|
| Pipeline reliability | Confirmed lost or inconsistent stage-change defects | 0 | Issue label `pipeline-integrity`, concurrency suite |
| Data quality | Duplicate contact email or company domain records | 0 (structurally prevented) | DB constraints and tests |
| Analytics honesty | Confirmed fabricated, zero-filled, or invalidly aggregated value defects | 0 | Issue label `analytics-correctness`, property tests |
| Efficiency | Time to log an activity with a follow-up task | ≤ 30 s median | Usability tests |
| Efficiency | Monthly client report (import with saved mapping + PDF) | ≤ 15 min | Usability tests |
| Adoption ease | First deal on the board after sign-up | ≤ 5 min median | Usability tests |
| Import robustness | Synthetic corpus files processed correctly | 100% | CI |
| Self-hosting | Fresh install success from README | ≥ 90% of testers | Install sessions, community reports |
| Security | Fix or mitigation of confirmed high or critical issues | ≤ 14 days | Advisory records |
| Community | First response to issues | ≤ 7 days | GitHub |
| Accessibility | Critical axe violations on key pages | 0 | CI |

Stars and downloads are not goals.

---

## 21. Assumptions and Open Questions

| ID | Question | Current assumption | Impact | Recommended resolution | Owner approval? |
|---|---|---|---|---|---|
| OQ-01 | License | **Resolved (2026-12-07): Apache-2.0**, LICENSE file added | Fork and contribution terms | — | Decided by owner |
| OQ-02 | Lead as separate entity vs lifecycle stage on contacts | Separate entity (ADR-007) | Data model, metrics | Keep. Validate in usability tests. | Yes |
| OQ-03 | Client as a relationship record (company XOR contact) | ADR-006 | Data model, UI language | Keep. Validate wording ("client" vs "company"). | Yes |
| OQ-04 | Per-record privacy (private deals or contacts, teams) | Not in MVP. All members see all records. | Agencies with sensitive accounts | Use separate workspaces. Consider teams in P2. | Yes |
| OQ-05 | Can Members reopen won or lost deals? | Only their own deals | Workflow friction vs integrity | Keep. Revisit with feedback. | No |
| OQ-06 | Default analytics preset end date (yesterday vs today) | Ends yesterday (ADR-019) | Perceived freshness | Keep, plus freshness label | No |
| OQ-07 | Showing Σ daily unique visitors as a secondary value | Shown with a clear label | Risk of misinterpretation | Usability-test the wording. Option to hide. | Yes |
| OQ-08 | PDF renderer choice (Chromium vs react-pdf) | Chromium in worker (ADR-014) | Image size, sandbox complexity | Spike in 0.6. Fallback documented. | Yes |
| OQ-09 | Password recovery without SMTP | Operator command (to build) | Lockout risk | Design in 0.1 | No |
| OQ-10 | Finance OS contract alignment | As planned in the finance-os repo (§14–16 there) | Integration compatibility | Shared contract fixtures before 0.7 | Yes (cross-project) |
| OQ-11 | Viral Trend Analyzer contract | Provisional names (`analysis.completed`) | P2 integration | Define jointly when VTA docs exist | Yes (cross-project) |
| OQ-12 | Validated presets: which tools first | Common website analytics exports and Instagram insights exports | Import convenience | Collect anonymized sample exports from users. Never guess formats. | No |
| OQ-13 | Retention of raw import rows (90 days) | 90 days, configurable | Storage vs auditability | Keep default | No |
| OQ-14 | Email reminder detail level | Minimal (title and link) | Privacy vs convenience | Per-user setting to include more | No |
| OQ-15 | Weighted pipeline probabilities defaults | 10/25/50/75% | Forecast quality | Editable per stage. P1. | No |
| OQ-16 | Project domain, security contact, repository URL | Unknown. Placeholders used. | Links, disclosure process | Provide before release | **Yes** |

**Standing assumptions:** single currency per deal; no FX conversion; analytics data comes from user exports, manual entry, or (future) authorized connectors only; operators are responsible for legal compliance in handling contact data; English-only UI in MVP; target scale per Architecture §26.1.

---

*End of PRD.md*
