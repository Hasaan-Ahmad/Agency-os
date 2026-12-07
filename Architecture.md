# Agency OS — Architecture Specification

> **This document describes the target architecture.** Implementation has started (pre-alpha). §0 lists what exists today and where the code deliberately deviates from this design; everything not listed there is still design.

## 0. Implementation Status (2026-12-07)

| Area | Status |
|---|---|
| Stack | Implemented with the pinned versions: Next.js 16.5 (`proxy.ts`), React 19.3.1, Prisma 7.10.1 (`prisma-client` generator, `@prisma/adapter-pg`, `prisma.config.ts`), Better Auth 1.7, pg-boss 12, Zod 4, Tailwind 4, dnd-kit 6, Recharts 3, csv-parse 7, Vitest 5. |
| Database | Schema in `prisma/schema.prisma` with composite tenant FKs `(workspaceId, id)` on 36 relations. Hand-written SQL in `prisma/migrations/*_constraints`: `pg_trgm` and trigram indexes (§21), unique normalized company domain and contact email per workspace (INV-09), client has exactly one party, one WON and one LOST stage per pipeline, stage guard (no deleting stages with deals), deal status must match its stage kind (trigger), won/lost timestamp consistency, frozen converted leads (INV-08), append-only `deal_stage_history` and `audit_event`, one current `metric_observation` per natural key (supersede versioning), period order checks. |
| Implemented modules | workspace (bootstrap, context), auth (registration policy, personal workspace hook, viewer role, invitations, DB-backed rate limits), authz (single permission catalog), crm (companies, contacts, clients, possible-duplicate warnings), leads (status, disqualify, conversion with match suggestions), deals (pipelines and stages, fractional-rank board with rebalance, optimistic versions, lifecycle transitions, reopen, history, CRM metrics), activities (types incl. custom, multi-record associations, next-action task, edit audit, soft delete), tasks (date-only and timed, buckets), search (ILIKE + trigram similarity), exports (CRM CSV, formula injection neutralized), analytics (accounts, datasets, metric catalog, manual entry, aggregation engine per §13.4, overview, printable report), ingestion (CSV structure detection, mapping proposal and templates, row validation, review, commit with SUPERSEDE or KEEP_EXISTING, revert, cancel), storage (local files, atomic writes), audit, health endpoints, worker (pg-boss maintenance and heartbeat). |
| Not yet implemented | XLSX import and Excel export (ADR-016), server-side PDF rendering (ADR-014), email reminders and daily digest (TASK reminders), REST API, API keys and webhooks (§14–16), Finance OS and Viral Trend Analyzer integrations, record merge, CRM CSV import, custom date ranges and custom metrics, weighted pipeline and win rate, AI (ADR-025), 2FA/OAuth, workspace/account deletion, full data export and per-person erasure, Prisma guard extension (§12 layer 3), ESLint module-boundary rules, Playwright end-to-end tests. |
| Deviations | (1) **Imports run inside the request**, not as worker jobs: files are capped at `UPLOAD_MAX_BYTES` (20 MB) and 50,000 rows, so parsing and validation finish within one request. The import status machine is the same, so moving to jobs later does not change the data model. (2) **PDF reports**: a print-optimized report page (`/analytics/report`) is printed with the browser's "Save as PDF" instead of headless Chromium in the worker (ADR-014). (3) **Time zone for "today"** (tasks, dashboard) is the workspace time zone, not a per-user time zone (ADR-023). (4) **Geography** is stored as text columns (`country`, `region`, `city`) on observations as provided by the source; no geo reference tables. (5) Breakdown imports carry no "exhaustive" flag; overview shares are computed over the values present and unattributed totals are shown only when the source provides them. (6) **Soft-deleted CRM records are kept** (restorable by an operator) and not purged by the worker; a purge job will come with workspace deletion. (7) Application services access Prisma directly with workspace-scoped queries instead of a separate repository layer. (8) User references (owner, assignee) are validated against workspace membership in the service layer. |
| Verification | 65 unit + 32 integration tests (real PostgreSQL 18) pass, including a cross-workspace isolation suite; lint and production build pass; HTTP smoke test of all pages passes; drag-and-drop, Lost-reason dialog and imports were checked in a browser. The Docker Compose stack (build, start, smoke test, restart persistence, backup and restore) is verified in CI on every push. |

---

## 1. Document Control

| Field | Value |
|---|---|
| Product | Agency OS |
| Repository | `agency-os` |
| Document version | 0.1.0 (initial architecture baseline) |
| Status | **Draft for owner review.** In development (pre-alpha); see §0 |
| Last updated | 2026-12-07 |
| Architecture owner | Repository owner (placeholder: `<ARCHITECTURE_OWNER>`) |
| Companion documents | [`PRD.md`](./PRD.md) (what the product must do), [`README.md`](./README.md) (public introduction) |
| Scope | Technical architecture of the self-hostable Agency OS application, covering the CRM and sales pipeline, activities and tasks, and marketing analytics: runtime, modules, data model, security, integration contracts, operations, and testing. Covers Agency OS only. Finance OS and Viral Trend Analyzer appear only as optional integration peers. |

### 1.1 Decision status legend

| Label | Meaning |
|---|---|
| **Approved** | Follows from the mandated baseline (stack, ecosystem rules) or a non-negotiable correctness or security requirement. Change only through a new ADR. |
| **Provisional** | A reasoned default. Implement it, but revisit with implementation evidence. |
| **Deferred** | Intentionally not built in the MVP. Has a documented trigger for revisiting. |
| **Verify** | Depends on external library behavior or versions that must be confirmed against official documentation when implementation begins. |

### 1.2 How to use this document (humans and AI coding agents)

1. §12 (Data Ownership and Isolation) and §13 (Domain Rules and Invariants) are **non-negotiable**. Code that breaks them is a defect.
2. Every schema change requires a migration plan (§11, §30).
3. Requirement IDs (for example `DEAL-004`) come from `PRD.md`. Invariant IDs (`INV-xx`) come from §13. Cite them in code comments, tests, and pull requests.
4. When this document and the code disagree, fix one of them in the same pull request.

### 1.3 Ecosystem consistency

Agency OS is one of three independent products (Agency OS, Finance OS, Viral Trend Analyzer). They share **conventions**, not infrastructure: the same stack, workspace and role model, `/api/v1` REST style, RFC 9457 errors, workspace-scoped API keys, Standard Webhooks–compatible HMAC-SHA256 signatures, and outbox-based delivery. The Finance OS contract this document relies on is the one *planned* in the `finance-os` repository's `Architecture.md` (§14–16). Neither side is implemented yet.

---

## 2. Executive Summary

**Agency OS** is a self-hostable, open-source **CRM and marketing analytics** application for freelancers, digital agencies, marketers, consultants, and small businesses. It combines:

1. **CRM and sales management.** Companies, contacts, clients, leads, deals on a visual drag-and-drop pipeline, activity timelines, tasks and follow-ups, search, and a CRM dashboard.
2. **Marketing analytics.** Importing the user's own marketing data (website traffic, Instagram insights, social performance, sales reports) from CSV and Excel files or manual entry through a **source-adapter** pipeline. The data is normalized into metric observations with explicit definitions and shown as overview metrics with period comparisons, traffic trends, traffic sources, top content, and audience location, with **PDF reports** per client.

The analytics area measures the **user's own** marketing performance. It is not a social listening, scraping, or competitor-research tool (content research belongs to Viral Trend Analyzer). Agency OS is **not** accounting software. Marketing-reported sales and won deal values are never financial accounting entries (Finance OS is the optional financial companion).

### 2.1 Architecture in one paragraph

Agency OS is a **modular monolith** in strict TypeScript on **Next.js 16 (App Router)** and **React 19.3**, running on **Node.js 24 LTS**, with **PostgreSQL 18** as its only mandatory infrastructure. Data access uses **Prisma ORM 7** with the official PostgreSQL driver adapter. **Better Auth** and its organization plugin provide authentication and workspaces. A **separate worker process** from the same codebase runs **pg-boss** jobs: imports, report rendering, reminders, integration sync, and webhook processing. Files live on a persistent local volume behind a storage adapter. Marketing data is stored as **metric observations** tied to canonical **metric definitions**, so the system can tell additive metrics from non-additive ones and never invents or zero-fills missing values. Integrations with Finance OS and Viral Trend Analyzer are optional and use versioned REST and HMAC-signed webhooks. AI is optional, off by default, and never authoritative.

### 2.2 Deployment shape (MVP)

```
[ Reverse proxy / TLS (operator-provided) ]
            │
      ┌─────┴─────┐            ┌────────────────────────────────┐
      │  web app  │            │ worker (same codebase)          │
      │ (Next.js) │            │ jobs + PDF report rendering     │
      └─────┬─────┘            └───────────────┬────────────────┘
            │                                  │
      ┌─────┴──────────────────────────────────┴─────┐   ┌──────────────────────────┐
      │ PostgreSQL 18 (public schema + pgboss schema) │   │ Persistent file volume    │
      └───────────────────────────────────────────────┘   │ (imports, reports, files) │
                                                          └──────────────────────────┘
```

---

## 3. Goals and Non-Goals

### 3.1 Goals

| ID | Goal |
|---|---|
| G-1 | Fully self-hosted: the application, PostgreSQL, and a file volume. No mandatory third-party service and no dependency on the original developer. |
| G-2 | A dependable CRM: no duplicated people or companies by design, reliable pipeline stage changes with full history, and precise dashboard definitions. |
| G-3 | Honest analytics: explicit metric definitions, source compatibility rules, no fabricated or zero-filled values, and documented comparison semantics. |
| G-4 | A source-agnostic import architecture: adapters and mapping templates, never hardcoded to one provider's CSV layout, with a path to official API connectors. |
| G-5 | Strict workspace isolation enforced on the server and reinforced in the database, with mandatory isolation tests. |
| G-6 | Individuals and teams through one workspace and role model. |
| G-7 | Client-facing PDF reports generated securely on the user's own server. |
| G-8 | Optional, explicit, revocable interoperability with Finance OS and Viral Trend Analyzer. |
| G-9 | An operable, maintainable codebase that can grow for years without rewrites. |

### 3.2 Non-Goals

| ID | Non-Goal | Rationale |
|---|---|---|
| NG-1 | Accounting, invoicing, payments, expenses | Finance OS covers these. Agency OS may *display* invoice status received from Finance OS. |
| NG-2 | Scraping social platforms or websites for metrics | Unreliable, frequently against platform terms, and a security and SSRF liability. Data comes from user exports, manual entry, or (future) official authorized APIs. |
| NG-3 | Competitor or niche content research, viral pattern analysis | Viral Trend Analyzer's domain. |
| NG-4 | Being a web analytics tracker (tracking scripts, cookies on client sites) | Agency OS ingests reports. It does not collect visitor-level data. |
| NG-5 | Marketing automation (email campaigns, sequences), ad buying | Out of scope. May integrate later. |
| NG-6 | Email inbox sync or calendar sync in the MVP | Requires provider OAuth integrations. Deferred (P2). |
| NG-7 | Visitor-level or individual-level location inference | Privacy and accuracy. Only aggregate geography the source provides. |
| NG-8 | Microservices, Kubernetes-first, Redis, a search engine, or a message broker as requirements | Premature for the audience. |
| NG-9 | Hosted SaaS by the project | Self-hosting first. |
| NG-10 | Regulatory compliance claims (GDPR, CCPA, SOC 2, etc.) | No verified compliance program. |
| NG-11 | Currency conversion of deal values | Values are kept per currency. Explicit FX is a P2 consideration. |

---

## 4. Architecture Principles

| # | Principle | In practice |
|---|---|---|
| P-1 | **Self-hosting first** | PostgreSQL plus a writable volume are the only mandatory dependencies. SMTP, OAuth, AI, and integrations are optional. |
| P-2 | **Modular monolith** | One codebase, two entrypoints (web and worker). Modules own their tables and expose public interfaces. |
| P-3 | **Privacy by default** | No telemetry. No outbound traffic unless configured. CRM contacts are third-party personal data and are treated as sensitive. |
| P-4 | **Secure by design** | Centralized server-side authorization, untrusted input everywhere, encrypted secrets, SSRF-guarded outbound HTTP, a sandboxed PDF renderer. |
| P-5 | **Workspace isolation** | `workspace_id` on every tenant row, verified workspace context, composite tenant foreign keys, isolation test matrix. |
| P-6 | **Data ownership** | Export everything. Delete deliberately. Keep provenance of imported data. |
| P-7 | **API-first interoperability** | Versioned REST and signed webhooks. Never share a database. |
| P-8 | **Explicit semantics over convenience** | Metric definitions with units and aggregation rules. No silent zero-filling. Precise dashboard formulas. |
| P-9 | **Testability** | Pure domain logic (stage transitions, metric aggregation, normalization, comparisons) is exhaustively unit-tested. |
| P-10 | **Maintainability** | Boring, well-supported libraries, ADRs for significant decisions. |
| P-11 | **Progressive scalability** | Single instance by default, a stateless web tier, keyset pagination, background jobs. |
| P-12 | **No unnecessary infrastructure** | PostgreSQL covers data, jobs, rate limits, and search (with `pg_trgm`). |

---

## 5. Technology Stack

### 5.1 Version verification summary

Checked against official or primary sources on **2026-12-06**. Pin exact versions at implementation start and re-verify then.

| Technology | Target | Verification status |
|---|---|---|
| Node.js | 24 LTS | Approved baseline. **Verify** the exact patch at implementation. |
| Next.js | 16.x App Router | Verified: requires Node.js ≥ 20.9. `middleware.ts` is renamed to `proxy.ts` (Node.js runtime by default) and `middleware.ts` is deprecated. |
| React / React DOM | 19.3 | Verified: released 2026-09-09. **Verify** that the pinned Next.js 16.x minor supports it. |
| TypeScript | 5.x strict | **Verify** minimums required by Prisma 7 and Next.js 16. |
| PostgreSQL | 18 | Approved. Native `uuidv7()`. Official Docker image volume path is `/var/lib/postgresql` (PGDATA `/var/lib/postgresql/18/docker`). `pg_trgm` is a contrib extension marked trusted (**Verify** that non-superuser creation works in the target deployment). |
| Prisma ORM | 7.x stable (not 8 pre-releases) | Verified: `prisma.config.ts` at the project root holds the datasource URL, a driver adapter is mandatory (`@prisma/adapter-pg` + `pg`), and `.env` is not loaded automatically. **Verify** ESM and generator specifics. |
| Better Auth | 1.x latest stable | **Verify** organization-plugin APIs (custom roles via access control, invitation expiry options). |
| pg-boss | 12.x | Verified: requires Node ≥ 22.12 and PostgreSQL ≥ 13. Per-queue dead-letter queues, retries with backoff, cron scheduling. |
| Tailwind CSS / shadcn/ui / Radix / Lucide | 4.x / current | Approved baseline. |
| Zod | 4.x | Approved. Native JSON Schema output used for OpenAPI 3.1. |
| React Hook Form / TanStack Table / Recharts / dnd-kit | current | **Verify** React 19.3 compatibility. dnd-kit is **central** here (pipeline board). |
| Vitest / React Testing Library / Playwright | current | Approved. Playwright's Chromium is **also** proposed as the PDF renderer (ADR-014, Provisional). |
| decimal.js | 10.x | Provisional: deal values and reported revenue arithmetic. |
| ExcelJS, csv-parse | current | Provisional: spreadsheet and CSV parsing and export (ADR-016). |
| pino | current | Provisional: structured logging. |
| nodemailer | current | Provisional: SMTP transport. |

### 5.2 Technology rationale

| Technology | Purpose | Why appropriate | Compatibility concerns | Alternatives | Why not chosen |
|---|---|---|---|---|---|
| **TypeScript (strict)** | One language across UI, server, and worker | Type-safe domain models (stages, metric units) | `noUncheckedIndexedAccess`. `any` banned except at audited boundaries. | JS, separate backend language | Contributor and operational cost |
| **Next.js 16** | Web framework | Server Components keep CRM data server-side. One deployable. | `proxy.ts`. Never cache tenant data across users with Cache Components. | Remix, SvelteKit, SPA + API | Mandated. Avoids a duplicate API layer for the UI. |
| **React 19.3** | UI | Server Components and Actions, `useOptimistic` for board moves | Third-party compatibility | — | Mandated |
| **Node.js 24 LTS** | Runtime | Satisfies pg-boss 12 and Next 16 | Chromium binaries for the PDF renderer in Docker | Bun, Deno | Ecosystem maturity |
| **PostgreSQL 18** | System of record, job queue, search | Transactions, row locks, JSONB, `pg_trgm`, `NUMERIC`, partial unique indexes | Docker volume path change in 18 | MySQL, SQLite | Mandated. pg-boss requires it. |
| **Prisma 7** | Schema, migrations, typed queries | Typed client and migration history | Driver adapter, `prisma.config.ts`. Hand-written SQL for partial and trigram indexes, CHECKs, composite FKs. | Drizzle, Kysely | Mandated |
| **Better Auth** | Auth, sessions, organizations, invitations | Self-hosted, Prisma adapter, organization plugin | Verify role customization | Auth.js, custom | Mandated |
| **Tailwind 4 + shadcn/ui + Radix** | Design system | Accessible primitives, owned source | Radix inline styles affect CSP | MUI, Mantine | Mandated |
| **Zod 4** | Validation and contracts | One schema for validation, types, and OpenAPI | Decimals as strings | Valibot | Mandated |
| **React Hook Form** | Forms (deal, contact, import mapping) | Performance, Zod resolver | — | Conform | Mandated |
| **TanStack Table** | Server-paginated lists | Headless, server-driven | — | AG Grid | Licensing and weight |
| **Recharts** | Charts (line, donut, bars) | Declarative SVG charts that also render in the print route for PDFs | Disable animations in print rendering | Chart.js, visx | Mandated |
| **dnd-kit** | Pipeline board | Accessible drag-and-drop with keyboard sensors and screen-reader announcements | Virtualized columns need care | react-beautiful-dnd (unmaintained) | Maintained and accessible |
| **pg-boss 12** | Jobs and schedules | No Redis. Retries, DLQ, cron, singleton keys. | Own `pgboss` schema | BullMQ, Graphile Worker | Mandated |
| **decimal.js** | Money arithmetic | Exact decimals, matches Prisma `Decimal` | Never mix with `number` | Integer minor units | `NUMERIC` + Decimal consistency with Finance OS |
| **Playwright Chromium (PDF)** | Report PDFs | Renders the same React and Recharts components as the UI, so PDFs match on-screen charts | Larger worker image. Must be sandboxed and network-locked (§22.6). | `@react-pdf/renderer` (used in Finance OS), external PDF APIs | Reports are chart-heavy. `@react-pdf/renderer` would need a second chart implementation. External services violate privacy. |

---

## 6. High-Level System Context

```mermaid
flowchart LR
    user["User<br/>(owner, admin, member, viewer)"]
    browser["Web browser"]
    subgraph host["Self-hosted deployment (operator controlled)"]
        proxy["Reverse proxy / TLS<br/>(operator provided)"]
        subgraph appproc["Agency OS web process (Next.js 16, Node.js 24)"]
            ui["App Router UI<br/>Server Components + Server Actions"]
            api["REST API /api/v1<br/>Route Handlers"]
            hooks["Inbound webhook receiver<br/>/api/v1/integrations/.../webhooks"]
            auth["Better Auth<br/>(in-process library)"]
            core["Domain modules<br/>(CRM, pipeline, tasks, analytics, reports)"]
        end
        worker["Agency OS worker<br/>(pg-boss jobs, PDF renderer)"]
        db[("PostgreSQL 18<br/>public + pgboss schemas")]
        files[("Persistent file storage<br/>local volume")]
    end
    smtp["SMTP server<br/>(optional)"]
    oauth["OAuth providers<br/>(optional)"]
    ai["AI provider<br/>(optional, workspace configured)"]
    fos["Finance OS instance<br/>(optional, separately hosted)"]
    vta["Viral Trend Analyzer instance<br/>(optional, separately hosted)"]
    connectors["Official marketing APIs<br/>(future connectors)"]

    user --> browser
    browser -->|HTTPS| proxy
    proxy --> ui
    proxy --> api
    proxy --> hooks
    ui --> auth
    api --> auth
    ui --> core
    api --> core
    hooks --> core
    core --> db
    auth --> db
    core --> files
    worker --> db
    worker --> files
    auth -->|verification and reset mail| smtp
    worker -->|reminders and notifications| smtp
    auth <-->|OAuth redirects| oauth
    worker -->|optional AI assistance| ai
    worker -->|REST: customer upsert, draft invoice request| fos
    fos -->|signed invoice and payment webhooks| proxy
    worker -->|REST: dataset export, analysis request| vta
    vta -->|signed analysis webhooks| proxy
    worker -.->|future authorized sync| connectors
```

Trust boundaries:

- **TB-1:** Internet to reverse proxy.
- **TB-2:** Web and worker to database and files.
- **TB-3:** Worker to external endpoints (SMTP, AI, Finance OS, VTA, connectors).
- **TB-4:** Inbound integration traffic (REST API callers, webhook senders).
- **TB-5:** Uploaded files to parsers.
- **TB-6:** Headless Chromium renderer to the application's print route.

---

## 7. Runtime Architecture

### 7.1 Processes

| Process | Responsibilities | Scaling |
|---|---|---|
| **web** | UI (RSC), Server Actions, REST API, Better Auth endpoints, inbound webhook receiver (verify, de-duplicate, persist, enqueue; never heavy processing inline), authorized file downloads, internal print routes (token-protected) used by the renderer, health endpoints. | Stateless. One instance in the reference topology. |
| **worker** | pg-boss handlers: import parsing, validation, and commit; report PDF rendering (headless Chromium); task reminders and digests; integration sync (Finance OS, VTA); inbound webhook processing; outbox dispatch; maintenance; AI tasks (optional). | One by default. Scale-out safe via `SKIP LOCKED`. |
| **migrate** (one-shot) | Applies Prisma migrations before web and worker start. | One run per deploy. |

### 7.2 Request lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant P as proxy.ts
    participant R as Server Component or Server Action
    participant G as Workspace guard
    participant S as Application service
    participant D as Domain logic
    participant Repo as Repository
    participant DB as PostgreSQL

    B->>P: HTTPS request with session cookie
    P->>P: Request id, security headers, CSP nonce, coarse redirect if signed out
    P->>R: Forward
    R->>G: resolveWorkspaceContext(slug, session)
    G->>DB: Load session and membership
    G-->>R: WorkspaceContext or not found
    R->>R: Validate input with Zod
    R->>S: Execute use case
    S->>S: authorize(ctx, permission, resource)
    S->>Repo: Load records scoped to the workspace
    Repo->>DB: Query with workspace predicate
    S->>D: Apply rules (stage transition, aggregation, normalization)
    S->>Repo: Persist in a transaction with history, outbox and audit rows
    Repo->>DB: COMMIT
    S-->>R: DTO (decimals as strings)
    R-->>B: RSC payload or JSON
```

Rules:

1. `proxy.ts` never makes authorization decisions. Every page, action, route, and webhook receiver re-verifies.
2. Business logic lives in application services and pure domain functions, never in React components or route handlers.
3. Client-supplied workspace IDs, stage kinds, computed totals, or metric aggregates are never trusted.

### 7.3 Where logic belongs

| Concern | Location |
|---|---|
| Stage transition rules, deal status derivation, board ordering keys, lead conversion rules, dedupe matching, task due semantics, metric aggregation and comparison math, import normalization, traffic-source and geography normalization | `modules/*/domain` (pure) |
| Use cases, transactions, authorization, outbox, audit | `modules/*/application` |
| Prisma and SQL, mapping | `modules/*/infrastructure` |
| HTTP, Server Actions, forms | `app/**`, `modules/*/interface` |
| Cross-cutting technical services | `platform/*` |

---

## 8. Application Layer Architecture

```mermaid
flowchart TB
    pres["Presentation<br/>app/** pages, client components,<br/>Server Actions, Route Handlers"]
    appsvc["Application services<br/>modules/*/application"]
    domain["Domain<br/>modules/*/domain (pure)"]
    infra["Infrastructure<br/>repositories, platform services"]
    ext["External adapters<br/>source adapters, SMTP, AI, peer API clients, storage, PDF renderer"]

    pres --> appsvc
    appsvc --> domain
    appsvc --> infra
    infra --> domain
    infra --> ext
```

Dependency rules (lint-enforced, Provisional tooling):

1. `domain` imports only `shared/` and `decimal.js`. It never imports Prisma, Next.js, or Node I/O.
2. `application` imports its own `domain` and `infrastructure`, other modules' public `index.ts`, and `platform` interfaces.
3. Only `infrastructure` imports the Prisma client.
4. `app/**` calls application services and imports DTO schemas only. **No UI component calculates authoritative metrics, totals, or stage outcomes. No client component imports server-only modules.**
5. Modules never touch another module's tables.

The **metric aggregation engine** (§13.4) is pure and server-side. Charts receive pre-aggregated series with explicit "not available" markers. They never compute totals themselves.

---

## 9. Proposed Repository Structure

> Proposed only. Do not create until implementation begins.

```text
agency-os/
├── Architecture.md / PRD.md / README.md
├── LICENSE                      # Apache-2.0 (ADR-026)
├── package.json                 # npm, ESM
├── prisma.config.ts
├── prisma/
│   ├── schema.prisma
│   ├── migrations/              # Prisma migrations + hand-written SQL (CHECKs, trigram, partial indexes)
│   └── seed/                    # metric definitions, traffic-source taxonomy, ISO country list, activity types
├── docker/                      # Dockerfile(s), compose (future)
├── openapi/agency-os.v1.json    # generated OpenAPI snapshot
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   ├── (app)/w/[workspaceSlug]/
│   │   │   ├── dashboard/  companies/  contacts/  clients/  leads/
│   │   │   ├── deals/ (board + list)  activities/  tasks/  search/
│   │   │   ├── analytics/ (overview, traffic, content, audience, accounts, imports)
│   │   │   ├── reports/
│   │   │   └── settings/ (workspace, members, pipelines, activity types,
│   │   │                  data sources, integrations, ai, notifications, data)
│   │   ├── print/reports/[exportId]/   # internal print route, render-token protected
│   │   └── api/
│   │       ├── auth/[...all]/
│   │       ├── v1/              # REST + inbound webhook receivers
│   │       └── health/
│   ├── proxy.ts
│   ├── components/ (ui/ shadcn primitives, charts/, board/, timeline/ …)
│   ├── modules/
│   │   ├── workspace/ crm/ (companies, contacts, clients) leads/ pipeline/ deals/
│   │   ├── activities/ tasks/ search/
│   │   ├── analytics/ (accounts, metrics, observations, query engine)
│   │   ├── ingestion/ (imports, source adapters, mapping templates)
│   │   ├── reports/ notifications/ exports/ files/
│   │   ├── integrations/ (connections, credentials, peers/finance-os, peers/vta, webhooks, outbox)
│   │   ├── ai/ audit/
│   │   └── <module>/{domain,application,infrastructure,interface,index.ts}
│   ├── platform/ (db, auth, authz, jobs, storage, mail, crypto, http, logging, config, pdf)
│   ├── shared/ (Money, CalendarDate, Period, Result, ids)
│   ├── generated/prisma/        # gitignored
│   └── worker/ (main.ts, handlers/)
└── tests/ (unit, integration, api, e2e, fixtures/ synthetic exports only)
```

| Directory | Responsibility |
|---|---|
| `src/app` | Routing, rendering, form wiring. No business rules. |
| `src/app/print` | Server-rendered print layouts for PDF reports. Reachable only with a single-use render token. |
| `src/modules/ingestion` | Source adapters, mapping templates, and the import pipeline, which produce normalized records for `analytics` and, in P1, `crm`. |
| `src/modules/analytics` | Marketing accounts, metric catalog, observations, and the aggregation and comparison engine. |
| `src/platform/pdf` | Chromium lifecycle, sandboxing, and request interception (worker only). |

---

## 10. Module Architecture

| Module | Responsibilities | Owned data | Public interface (examples) | Depends on | Produces | Consumes |
|---|---|---|---|---|---|---|
| **workspace** | Workspace settings (time zone, default currency, locale), personal workspace bootstrap, membership queries | `workspace_settings` (+ Better Auth `organization`, `member`, `invitation`) | `getContext`, `getSettings`, `updateSettings` | auth, audit | `member.role_changed`, `member.removed` | `user.registered` |
| **crm** | Companies, contacts, clients (relationship records), dedupe, merge (P1), archival | `company`, `contact`, `client` | `createCompany`, `createContact`, `findDuplicates`, `markAsClient`, `getClientOverview` | audit, search | `client.created`, `contact.updated` | `deal.won` (suggest client) |
| **leads** | Lead capture, qualification status, conversion | `lead` | `createLead`, `convertLead`, `disqualify` | crm, deals, audit | `lead.converted` | — |
| **pipeline** | Pipelines and stages configuration | `pipeline`, `pipeline_stage` | `getPipeline`, `createStage`, `reorderStages` | audit | `pipeline.changed` | — |
| **deals** | Deal lifecycle, board ordering, stage moves, won/lost, history, CRM dashboard metrics | `deal`, `deal_stage_history` | `createDeal`, `moveDeal`, `markWon`, `markLost`, `reopen`, `getBoard`, `getCrmMetrics` | pipeline, crm, audit, outbox | `deal.stage_changed`, `deal.won`, `deal.lost` | — |
| **activities** | Activity log with multi-record associations, types | `activity`, `activity_association`, `activity_type` | `logActivity`, `getTimeline(entity)` | crm, leads, deals, audit | `activity.logged` | `deal.stage_changed` (system activity) |
| **tasks** | Tasks, assignments, due semantics, reminders | `task` | `createTask`, `complete`, `listToday`, `listOverdue` | notifications, audit | `task.assigned`, `task.due` | `activity.logged` (next action creates a task) |
| **search** | Cross-entity search respecting authorization | none (trigram and FTS indexes on owned tables via views or queries) | `search(ctx, q, types)` | crm, leads, deals, activities, tasks (read) | — | — |
| **analytics** | Marketing accounts, metric catalog, traffic-source taxonomy, geography, content items, observations, aggregation, comparison | `marketing_account`, `metric_definition`, `traffic_source`, `geo_area`, `content_item`, `metric_observation`, `dataset` | `queryOverview`, `querySeries`, `queryBreakdown`, `topContent`, `recordManual` | audit | `observations.changed` | `import.committed` |
| **ingestion** | Upload, structure detection, source adapters, mapping templates, validation, normalization, duplicate and conflict detection, preview, commit, history, revert | `import_batch`, `import_row`, `mapping_template` | `startImport`, `saveMapping`, `getPreview`, `commit`, `revert` | files, analytics, crm (P1), jobs | `import.committed`, `import.reverted` | — |
| **reports** | Report definitions, PDF exports, snapshots of parameters | `report_export` | `requestPdf`, `getExport` | analytics, crm, files, jobs, pdf | `report.generated` | — |
| **exports** | CSV and XLSX list exports, full workspace export | `export_job` | `requestExport` | all read models, files | — | — |
| **notifications** | In-app notifications, email reminders and digests, preferences | `notification`, `notification_preference` | `notify`, `sendDigest` | mail, jobs | — | `task.assigned`, `task.due`, integration events |
| **files** | Storage adapter use, metadata, authorized download | `file_object` | `store`, `openForRead` | storage | — | — |
| **integrations** | Connections, outbound credentials (peer keys), inbound API keys, inbound webhook verification and de-duplication, external references, outbox, sync jobs, mirrored finance status, received VTA insights | `integration_connection`, `api_credential`, `peer_credential`, `external_reference`, `inbound_webhook_event`, `outbox_event`, `integration_sync`, `finance_invoice_mirror`, `external_insight` | `createConnection`, `sendClientToFinance`, `requestDraftInvoice`, `exportDatasetToVta`, `handleInboundWebhook` | crypto, http, jobs, crm, analytics, audit | `integration.*` | `client.created`, `deal.won` (offers only, never automatic) |
| **ai** | Provider abstraction, configuration, disclosure, usage log | `ai_provider_config`, `ai_usage_log` | `isEnabled`, `summarize`, `suggestMapping` | crypto, http | — | — |
| **audit** | Append-only audit trail | `audit_event` | `record`, `query` | — | — | (called by all) |

---

## 11. Database Architecture

### 11.1 Strategy

- One PostgreSQL database per Agency OS installation. **Never shared** with Finance OS or Viral Trend Analyzer (Approved).
- Schemas: `public` (Prisma-managed, including Better Auth tables) and `pgboss` (pg-boss-managed, excluded from Prisma).
- Extension: `pg_trgm` for fuzzy search (Provisional. Created by migration. If extension creation is not permitted, search degrades to prefix and `ILIKE` search, and the application detects this at startup).
- Optional two-role hardening (migration DDL role vs runtime DML role), documented, not required.

### 11.2 Prisma 7 approach (Verify details)

`prisma.config.ts` reads `DATABASE_URL` (loaded explicitly). TypeScript client generator with an explicit output path (gitignored). `PrismaClient({ adapter: new PrismaPg({...}) })` with explicit pool size and connection timeout. Singleton per process. No preview features without an ADR. Hand-written SQL in migrations for CHECK constraints, partial unique indexes, trigram GIN indexes, composite tenant FKs, and the audit immutability trigger.

### 11.3 Keys and identifiers

| Aspect | Decision | Status |
|---|---|---|
| Product table PKs | UUIDv7 (`@default(uuid(7))` or `uuidv7()`) | Provisional (Verify Prisma support) |
| Better Auth tables | Better Auth-generated string IDs. Product tables reference them as `TEXT`. | Approved |
| `workspace_id` | Equals Better Auth `organization.id` | Approved |
| IDs in URLs and APIs | UUIDs (creation time visible in v7, acceptable) | Approved |

### 11.4 Tenant-safe foreign keys

Every tenant-owned table has `workspace_id NOT NULL` → `organization(id) ON DELETE CASCADE`. Parents declare `UNIQUE (workspace_id, id)`, and children reference `(workspace_id, parent_id)` (**composite tenant FKs**, Approved, Verify Prisma expressibility, falling back to hand-written SQL). This makes it impossible for, say, a deal in workspace A to reference a company in workspace B, regardless of application bugs. It applies to every intra-tenant reference (contact → company, deal → company/contact/client/pipeline/stage, activity associations, task links, observations → account/content/dataset/batch, and so on).

Additionally `deal (pipeline_id, stage_id)` references `pipeline_stage (pipeline_id, id)`, so a deal's stage always belongs to its pipeline (INV-02).

### 11.5 Column types

| Kind | Type |
|---|---|
| Deal values, reported revenue | `NUMERIC(19,4)` + `currency CHAR(3)` (ISO 4217) |
| Metric values | `NUMERIC(24,6)` (counts, durations in seconds, ratios, currency amounts), unit from the metric definition |
| Business calendar dates (observation periods, task due dates without time, expected close date) | `DATE` |
| Instants (activity occurred_at, task due_at with time, stage changes, created and updated times) | `TIMESTAMPTZ` |
| Board ordering | `TEXT` fractional index key (collation `"C"`) |
| Emails | `TEXT` plus a normalized lower-case generated column for uniqueness |

### 11.6 Conceptual ER model

```mermaid
erDiagram
    USER ||--o{ MEMBER : "has memberships"
    ORGANIZATION ||--o{ MEMBER : "has members"
    ORGANIZATION ||--o{ INVITATION : "issues"
    ORGANIZATION ||--|| WORKSPACE_SETTINGS : "configured by"
    ORGANIZATION ||--o{ COMPANY : "owns"
    ORGANIZATION ||--o{ CONTACT : "owns"
    COMPANY |o--o{ CONTACT : "employs (primary company)"
    COMPANY |o--o| CLIENT : "may be"
    CONTACT |o--o| CLIENT : "may be (individual client)"
    ORGANIZATION ||--o{ LEAD : "captures"
    LEAD |o--o| CONTACT : "converted to"
    LEAD |o--o| COMPANY : "converted to"
    LEAD |o--o| DEAL : "converted to"
    ORGANIZATION ||--o{ PIPELINE : "defines"
    PIPELINE ||--|{ PIPELINE_STAGE : "has ordered"
    PIPELINE ||--o{ DEAL : "contains"
    PIPELINE_STAGE ||--o{ DEAL : "currently holds"
    COMPANY |o--o{ DEAL : "for"
    CONTACT |o--o{ DEAL : "primary contact"
    CLIENT |o--o{ DEAL : "for client"
    DEAL ||--o{ DEAL_STAGE_HISTORY : "records"
    ORGANIZATION ||--o{ ACTIVITY_TYPE : "defines"
    ACTIVITY_TYPE ||--o{ ACTIVITY : "classifies"
    ACTIVITY ||--|{ ACTIVITY_ASSOCIATION : "linked via"
    ORGANIZATION ||--o{ TASK : "tracks"
    ORGANIZATION ||--o{ MARKETING_ACCOUNT : "measures"
    CLIENT |o--o{ MARKETING_ACCOUNT : "owns"
    MARKETING_ACCOUNT ||--o{ DATASET : "has"
    DATASET ||--o{ IMPORT_BATCH : "loaded by"
    IMPORT_BATCH ||--o{ IMPORT_ROW : "contains"
    MARKETING_ACCOUNT ||--o{ CONTENT_ITEM : "publishes"
    METRIC_DEFINITION ||--o{ METRIC_OBSERVATION : "defines"
    MARKETING_ACCOUNT ||--o{ METRIC_OBSERVATION : "observed for"
    CONTENT_ITEM |o--o{ METRIC_OBSERVATION : "observed for"
    TRAFFIC_SOURCE |o--o{ METRIC_OBSERVATION : "breaks down"
    GEO_AREA |o--o{ METRIC_OBSERVATION : "breaks down"
    IMPORT_BATCH |o--o{ METRIC_OBSERVATION : "provenance"
    ORGANIZATION ||--o{ REPORT_EXPORT : "generates"
    CLIENT |o--o{ REPORT_EXPORT : "about"
    ORGANIZATION ||--o{ INTEGRATION_CONNECTION : "configures"
    INTEGRATION_CONNECTION ||--o{ EXTERNAL_REFERENCE : "maps"
    INTEGRATION_CONNECTION ||--o{ INBOUND_WEBHOOK_EVENT : "receives"
    CLIENT |o--o{ FINANCE_INVOICE_MIRROR : "billing status"
    MARKETING_ACCOUNT |o--o{ EXTERNAL_INSIGHT : "analysis results"
    ORGANIZATION ||--o{ AUDIT_EVENT : "records"
```

### 11.7 Entity catalogue (conceptual)

**Identity and workspaces** (Better Auth): `user`, `session`, `account`, `verification`, `organization` (= workspace, `metadata.kind` = `personal` or `business`), `member` (`owner`, `admin`, `member`, `viewer`), `invitation`.

| Entity | Key fields (not exhaustive) | Notes and cardinality |
|---|---|---|
| `workspace_settings` | `workspace_id` PK, `timezone` (IANA), `default_currency`, `locale`, `week_start`, `fiscal_month_start` (P2) | 1:1 workspace |
| `user_preference` | `user_id`, `timezone` (nullable → workspace tz), notification settings | Per user. Used for "today" in task views. |
| `company` | `id`, `workspace_id`, `name`, `domain` (normalized), `website`, `industry`, `size_band`, `phone`, `address`, `owner_user_id`, `notes`, `archived_at`, `deleted_at` | Unique `(workspace_id, domain)` where domain is not null and the row is not deleted. Possible-duplicate detection by trigram name similarity. |
| `contact` | `id`, `workspace_id`, `first_name`, `last_name`, `email` (+ `email_normalized`), `phone`, `job_title`, `company_id` (primary, nullable), `owner_user_id`, `notes`, `archived_at`, `deleted_at` | Unique `(workspace_id, email_normalized)` where not null and not deleted. Many contacts per company. Additional company associations are P2. |
| `client` | `id`, `workspace_id`, `company_id` XOR `contact_id`, `status` (`active`, `paused`, `former`), `client_since`, `account_manager_user_id`, `notes` | **The client relationship**: a company (or an individual contact with no company) that the workspace serves. At most one client per company or contact (unique partial indexes). Anchor for analytics, reports, and Finance OS linkage. |
| `lead` | `id`, `workspace_id`, `full_name`, `email`, `phone`, `company_name` (free text), `source` (`website_form`, `referral`, `social`, `event`, `import`, `manual`, `other`), `source_detail`, `status` (`new`, `working`, `converted`, `disqualified`), `disqualify_reason`, `owner_user_id`, `converted_at`, `converted_contact_id`, `converted_company_id`, `converted_deal_id`, `created_at` | Unqualified prospect **before** it enters the canonical contact and company records. Conversion links are immutable (INV-08). |
| `pipeline` | `id`, `workspace_id`, `name`, `is_default`, `currency` (default deal currency), `archived_at` | ≥ 1 per workspace (the default "Sales" pipeline is seeded). |
| `pipeline_stage` | `id`, `pipeline_id`, `workspace_id`, `name`, `position`, `kind` (`open`, `won`, `lost`), `probability_percent` (optional, P1 weighted pipeline), `rotting_days` (P2) | Exactly one `won` and one `lost` stage per pipeline (INV-05). |
| `deal` | `id`, `workspace_id`, `pipeline_id`, `stage_id`, `title`, `value_amount` (nullable), `currency`, `expected_close_date`, `owner_user_id` (assigned user), `company_id`, `primary_contact_id`, `client_id`, `lead_id`, `board_rank` (fractional key), `status` (`open`, `won`, `lost`, derived from stage kind and stored for indexing), `won_at`, `lost_at`, `lost_reason`, `stage_entered_at`, `version`, `archived_at`, `deleted_at` | Lifecycle §13.2 |
| `deal_stage_history` | `id`, `deal_id`, `workspace_id`, `from_stage_id`, `to_stage_id`, `from_status`, `to_status`, `value_amount_at_change`, `currency`, `changed_by`, `changed_at`, `source` (`board`, `form`, `api`, `import`, `reopen`) | Append-only (INV-04) |
| `activity_type` | `id`, `workspace_id`, `key` (`call`, `email`, `meeting`, `note`, `follow_up`, or custom), `label`, `icon`, `is_system`, `archived_at` | System types seeded and not deletable |
| `activity` | `id`, `workspace_id`, `type_id`, `occurred_at`, `duration_minutes` (optional), `subject`, `description` (plain text or sanitized Markdown), `created_by`, `next_action_text`, `next_action_due`, `next_action_task_id`, `source` (`user`, `system`, `integration`), `edited_at`, `deleted_at` | Soft delete only. Edits audited. |
| `activity_association` | `activity_id`, `workspace_id`, one of `company_id`, `contact_id`, `deal_id`, `lead_id`, `client_id` (CHECK exactly one) | 1 activity : n associations. Logging on a deal auto-associates the deal's company and primary contact (removable). |
| `task` | `id`, `workspace_id`, `title`, `description`, `priority` (`low`, `normal`, `high`, `urgent`), `status` (`open`, `completed`, `cancelled`), `due_date` (DATE, nullable), `due_at` (TIMESTAMPTZ, nullable, when a time is set), `reminder_at`, `assignee_user_id`, `created_by`, `completed_at`, `completed_by`, related record (one of `company_id`, `contact_id`, `deal_id`, `lead_id`, `client_id`, or none), `origin_activity_id` | CHECK: `due_at` set ⇒ `due_date` = date of `due_at` in workspace tz at save (display aid). Semantics §13.6. |
| `marketing_account` | `id`, `workspace_id`, `name`, `platform` (`website`, `instagram`, `facebook`, `tiktok`, `youtube`, `linkedin`, `x`, `newsletter`, `store`, `other`), `handle_or_url`, `client_id` (nullable = the workspace's own marketing), `reporting_timezone` (as declared by user/source, informational), `currency` (for revenue metrics), `archived_at` | Association to clients (A14) happens here. Datasets inherit it. |
| `dataset` | `id`, `workspace_id`, `marketing_account_id`, `name`, `source_adapter_id`, `grain` (`day`, `week`, `month`, `period`, `lifetime`), `description` | A logical stream of observations (for example "acme.com daily traffic"). Many batches over time. |
| `source_adapter` (code registry, not a table) | `id`, `version`, `label`, supported formats, target fields | §17.3. Adapters are code plus declarative mapping. Recorded on the dataset and batch. |
| `mapping_template` | `id`, `workspace_id`, `source_adapter_id`, `name`, `header_signature`, `mapping` (JSONB), `parse_options` | Reusable column mappings. Built-in presets ship with the app. |
| `import_batch` | `id`, `workspace_id`, `dataset_id` (marketing) or `target` (`crm_contacts`, P1), `file_id`, `file_sha256`, `adapter_id` + `adapter_version`, `mapping`, `parse_options`, `status`, counts (`rows_total`, `rows_valid`, `rows_rejected`, `obs_new`, `obs_unchanged`, `obs_conflicting`, `obs_superseding`, `obs_committed`), `conflict_policy` (`supersede`, `keep_existing`), `created_by`, `committed_at`, `reverted_at` | Provenance |
| `import_row` | `id`, `batch_id`, `workspace_id`, `row_number`, `raw` (JSONB strings), `status` (`accepted`, `rejected`, `skipped`), `errors` (JSONB), `normalized` (JSONB preview of records), `decision` (`include`, `exclude`) | Rows never discarded (INV-14). Raw retention configurable. |
| `metric_definition` | `id`, `key` (for example `views`, `unique_visitors`, `sessions`, `avg_time_on_page_sec`, `total_time_on_page_sec`, `conversions`, `reach`, `impressions`, `likes`, `comments`, `shares`, `saves`, `followers`, `reported_revenue`, `orders`), `label`, `unit` (`count`, `seconds`, `currency`, `ratio`, `percent`), `aggregation` (`sum`, `non_additive`, `weighted_mean`, `last_value`, `max`), `weight_metric_key` (for `weighted_mean`), `description`, `scope` (`system`, `workspace`), `workspace_id` (null for system) | Seeded system catalog plus workspace custom metrics (P1) |
| `traffic_source` | `id`, `key` (`direct`, `organic_search`, `paid_search`, `organic_social`, `paid_social`, `email`, `referral`, `display`, `affiliate`, `other`, `unknown`) | System taxonomy. The raw source and medium strings are kept on observations as `source_label`. |
| `geo_area` | `id`, `level` (`country`, `region`, `city`), `country_code` (ISO 3166-1 alpha-2), `region_code` (ISO 3166-2, nullable), `name`, `parent_id` | Countries seeded. Regions and cities created on import as reported (never inferred). |
| `content_item` | `id`, `workspace_id`, `marketing_account_id`, `external_key` (canonical URL or platform post ID), `url`, `title`, `content_type` (`page`, `post`, `reel`, `story`, `video`, `short`, `carousel`, `email`, `product`, `other`), `published_at` (nullable), `first_seen_batch_id`, `metadata` (JSONB) | Unique `(marketing_account_id, external_key)` |
| `metric_observation` | `id`, `workspace_id`, `marketing_account_id`, `dataset_id`, `metric_id`, `content_item_id` (nullable → account-level), `period_start`, `period_end` (DATE, inclusive), `grain`, `traffic_source_id` (nullable), `source_label` (raw), `geo_area_id` (nullable), `value` (NUMERIC), `currency` (for currency units), `origin` (`import`, `manual`, `connector`), `import_batch_id` (nullable), `entered_by` (manual), `superseded_at`, `superseded_by_batch_id`, `created_at` | **Natural key**: (account, dataset, metric, content, period_start, period_end, traffic_source, source_label, geo). Partial unique on the natural key `WHERE superseded_at IS NULL` (INV-12). Rows with all dimension columns null are **totals**. |
| `report_export` | `id`, `workspace_id`, `client_id` (nullable), `report_type` (`analytics_overview`, `client_summary`, `content_performance`), `parameters` (JSONB: range, accounts, sources, comparison), `data_as_of` (latest committed batch time), `status`, `file_id`, `requested_by`, `generated_at`, `expires_at` | §19, §22.6 |
| `export_job` | `id`, `workspace_id`, `kind`, `parameters`, `status`, `file_id`, `requested_by`, `expires_at` | CSV and XLSX list exports, full export |
| `notification` / `notification_preference` | in-app notification rows, per-user email preferences (task reminders, daily digest, assignment emails) | |
| `file_object` | `id`, `workspace_id`, `storage_key`, `original_name`, `detected_mime`, `size_bytes`, `sha256`, `purpose` (`import_source`, `report_pdf`, `export`, `attachment` P2), `created_by`, `delete_after` | Immutable content |
| `integration_connection` | `id`, `workspace_id`, `peer_product` (`finance-os`, `viral-trend-analyzer`, `generic`), `name`, `peer_base_url`, `status` (`pending`, `active`, `degraded`, `revoked`), `scopes_granted_to_peer` (inbound), `share_policy` (JSONB), `created_by`, `revoked_at` | |
| `api_credential` | inbound keys issued **by Agency OS** (to VTA or generic clients): `key_prefix`, `key_hash`, `scopes`, `connection_id`, `last_used_at`, `revoked_at`, `expires_at` | Shown once |
| `peer_credential` | outbound secrets **issued by the peer** (for example a Finance OS API key) and inbound webhook signing secrets: `connection_id`, `kind` (`peer_api_key`, `webhook_signing_secret`), `ciphertext`, `key_id`, `created_at`, `rotated_at` | Encrypted (AES-256-GCM) |
| `external_reference` | `workspace_id`, `connection_id`, `entity_type` (`client`, `company`, `contact`, `deal`, `marketing_account`, `dataset`), `entity_id`, `external_type` (for example `customer`, `invoice_draft`, `vta_dataset`, `vta_analysis`), `external_id`, `external_url` | Unique `(connection_id, entity_type, entity_id, external_type)` and `(connection_id, external_type, external_id)` |
| `inbound_webhook_event` | `id`, `workspace_id`, `connection_id`, `webhook_id` (sender's event ID), `event_type`, `received_at`, `signature_valid`, `status` (`received`, `processed`, `ignored`, `failed`), `payload` (JSONB, bounded size), `error` | Unique `(connection_id, webhook_id)`, used for replay and duplicate protection |
| `outbox_event` | `id`, `workspace_id`, `type`, `payload`, `occurred_at`, `dispatched_at` | Drives integration sync jobs and (P2) outbound webhooks |
| `integration_sync` | `id`, `workspace_id`, `connection_id`, `operation` (`finance.customer_upsert`, `finance.draft_invoice`, `vta.dataset_export`, `vta.analysis_request`), `entity_type`, `entity_id`, `idempotency_key`, `status`, `attempts`, `last_error`, `requested_by`, `request_summary`, `response_summary` | User-initiated outbound calls with retries |
| `finance_invoice_mirror` | `workspace_id`, `connection_id`, `client_id`, `invoice_external_id`, `invoice_number`, `currency`, `total`, `amount_paid`, `balance_due`, `invoice_date`, `due_date`, `display_status`, `last_event_occurred_at`, `updated_at` | **Read-only mirror** of what Finance OS sends (INV-18). Upserted only when the incoming `occurredAt` is newer. |
| `external_insight` | `workspace_id`, `connection_id`, `marketing_account_id` or `client_id`, `kind` (`analysis_summary`, `winning_hooks`, `topic_patterns`, `format_patterns`, `recommendations`), `external_analysis_id`, `payload` (JSONB, schema-validated, size-limited), `report_url`, `received_at` | VTA results (P2). Displayed as attributed, untrusted text. |
| `ai_provider_config`, `ai_usage_log` | as in the ecosystem convention (encrypted key, enabled features, disclosure acceptance. Usage metadata only.) | |
| `audit_event` | `workspace_id`, `actor_type`, `actor_id`, `action`, `entity_type`, `entity_id`, `summary`, `changes` (redacted), `request_id`, `created_at` | Append-only (trigger) |
| Operational | `worker_heartbeat`, `api_rate_limit`, Better Auth rate-limit table | Not tenant business data |

### 11.8 Constraints and indexes (minimum)

Unique and partial unique:

- `company (workspace_id, domain) WHERE domain IS NOT NULL AND deleted_at IS NULL`
- `contact (workspace_id, email_normalized) WHERE email_normalized IS NOT NULL AND deleted_at IS NULL`
- `client (company_id) WHERE company_id IS NOT NULL`, `client (contact_id) WHERE contact_id IS NOT NULL`
- `pipeline_stage (pipeline_id, position)` (deferrable), `pipeline_stage (pipeline_id) WHERE kind = 'won'`, `pipeline_stage (pipeline_id) WHERE kind = 'lost'`
- `content_item (marketing_account_id, external_key)`
- `metric_observation` natural key `WHERE superseded_at IS NULL` (using `NULLS NOT DISTINCT`)
- `inbound_webhook_event (connection_id, webhook_id)`
- `integration_sync (connection_id, idempotency_key)`
- `import_row (batch_id, row_number)`

CHECKs:

- `client`: exactly one of `company_id` or `contact_id`
- `activity_association`: exactly one target
- `task`: at most one related record
- `deal`: `status = 'won'` ⇔ `won_at IS NOT NULL`, and `status = 'lost'` ⇔ `lost_at IS NOT NULL`
- `deal.value_amount >= 0`
- `metric_observation.period_end >= period_start`
- `metric_observation.value` sign rules per unit (counts ≥ 0) enforced in the domain layer, plus a CHECK for `value >= 0` except currency units where refunds may be negative (Provisional)

Indexes (all lead with `workspace_id`):

- `deal (workspace_id, pipeline_id, stage_id, board_rank)` (board columns)
- `deal (workspace_id, status, owner_user_id)`
- `deal (workspace_id, won_at)`
- `deal_stage_history (deal_id, changed_at)`
- `lead (workspace_id, status, created_at)`
- `task (workspace_id, assignee_user_id, status, due_date)`
- `task (workspace_id, status, due_at)`
- `activity_association (workspace_id, deal_id | company_id | contact_id | lead_id | client_id)` (one partial index per column)
- `activity (workspace_id, occurred_at DESC)`
- `metric_observation (workspace_id, marketing_account_id, metric_id, period_start) WHERE superseded_at IS NULL`
- `metric_observation (import_batch_id)`
- Trigram GIN: `company.name`, `contact` (full name, email), `lead` (full name, email, company_name), `deal.title`

### 11.9 Pagination

Keyset (cursor) pagination ordered by `(sort_key, id)` for every list (Approved). The board loads each stage column in pages (default 50 cards per column, "load more"). Column totals come from aggregate queries, not from loaded cards.

### 11.10 Deletion policy

| Record | Policy |
|---|---|
| Company, contact, lead, deal | Archive (reversible) for everyday use. Delete (Admin+) is a soft delete with a 30-day restore window, then purge. Purging a contact also removes PII from associated leads' converted links (link nulled) and activity associations (the activity remains if linked elsewhere, otherwise it is purged). "Erase person" (immediate hard delete) is P1 (§23.4). |
| Client | Status changes (`former`). Delete only if no reports or integration references exist. Otherwise archive. |
| Activity | Soft delete only (history preservation). Visible to Admins in "deleted activities" for 30 days. Audited. |
| Task | Hard delete allowed for the creator and Admin+ (audited). Completed tasks retained. |
| Pipeline stage | Delete only when empty (deals must be moved). Won and lost stages cannot be deleted. |
| Pipeline | Archive. Delete only when it holds no deals. |
| Metric observations | Never edited in place. Superseded by later imports or manual corrections. Deleted when their batch is reverted (restoring superseded rows) or when the account is deleted. |
| Marketing account | Archive. Deletion (Admin+) cascades its datasets, observations, content items, and batches after confirmation. |
| Import batches | Retained. Raw row payloads purged after 90 days (configurable) while counts, errors, and provenance remain. |
| Report PDFs | Expire after 30 days (Provisional). Metadata retained. |
| Audit events | Life of the workspace |
| Workspace | Owner-only hard delete after a grace period (§23.4) |

### 11.11 Transactions

- Deal moves, won and lost transitions, lead conversion, client creation, stage reorders, import commits (including superseding), revert, and inbound webhook processing each run in **one transaction**, with outbox and audit rows inside it.
- Board moves lock the deal row and check `version` (optimistic). Stage reorders lock the pipeline row.
- Retry on serialization or deadlock errors up to 3 times for idempotent use cases. Transaction timeout 10 s (Provisional).

---

## 12. Data Ownership and Isolation

### 12.1 Ownership

- **Users** own their identity only. **Workspaces own all CRM and analytics data.** `owner_user_id` on companies, contacts, leads, and deals is **assignment** (responsibility), not data ownership or visibility control. Removing a member reassigns their open deals, leads, and tasks to an Admin-selected member (or leaves them unassigned).
- Personal workspace at registration. Business workspaces on demand. Both support members. Every workspace keeps ≥ 1 Owner.

### 12.2 Workspace context

```ts
type WorkspaceContext = {
  workspaceId: string;
  actor:
    | { type: "user"; userId: string; role: Role }
    | { type: "api_credential"; credentialId: string; connectionId: string; scopes: Scope[] }
    | { type: "webhook"; connectionId: string }          // verified inbound webhook
    | { type: "system"; job: string };
  permissions: ReadonlySet<Permission>;
  requestId: string;
};
```

Resolution:

1. **UI:** `/w/[workspaceSlug]`, then membership check. Non-members get **404**.
2. **REST with session:** `/api/v1/workspaces/{workspaceId}/…`, then membership check.
3. **REST with API key:** the key is bound to one workspace. A mismatched path returns 404.
4. **Inbound webhooks:** `/api/v1/integrations/{connectionId}/webhooks`. The connection is loaded, the signature verified with that connection's secret, and the workspace is the connection's workspace. A body claiming another workspace is ignored or rejected (§15.5).
5. **Jobs:** the payload carries `workspaceId` and actor. The handler re-checks user membership and permission at execution (§18.6).
6. **PDF print route:** a single-use, short-lived render token bound to `(workspace_id, report_export_id)`. The route renders only that export's data (§22.6).

### 12.3 Enforcement layers

| Layer | Mechanism | Status |
|---|---|---|
| 1 | Repositories require `WorkspaceContext`. Every query is filtered by `workspace_id`. | Approved |
| 2 | Central `authorize()` policies before each use case. Object loads are workspace-scoped (foreign IDs give not-found). | Approved |
| 3 | Prisma client extension guard rejects tenant-model operations missing `workspaceId` | Provisional (Verify nested-write coverage) |
| 4 | Composite tenant FKs and same-pipeline stage FK | Approved |
| 5 | PostgreSQL RLS | **Deferred** (ADR-011): needs per-transaction `SET LOCAL` on pooled Prisma connections everywhere. Revisit later with a dedicated test suite. |

> A `workspace_id` column alone does not provide isolation. Isolation comes from layers 1–4 plus the required isolation tests (§12.5).

### 12.4 Cross-tenant protection specifics

- **Search** filters by workspace **before** similarity ranking and limits.
- **Board** queries filter by workspace and pipeline. A move request referencing another workspace's stage fails the composite FK.
- **Analytics** queries take `ctx.workspaceId` plus account IDs validated as belonging to the workspace.
- **Files and reports:** downloads are authorized per workspace and entity. The render token is single-use.
- **Inbound webhooks** never accept a workspace identifier from the payload.
- **Caching:** no cross-request tenant caching (§26.4).

### 12.5 Isolation tests (release-blocking)

For every tenant resource and every ID-accepting Server Action, API route, and job:

1. As a user of workspace B, read, update, delete, and transition (move deal, convert lead, complete task, commit import, generate report) A's IDs → 404 and no side effects.
2. Cross-references (a B deal with an A company or A stage, a B activity associated with an A contact, a B observation on an A account) are rejected by the application **and** by the database (direct SQL test).
3. A's API key against a B path → 404.
4. A webhook signed with connection A's secret posted to connection B's URL → 401, nothing stored.
5. Tampered job payloads → rejected.
6. A render token for export X cannot render export Y or another workspace.
7. Removed members and downgraded roles lose access on the next request.
8. Search for a unique string that exists only in A, run from B → no results.

A registry of resources drives the test matrix, so new resources cannot skip it.

---

## 13. Domain Rules and Invariants

**Changing any invariant requires an ADR.**

### 13.1 CRM records and deduplication

| ID | Invariant |
|---|---|
| **INV-01** | Every tenant-owned row has `workspace_id`, and every intra-tenant reference points to a row in the same workspace (composite FKs). |
| **INV-07** | A `client` references exactly one of a company or a contact. A company or contact has at most one client record. An individual (contact) client must not also be represented by a company client for the same relationship. If the contact later gets a company that becomes a client, the UI offers to merge the relationship. |
| **INV-08** | A converted lead keeps immutable links to the contact, company, and deal it produced. A converted lead cannot be re-converted or edited, except for notes. |
| **INV-09** | Among non-deleted rows, normalized contact email is unique per workspace and normalized company domain is unique per workspace. Name similarity produces **warnings**, never automatic merges. |

**Duplicate avoidance model:** Contacts hold personal data once. Companies hold organization data once. A contact references its primary company (`contact.company_id`), so the company address and domain are never copied onto contacts. Leads hold **unverified** prospect data separately and are merged into canonical records **only** at conversion, with a dedupe step that offers matching existing contacts and companies (by email, domain, or similar name).

**Lead vs deal:** a *lead* is a **who** (an unqualified prospect person or company and its source). A *deal* is a **what** (a specific opportunity with value moving through stages). The default first deal stage "New Lead" denotes an opportunity that has been opened but not qualified. It is not a lead record. Conversion can create a deal in the pipeline's first open stage.

**Lead normalization:** emails are lowercased and trimmed. Domains are lowercased with `www.` stripped and IDNs converted to punycode. Phone numbers are stored as entered, plus an E.164 normalization where parseable (P1).

### 13.2 Deal lifecycle and pipeline

| ID | Invariant |
|---|---|
| **INV-02** | A deal's stage belongs to the deal's pipeline. |
| **INV-03** | `deal.status` is derived from the stage kind: `open`, `won`, or `lost`. Moving into the won stage sets `won_at` (and clears `lost_at` and `lost_reason`). Moving into the lost stage requires `lost_reason` and sets `lost_at`. Moving back to an open stage ("reopen") clears `won_at`, `lost_at`, and `lost_reason`. |
| **INV-04** | Every stage change, including reopen and pipeline change, writes exactly one `deal_stage_history` row in the same transaction. History is append-only. |
| **INV-05** | Every pipeline has ≥ 1 open stage, exactly one `won` stage, and exactly one `lost` stage. Stages holding deals cannot be deleted. A stage's `kind` cannot change while it holds deals. |
| **INV-06** | Monetary values (deal value, reported revenue, mirrored finance amounts) use `Decimal` and `NUMERIC` with an ISO currency. Values in different currencies are never summed or compared. Aggregates are grouped by currency. |

**Default pipeline "Sales":** New Lead (open, 10%), Qualified (open, 25%), Proposal (open, 50%), Negotiation (open, 75%), Won (won), Lost (lost). Probabilities are used only for the P1 *weighted* pipeline metric, which is labeled as such.

**Deal lifecycle:**

```mermaid
stateDiagram-v2
    [*] --> Open : create (in a selected open stage)
    Open --> Open : move between open stages / reorder within stage
    Open --> Won : move to Won stage (won_at set)
    Open --> Lost : move to Lost stage (reason required)
    Won --> Open : reopen (Admin or owner of deal, audited)
    Lost --> Open : reopen (audited)
    Open --> Archived : archive
    Won --> Archived : archive
    Lost --> Archived : archive
    Archived --> Open : unarchive (status restored from stage)
```

Archiving is orthogonal to status (an `archived_at` flag). Archived deals are excluded from the board and all dashboard metrics but retained for history.

**Board ordering:** `board_rank` is a fractional-index string, so moving a card writes only that card's rank (computed between its new neighbors). Concurrent moves to the same spot can produce equal ranks, which are resolved by `id` ordering and rebalanced by a background job when key length exceeds a threshold.

**Reliable stage changes:** a move request carries `{dealId, toStageId, beforeDealId?, afterDealId?, expectedVersion, clientMutationId}`. The server validates permission, pipeline, and stage, recomputes the rank server-side from the referenced neighbors (re-read inside the transaction), increments `version`, writes history, and commits. The client applies an optimistic update and **reverts** on failure with a message. A replayed `clientMutationId` returns the original result (idempotency).

### 13.3 CRM dashboard metrics (precise definitions)

Filters: pipeline (default: all), owner (default: everyone), date range (default: this month), currency (values are always shown per currency).

| Card | Definition |
|---|---|
| **Total leads** | Count of `lead` records with `created_at` in the date range (workspace time zone), not deleted, any status. Secondary line: how many are still open (`new` + `working`), converted, and disqualified. |
| **Open deals** | Count of deals with `status = open`, not archived or deleted, **as of now** (not period-filtered). Owner and pipeline filters apply. |
| **Pipeline value** | Σ `value_amount` of **open** deals as of now, **per currency**. Deals without a value are counted separately ("3 open deals without a value"). **Excludes won and lost deals.** A separately labeled *weighted pipeline value* (Σ value × stage probability) is P1. |
| **Won deals** | Count and Σ value (per currency) of deals with `won_at` in the date range and `status = won` now (deals reopened afterwards are excluded). |

Additional P1 metrics: win rate over the period = won ÷ (won + lost) closed in the period. Average days to close. Stage conversion from `deal_stage_history`.

### 13.4 Analytics semantics (metric observations)

| ID | Invariant |
|---|---|
| **INV-10** | A missing source value is **absent** (no observation row). It is never stored or displayed as zero. A literal `0` in the source is stored as 0. Blank cells, `-`, `N/A`, `n/a`, `null`, and `--` are treated as missing (configurable per mapping). |
| **INV-11** | Aggregation obeys the metric definition: `sum` metrics may be summed across days, dimensions, and accounts. `non_additive` metrics (for example unique visitors, reach) are **never** summed across periods, accounts, or dimensions. A value for a range exists only if an observation covers exactly that range. `weighted_mean` metrics (for example average time on page) are combined only with their weight metric (pageviews), and if weights are missing the combined value is unavailable. `last_value` metrics (for example followers) take the latest observation in the range. |
| **INV-12** | For each natural key at most one observation is *current* (`superseded_at IS NULL`). |
| **INV-13** | Every observation is traceable to an import batch (with adapter version and mapping), a manual entry (with author), or a connector sync. |
| **INV-14** | Imported rows are never silently discarded. Every row is accepted, rejected (with reasons), or skipped (with reason, for example a summary or total row), and remains visible in import history. |
| **INV-15** | Values are only combined across sources when they map to the **same canonical metric definition**. Source-specific metrics without a canonical mapping are kept as workspace custom metrics (P1) and never merged into canonical cards. |
| **INV-16** | Geography is stored and displayed only at the granularity the source provides (country, region, or city). It is never derived from finer or coarser data, and never inferred from names or IPs. |
| **INV-17** | Marketing observations (including `reported_revenue`, `orders`, `conversions`) never create or modify deals, clients, or financial records, and are labeled "reported by source". |

**Totals vs breakdowns.** An observation with no dimension (`traffic_source_id`, `source_label`, `geo_area_id` all null) is an **account total** for that metric and period. Breakdown rows carry a dimension. Rules:

1. Overview cards use totals when present.
2. If a source provides only breakdown rows and the metric is `sum`, the total is computed as the sum of the breakdown rows **only if** the mapping declares that dimension exhaustive (adapter or template flag). Otherwise the total is shown as unavailable with an explanation.
3. Totals are never added to breakdown rows (no double counting).

**Overview cards** (A9) for the selected accounts and range:

| Card | Canonical metric | Aggregation and availability |
|---|---|---|
| Total views | `views` (website pageviews, platform-reported views, as mapped) | `sum` over day-grain observations within the range. If a source only has coarser grain (for example monthly), it is included only when its periods fall fully inside the range. Partially overlapping periods are excluded and flagged ("excluded: 1 monthly value overlaps the range boundary"). |
| Unique visitors | `unique_visitors` | `non_additive`: shown only when an observation exists whose period **exactly equals** the selected range for each selected account, and only for a single account (or several accounts only if the user explicitly accepts "sum across accounts may double count visitors", P2 toggle). Otherwise "Not available for this range" with explanation. A secondary, clearly labeled value "Σ daily unique visitors (counts returning visitors once per day)" may be shown when daily values exist. |
| Average time on page | `avg_time_on_page_sec` | `weighted_mean` weighted by `views`, or computed as Σ `total_time_on_page_sec` ÷ Σ `views` when totals exist. Unavailable if weights are missing for any included observation. |
| Conversions | `conversions` | `sum`. The tooltip lists contributing sources and each source's conversion definition (from the mapping template or account settings), because definitions differ across tools. |

**Comparison with the previous equivalent period (Approved semantics):**

- For a range of N days `[s, e]`, the previous period is `[s − N, s − 1]` (equal length, immediately preceding).
- Values for both periods are computed with identical rules, accounts, and source sets.
- Δ absolute = current − previous. Δ % = (current − previous) ÷ previous × 100, and it is **unavailable** when previous is 0 or unavailable.
- **Coverage:** for each period, coverage = days with at least one total-level `views` (or the card's metric) observation per selected account ÷ N. If coverage differs between periods or is below 100%, the comparison shows a "partial data" warning with both coverages. It is not suppressed, but it is never silently presented as complete.
- Comparison is unavailable for non-additive metrics unless both exact-range observations exist.

**Date ranges:** presets *Last 7, 30, and 90 days* are complete calendar days **ending yesterday** in the workspace time zone (today is usually incomplete). Observation dates are the source's reporting dates (no time-zone conversion. The account's declared `reporting_timezone` is shown as context). A **data freshness** indicator shows the latest date with data per account. Custom date ranges are P1, and the engine already accepts arbitrary `[s, e]`.

**Traffic sources** (A10 donut): `sum` of `sessions` (preferred) or `views` by `traffic_source`. The metric used is chosen per account and labeled. Sources the adapter cannot classify map to `other` with the raw label preserved. Donut slices are shown only from breakdown rows. If the breakdown sum ≠ total (sampling or thresholds), a note shows "Unattributed: X".

**Top content** (A11): content items ranked by Σ `views` or Σ `conversions` in the range (sum metrics only), with the source account, dataset, and import batch available in the row detail. Items without the sorting metric are listed last as "no data", not as 0.

**Audience location** (A12): available levels per account are determined from data present (country, region, city). The UI offers only available levels. It shows "City-level data not provided by this source" where relevant. Values come from geo breakdown rows of the chosen metric (sum metrics only. For `non_additive` audience metrics such as followers-by-country snapshots, `last_value` per geo).

**Content normalization across providers:** `content_item.external_key` = platform post ID when available, otherwise the canonical URL (lowercase scheme and host, removal of the fragment and known tracking parameters `utm_*`, `fbclid`, `gclid`, trailing slash normalized). `content_type` is mapped from the adapter vocabulary to the canonical list. `title` uses the page title or the first 120 characters of the caption (stored as untrusted text). Content from different accounts is never merged.

### 13.5 Activities

| ID | Invariant |
|---|---|
| **INV-19** | Activities are never hard-deleted through the application within the retention window. Edits keep `edited_at`, and an audit event stores the previous subject and description (truncated). System activities (stage changes, conversions, integration events) cannot be edited. |
| **INV-20** | Every activity has ≥ 1 association, a type, a creator (user, system, or integration), and `occurred_at`. |

### 13.6 Tasks and time zones

| ID | Invariant |
|---|---|
| **INV-23** | A task is either **date-only** (`due_date`, a floating calendar date) or **timed** (`due_at`, an instant). For date-only tasks, "due today" means `due_date` = today in the **viewer's** time zone (user preference, else workspace time zone), and it becomes overdue when `due_date` < today. Timed tasks are overdue when `due_at` < now and are displayed in the viewer's time zone. Reminders fire at `reminder_at` (an instant). For date-only tasks the default reminder is 09:00 in the **assignee's** time zone on the due date. |

"Today's follow-ups" = open tasks assigned to the viewer, due today (by the rule above), plus activity `next_action_due` items not yet converted to tasks (P1 merges these into tasks automatically).

### 13.7 Integrations, AI, security

| ID | Invariant |
|---|---|
| **INV-18** | Financial data from Finance OS is a **read-only mirror** of what Finance OS chose to send (linked customers only). It is displayed with its currency and "as reported by Finance OS at <time>", never summed across currencies, and never treated as accounting data in Agency OS. |
| **INV-21** | Every workspace has ≥ 1 Owner. No actor can grant above their own role. Admins cannot modify Owners. Nobody changes their own role. |
| **INV-22** | AI output is never the source of truth for metrics, aggregates, stage outcomes, or stored CRM fields without explicit user acceptance. |
| **INV-24** | No integration is active without explicit setup by an Owner or Admin. Secrets issued by Agency OS are shown once and stored hashed. Peer secrets are stored encrypted. Revocation is immediate. |
| **INV-25** | Inbound webhooks are processed only after signature verification, a timestamp check (±5 min), and de-duplication by `(connection_id, webhook_id)`, in that order and before any side effects. |
| **INV-26** | Generated report PDFs are rendered only from data of the requesting workspace, through the token-bound print route, by a renderer that cannot reach any origin other than the application itself. |

---

## 14. API Architecture

> **No API endpoints exist yet.** The MVP UI uses Server Actions. The public REST API v1 ships in P1 alongside integrations (§33.2). The inbound webhook receiver ships with the Finance OS integration (P1). Conventions are fixed now so application services are shaped for them.

### 14.1 Interfaces

| Interface | Consumers | Auth |
|---|---|---|
| Server Actions / RSC | Agency OS web UI | Better Auth session cookie (Next.js origin checks plus our guard) |
| REST `/api/v1` | Integrations, scripts, future clients | Workspace API key (`Authorization: Bearer aos_…`) or same-origin session |
| Webhook receiver `/api/v1/integrations/{connectionId}/webhooks` | Finance OS, Viral Trend Analyzer | HMAC signature with the connection's signing secret (no session, no API key) |

All interfaces call the same application services.

### 14.2 Versioning

`/api/v1`. Breaking changes require `/api/v2`, and v1 is supported for at least two minor releases plus 6 months after v2 (Provisional). Additive changes are allowed. Clients ignore unknown fields. Responses carry an `Agency-OS-Version` header (Provisional).

### 14.3 Planned resource boundaries

Base: `/api/v1/workspaces/{workspaceId}`

| Resource | Planned operations | Scope |
|---|---|---|
| `/companies`, `/contacts` | list, get, create, update, archive | `crm:read`, `crm:write` |
| `/clients` | list, get, create, update status | `crm:read`, `crm:write` |
| `/leads` | list, get, create (for example from a website form backend), update | `leads:read`, `leads:write` |
| `/leads/{id}:convert` | conversion | `leads:write` |
| `/pipelines` | list with stages | `deals:read` |
| `/deals` | list, get, create, update | `deals:read`, `deals:write` |
| `/deals/{id}:move` | stage and position change with expected version | `deals:write` |
| `/activities` | list, create | `activities:read`, `activities:write` |
| `/tasks` | list, create, update, complete | `tasks:read`, `tasks:write` |
| `/marketing-accounts`, `/content-items` | list, get | `analytics:read` |
| `/analytics/query` | overview, series, and breakdown queries with explicit metric keys, range, and accounts (returns availability flags) | `analytics:read` |
| `/analytics/observations:batch` | ingest normalized observations (manual or programmatic, same validation as imports) | `analytics:write` |
| `/api/v1/integration/whoami` | key validation | any key |
| `/api/v1/openapi.json` | contract | public, no data |

Not exposed in v1: member management, integration management, AI configuration, imports via file upload, report generation. These are UI only.

### 14.4 Conventions (ecosystem-standard)

- **Validation:** Zod 4 schemas (also the OpenAPI source). Strict objects on writes. Decimal values as strings (`^-?\d{1,18}(\.\d{1,6})?$`). Dates `YYYY-MM-DD`. Timestamps RFC 3339. 1 MB JSON body limit.
- **Errors:** RFC 9457 Problem Details with `code` and `requestId`. Status semantics: 400 malformed, 401 unauthenticated, 403 lacking permission or scope, **404 not found or not visible**, 409 conflict (version mismatch, stage moved concurrently, idempotency mismatch), 422 business rule (lost reason missing, stage not in pipeline), 429 rate limited, 500 generic, 503 dependency unavailable.
- **Pagination:** cursor-based `?limit=&cursor=` returning `{ data, nextCursor }`, max 100.
- **Filtering and sorting:** allow-listed parameters per resource (for example `status`, `ownerId`, `pipelineId`, `stageId`, `createdFrom`, `createdTo`, `q`), with keyset-compatible sorts only.
- **Rate limits (Provisional):** auth endpoints via Better Auth DB-backed limiter. 600 requests per minute per API key. 300 per minute per session. Webhook receiver 120 per minute per connection. PostgreSQL-backed counters (no Redis).
- **Idempotency:** `Idempotency-Key` required on `POST` creates and on `:move` and `:convert`. Stored with a request hash for 7 days. Same key with a different body returns 409.
- **API keys:** `aos_<prefix8>_<secret>`, HMAC-hashed with a server pepper, shown once, scoped, revocable, optional expiry, `last_used_at`. Keys are capped at Member permissions and can never manage members or integrations.
- **CSRF:** cookie-authenticated REST requires a same-origin `Origin` and a JSON content type. CORS is disabled by default.
- **OpenAPI 3.1:** generated from Zod, served at `/api/v1/openapi.json`, snapshot committed at `openapi/agency-os.v1.json`, CI diff check. Inbound webhook payloads that Agency OS accepts are documented under `webhooks`.

---

## 15. Webhook Architecture

Agency OS is primarily a webhook **consumer** (Finance OS invoice and payment events, VTA analysis results). Outbound webhooks for generic automation are P2. Both directions follow the ecosystem scheme.

### 15.1 Signature scheme (Approved; Standard Webhooks–compatible)

Headers `webhook-id`, `webhook-timestamp`, and `webhook-signature: v1,<base64 HMAC-SHA256(secret, "{id}.{timestamp}.{raw body}")>` (space-separated list during rotation). Secrets are 32 random bytes, presented as `whsec_<base64>`.

### 15.2 Inbound processing pipeline (INV-25)

```mermaid
sequenceDiagram
    autonumber
    participant P as Peer (Finance OS or VTA)
    participant R as Webhook receiver (web)
    participant DB as PostgreSQL
    participant Q as pg-boss
    participant W as Worker webhook.process

    P->>R: POST /api/v1/integrations/{connectionId}/webhooks
    R->>R: Enforce body limit (256 KB) and read the raw body
    R->>DB: Load connection (must be active or pending) and decrypt signing secret
    R->>R: Verify HMAC in constant time over the raw body
    R->>R: Check timestamp within 300 s of server time
    alt invalid signature, stale timestamp or revoked connection
        R-->>P: 401 (nothing stored except a rate-limited security log line)
    else valid
        R->>DB: INSERT inbound_webhook_event ON CONFLICT (connection_id, webhook_id) DO NOTHING
        alt duplicate webhook id
            R-->>P: 200 already received
        else new event
            R->>Q: enqueue webhook.process(eventId)
            R-->>P: 202 accepted
        end
    end
    W->>DB: Load event, validate payload schema for its type and schemaVersion
    W->>DB: Apply idempotent upsert (only if occurredAt is newer) and write activity and audit rows
    W->>DB: Mark processed, or ignored when the type is unknown or the customer is unlinked
```

Rules:

1. Verification happens **before** parsing JSON into domain objects. Only the raw bytes are trusted for the HMAC.
2. The workspace comes from the connection, never from the payload. `source.workspaceId` and `source.connectionId` in the envelope must match the stored peer identifiers recorded during setup. A mismatch marks the event `ignored` and raises a security notice.
3. Unknown event types and unsupported `schemaVersion`s are stored as `ignored` (forward compatible) and visible in the integration log.
4. Processing is idempotent and order-tolerant: Finance OS sends absolute values (`amountPaid`, `balanceDue`), and Agency OS upserts the mirror row only if `occurredAt` is newer than `last_event_occurred_at`.
5. Retention: 30 days for processed event payloads (Provisional). The replay window (de-dup) covers at least the peer's maximum retry horizon (Finance OS documents about 4 days).

### 15.3 Consumed event catalogue

| Peer | Event | Agency OS effect |
|---|---|---|
| Finance OS | `invoice.issued`, `invoice.partially_paid`, `invoice.paid`, `invoice.overdue`, `invoice.voided`, `payment.recorded`, `payment.voided` | Upsert `finance_invoice_mirror` for the client linked by `customerExternalRef`. Add a **system activity** on the client ("Invoice INV-2026-014 paid", amount and currency). Optional in-app notification to the account manager. **No deal or accounting changes.** |
| Finance OS | `connection.test` | Mark the connection verified. |
| VTA (P2) | `analysis.completed`, `analysis.failed` (names Provisional, to be aligned with the VTA repository) | Store `external_insight` records for the linked marketing account or client. Show them on the account's "Insights from Viral Trend Analyzer" panel. |

### 15.4 Outbound webhooks (P2)

Generic events (`deal.won`, `deal.lost`, `deal.stage_changed`, `lead.created`, `client.created`, `task.completed`) for user automation. They use the same envelope (`id`, `type`, `schemaVersion`, `occurredAt`, `source {product: "agency-os", workspaceId, connectionId}`, `data`), the transactional outbox, exponential backoff with jitter (12 attempts over about 3–4 days), a DEAD state, manual redelivery, endpoint degradation after sustained failure, and the SSRF guard. Not built in MVP. The outbox table exists from P1 because integration sync uses it.

### 15.5 Secret management

Peer-issued secrets (the Finance OS API key, inbound signing secrets) are encrypted with AES-256-GCM (`APP_ENCRYPTION_KEY`, `key_id` recorded). Rotation: the peer rotates its signing secret, and Agency OS accepts both secrets for 24 h (the admin pastes the new secret, and the old one is kept until expiry).

---

## 16. Cross-Application Interoperability

> **Optional and not implemented.** Agency OS is fully usable alone. No integration is enabled automatically (INV-24).

### 16.1 Peers and directions

| Peer | Agency OS → peer | Peer → Agency OS | Release |
|---|---|---|---|
| **Finance OS** | Send a selected client or contact as a customer (`customers:upsert-by-external-ref`). Request a **draft** invoice (for example from a won deal) via Finance OS `POST /invoices` (draft only). | Invoice and payment status webhooks for linked customers only | P1 |
| **Viral Trend Analyzer** | Export selected content items and eligible metrics as a dataset. Request an analysis. Optionally send account references. | Analysis summaries, winning hooks, topic and format patterns, recommendations, report links | P2 (contract to be aligned with the VTA repository) |

### 16.2 Trust establishment (Finance OS example)

```mermaid
sequenceDiagram
    autonumber
    actor FA as Finance OS Admin
    participant F as Finance OS
    actor AA as Agency OS Admin
    participant A as Agency OS

    FA->>F: Create Agency OS connection with scopes and share policy
    F-->>FA: API key and webhook signing secret (each shown once)
    FA->>AA: Hand over Finance OS base URL, API key and signing secret (out of band)
    AA->>A: Settings, Integrations, Connect Finance OS
    A->>A: Store API key and signing secret encrypted, connection PENDING
    A-->>AA: Show receiver URL for this connection
    AA->>FA: Hand over receiver URL
    FA->>F: Register receiver URL
    A->>F: GET /api/v1/integration/whoami (Bearer key) via SafeOutboundHttp
    F-->>A: Peer workspace id, connection id and scopes, stored as expected source identifiers
    FA->>F: Send test event
    F->>A: connection.test (signed)
    A->>A: Verify signature and source identifiers, connection ACTIVE
```

Either party can revoke independently. Agency OS revocation deletes the stored peer secrets, stops sync jobs, rejects further webhooks for that connection (401), and keeps external references and mirrors read-only (or deletes them on request).

### 16.3 Data shared and data ownership

| Direction | Data | Default | Notes |
|---|---|---|---|
| AOS → FOS | Client display name, company name, billing email, billing address, tax identifiers (if entered) | Sent only on explicit user action ("Send to Finance OS") per client, or "keep in sync" toggle per client (P1) | Never contacts' personal notes, deals, activities, or analytics |
| AOS → FOS | Draft invoice request: client external ref, line proposals (description, quantity, unit price, currency), optional deal reference | Explicit user action from a deal or client | Finance OS creates a **draft** only. Issuing happens in Finance OS. |
| FOS → AOS | Invoice summaries and payment events for **linked customers only** | As configured in Finance OS's share policy | Stored as a read-only mirror (INV-18) |
| AOS → VTA (P2) | Selected content items (URL or ID, type, publish date, title or caption **only if the user includes text**), eligible metrics (views, likes, comments, shares, saves, reach where present) per content item | Explicit per-export selection | No CRM data, no audience geography by default |
| VTA → AOS (P2) | Analysis summaries, hook, topic, and format patterns, recommendations, report URL | Stored as `external_insight` | Rendered as untrusted text |

Each application remains the owner of its data. Mirrors and insights are copies with provenance and timestamps.

### 16.4 Record mapping

- `external_reference` maps Agency OS `client` to Finance OS `customer` (`external_type = customer`), `deal` to a Finance OS draft invoice (`invoice_draft`), `marketing_account` and `dataset` to VTA dataset and analysis IDs.
- Agency OS uses its **client ID** as the external reference value sent to Finance OS (`customerExternalRef`), which Finance OS echoes back in events. That makes linkage unambiguous.

### 16.5 Outbound reliability

User actions create an `integration_sync` row in the same transaction as the outbox event. The worker performs the HTTP call with `Idempotency-Key = integration_sync.idempotency_key`, retries with exponential backoff (5 attempts over about 1 h, Provisional), and surfaces failures on the client page and the integration log. Re-trying is always safe because of peer idempotency.

### 16.6 Limitations (documented)

No bidirectional field sync (customer edits in Finance OS do not flow back). Last write from Agency OS wins on fields it sends. No historical backfill before connection setup (P2 "resend current status" is requested from Finance OS). Mirrors may lag during peer outages. Deal values and invoice totals are never reconciled automatically.

---

## 17. Import and Data Processing Architecture

### 17.1 Inputs (MVP)

| Input | Support |
|---|---|
| CSV, TSV, semicolon-separated | Yes. Delimiter, encoding (UTF-8 with or without BOM, UTF-16 by BOM, Windows-1252 fallback), header row detection with user override. |
| XLSX | Yes. Sheet selection. Cached values only. Formulas never evaluated. |
| XLS, XLSM, XLSB, ODS | Rejected (MVP) |
| Manual entry | Yes (form per account: period, metric, value, optional content and dimension) |
| Official API connectors | Future (same normalized output, §17.7) |
| CRM CSV import (companies, contacts, leads) | P1, same pipeline with a CRM target |

### 17.2 Batch states

```mermaid
stateDiagram-v2
    [*] --> UPLOADED : file validated and stored
    UPLOADED --> PARSING : job import.parse
    PARSING --> NEEDS_MAPPING : structure detected
    PARSING --> FAILED : unreadable file
    NEEDS_MAPPING --> VALIDATING : adapter and mapping saved
    VALIDATING --> IN_REVIEW : rows normalized, conflicts classified
    IN_REVIEW --> VALIDATING : mapping or options changed
    IN_REVIEW --> COMMITTING : user confirms with conflict policy
    COMMITTING --> COMPLETED : observations written in one transaction
    COMMITTING --> IN_REVIEW : transaction rolled back, retry possible
    NEEDS_MAPPING --> CANCELLED : cancel
    IN_REVIEW --> CANCELLED : cancel
    COMPLETED --> REVERTED : revert (newest first)
    FAILED --> [*]
    CANCELLED --> [*]
    COMPLETED --> [*]
    REVERTED --> [*]
```

### 17.3 Source adapter architecture

Provider-specific logic is **not** hardcoded in the core. Three **structural adapters** cover the shapes marketing exports take, and provider-specific knowledge lives in **mapping templates** (data, not code):

| Adapter (code) | Shape | Typical sources |
|---|---|---|
| `timeseries` | One row per period (date or period start and end), metrics as columns (wide) or metric name and value columns (long). Optional account column. | Website traffic over time, social account insights over time, sales reports |
| `content_performance` | One row per content item (URL or ID, title or caption, type, publish date), metric columns, optional period columns (else lifetime-to-export-date) | Top pages, post or reel insights exports |
| `breakdown` | One row per dimension value (traffic source and medium, or country, region, and city), metric columns, a period for the whole file or per row | Traffic acquisition reports, audience location reports |

```ts
interface SourceAdapter {
  id: "timeseries" | "content_performance" | "breakdown";
  version: string;
  targetFields: TargetField[];                      // canonical fields and metric slots it can fill
  detect(headers: string[], sample: string[][]): number;              // 0..1 confidence
  proposeMapping(headers: string[], templates: MappingTemplate[]): Mapping;
  normalizeRow(row: Record<string, string>, mapping: Mapping, opts: ParseOptions):
    | { ok: true; records: NormalizedRecord[]; skippedReason?: string }
    | { ok: false; errors: RowError[] };
}
type NormalizedRecord =
  | { kind: "content_item"; externalKey: string; url?: string; title?: string; contentType: ContentType; publishedAt?: string }
  | { kind: "observation"; metricKey: string; periodStart: string; periodEnd: string; grain: Grain;
      contentExternalKey?: string; trafficSourceKey?: string; sourceLabel?: string;
      geo?: { level: GeoLevel; countryCode?: string; regionCode?: string; name?: string };
      value: string /* decimal string */; currency?: string };
```

**Mapping templates** (`mapping_template`) bind header names, or patterns of exact normalized header strings, to target fields and canonical metrics, plus unit conversions (percent → ratio, `hh:mm:ss` → seconds), the dimension exhaustiveness flag, the conversion definition label, and missing-value tokens. Built-in presets for specific tools (for example common website analytics exports, Instagram insights exports) ship as templates **only after being validated against real sample exports**. Until then, users map columns manually and can save their own templates (Verify: the exact column layouts of third-party exports are not assumed in this document).

### 17.4 Pipeline stages

1. **Upload:** size limit (default 20 MB, `UPLOAD_MAX_BYTES`), magic-byte and extension checks, SHA-256 (duplicate-file warning per dataset), stored on the volume.
2. **Parse** (worker): encoding, delimiter, header row candidates, sheet list. XLSX zip-bomb limits (≤ 50 MB uncompressed, ≤ 1,000 entries, no nested archives). Row cap 200,000 and column cap 200 (Provisional). Every cell is a string.
3. **Identify supported fields:** `detect()` per adapter and template matching by header signature. The UI proposes the adapter and template and lists recognized vs unrecognized columns.
4. **Mapping:** the user selects the account and dataset (or creates them), adapter, and column-to-field mapping, declares metric meanings (for example "this 'Users' column is `unique_visitors`" or "this is `sessions`"), units, and the date format.
5. **Validate and normalize** (worker, pure functions):
   - **Dates:** all-row format inference. Ambiguity (dd/mm vs mm/dd) requires a user choice. Month values (`2026-11`, `Nov 2026`) become a month period. ISO weeks become a week period.
   - **Numbers:** separator detection (`1.234,5` and `1,234.5`), percent signs, thousands suffixes (`1.2K`) only if enabled in the template (off by default, because they lose precision and are flagged).
   - **Missing values:** tokens give **no observation** (INV-10).
   - **Totals and summary rows** (for example "Total" or "Grand total" in the first column) are **skipped with reason** and optionally compared against the computed sum for a consistency warning.
   - **Traffic source mapping:** raw source and medium are mapped to the canonical taxonomy by a deterministic rule table (versioned). The raw label is kept.
   - **Geography:** countries by ISO code or name (seeded list, with ambiguity flagged). Regions and cities kept as reported under their country. Rows with unrecognized countries are accepted with `country = unknown` only if the user confirms.
   - **Content keys:** URL canonicalization or platform ID (§13.4).
6. **Duplicate and conflict detection:**
   - **In-file duplicates:** two rows producing the same observation natural key → both flagged `conflict_in_file`. The user resolves them (keep first, keep last, or exclude both). The commit is blocked until they are resolved.
   - **Against current data:** same key and same value → `unchanged` (no write). Same key and different value → `conflicting`, resolved by the batch **conflict policy**: `supersede` (default: the new value becomes current and the old row is marked superseded) or `keep_existing`.
   - **Same file re-uploaded** → warning with a link to the earlier batch.
7. **Preview:** accepted, rejected, and skipped rows with reasons. Observation counts (new, unchanged, conflicting) per metric. Sample diffs for conflicts. The date span covered. Metrics recognized and ignored.
8. **Confirm** with the conflict policy.
9. **Commit** (worker): one transaction (conditional status transition `IN_REVIEW → COMMITTING`), upsert content items, insert observations, supersede per policy, write provenance, counts, and an audit row. Idempotent: re-running a commit for a `COMPLETED` batch is a no-op.
10. **History:** batches with account, dataset, adapter and version, template, mapping, counts, user, time, status, and row-level outcomes. Source file downloadable by Admins while retained.

### 17.5 Corrections, re-imports, reverts

- **Correction by re-import:** upload the corrected export. Identical values become no-ops, and changed values supersede (default). The earlier batch remains in history with its superseded rows visible.
- **Overlapping periods:** handled by natural keys. Different-grain data (daily vs monthly) never conflicts, because the key includes the period, and the aggregation engine prefers the finest grain that fully covers the range without mixing grains in one sum.
- **Revert:** allowed for the **most recent** batch that superseded a given key. Reverting deletes the batch's observations, restores rows it superseded (if they are not superseded by a later batch), and removes content items first seen in the batch that no longer have observations. If a later batch depends on the reverted rows, the UI requires reverting newer batches first (newest-first rule).
- **Manual corrections:** manual entries supersede imported values for the same key. Their origin is shown in the UI. Reverting a batch never removes manual entries.

### 17.6 Error reporting

Row codes such as `DATE_AMBIGUOUS`, `DATE_UNPARSEABLE`, `NUMBER_UNPARSEABLE`, `NEGATIVE_COUNT`, `UNKNOWN_METRIC_COLUMN` (ignored column, not an error), `CONTENT_KEY_MISSING`, `CONFLICT_IN_FILE`, `CURRENCY_MISSING` (currency metrics). Raw values are shown escaped. Logs contain counts and IDs only.

### 17.7 Future API connectors

A `ConnectorAdapter` will authenticate per marketing account with **official, authorized APIs** (user-supplied OAuth app credentials where required), run as scheduled jobs, and emit the same `NormalizedRecord`s into the same commit path (`origin = connector`). Platform API permissions, approval requirements, rate limits, and metric availability vary and change. Each connector must document them and **must not** assume unrestricted access. No scraping (NG-2).

---

## 18. Background Job Architecture

### 18.1 Worker

Separate process from the same codebase. Loads config, logger, Prisma, pg-boss, and, when the reports module is enabled, the PDF renderer. Registers handlers from a typed queue registry with Zod payload schemas. Only the worker runs pg-boss schema maintenance. The web process enqueues only (Verify the pg-boss 12 producer-only configuration).

### 18.2 Queues (planned)

| Queue | Trigger | Policy | Concurrency | Retries |
|---|---|---|---|---|
| `import.parse` / `import.validate` | upload / mapping saved | singleton per batch | 2 | 2 |
| `import.commit` / `import.revert` | user | singleton per batch | 1 | 3 (idempotent) |
| `report.render` | user request | singleton per export | 1 (Chromium is memory-heavy) | 2 |
| `export.generate` | user | standard | 2 | 2 |
| `tasks.reminders` | schedule every 5 min | singleton | 1 | next tick |
| `notifications.digest` | hourly schedule, sends at 08:00 local per user (Provisional) | singleton per user per day | 2 | 3 |
| `email.send` | various | standard | 5 | 5, backoff |
| `integration.sync` | user action via outbox | `singletonKey = integration_sync.id` | 4 | 5 over about 1 h |
| `webhook.process` | inbound receiver | `singletonKey = inbound event id` | 4 | 5 |
| `outbox.dispatch` | 5 s schedule plus post-commit nudge | singleton | 1 | next tick |
| `board.rebalance` | when rank keys exceed the length threshold | singleton per pipeline | 1 | 2 |
| `maintenance.cleanup` | daily | singleton | 1 | 1 |
| `ai.*` (P2) | user request | standard | 2 | 1, then fallback |

### 18.3 Lifecycle, idempotency, failure

- Payloads are references only (IDs plus actor), validated at handler start. `expireInSeconds` is set per queue.
- Handlers use conditional status transitions, unique keys (`reminder_sent_at` guard on tasks, `inbound_webhook_event` unique key, `integration_sync.idempotency_key`), and `singletonKey`.
- Final failures go to the per-queue dead-letter queue **and** a domain status (import FAILED or back to IN_REVIEW, export FAILED, sync FAILED) visible to users.
- A worker heartbeat (`worker_heartbeat`) every 30 s. Readiness reports a stale worker as degraded.

### 18.4 Authorization context

User-initiated jobs re-check membership and permission at execution (fail with `AUTHORIZATION_REVOKED` and no side effects). System jobs run per workspace (fan-out). Reminder emails re-check that the assignee is still a member before sending.

### 18.5 Graceful shutdown

On SIGTERM: stop fetching, wait up to 30 s, close the Chromium browser, stop pg-boss gracefully, and disconnect Prisma. Unfinished jobs are retried after expiry, which is safe because handlers are idempotent.

---

## 19. File Storage Architecture

- `StorageAdapter` interface (`put`, `get`, `delete`, `exists`). **Local driver** in MVP at `STORAGE_LOCAL_PATH` (persistent volume, verified writable at startup, refused if inside the build output or OS temp directory). S3-compatible driver P2 with server-proxied downloads.
- Server-generated keys `ws/{workspaceId}/{purpose}/{yyyy}/{mm}/{fileId}`. User filenames are never used in paths. Writes go to a temp file, then fsync and atomic rename.
- `file_object` metadata (sniffed MIME, size, SHA-256, purpose). Content is immutable.

| Purpose | Types | Size (Provisional) | Retention |
|---|---|---|---|
| Import source | CSV/TSV text, XLSX | 20 MB | Life of batch. Raw rows purged after 90 days. Source file configurable (default 90 days). |
| Report PDF | generated | — | 30 days |
| Export (CSV, XLSX, ZIP) | generated | — | 7 days |
| Activity attachments | P2 | — | — |

- Downloads go through authorized route handlers (workspace and entity permission), with `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store`. User files are never placed in `public/`.
- `maintenance.cleanup` removes expired and orphaned files.

---

## 20. AI Architecture

### 20.1 Position

AI is optional, off by default, and **not part of the MVP**. The abstraction is defined now so later features plug in cleanly. Candidate features (all P2):

| Feature | Data sent | Output | Authority |
|---|---|---|---|
| Analytics change narrative ("Why did traffic change?") | **Aggregates only** (metric series, breakdown totals, no PII) | Short narrative citing provided numbers | Display only. Numbers come from the engine, and the narrative is labeled AI-generated. |
| Import mapping suggestion | Header names plus up to 5 sample rows with values masked to type hints (number, date, text) | Proposed field mapping | Pre-fills the mapping form. The user confirms. |
| Deal or client timeline summary | Activity subjects and descriptions for one record (contains personal data, so stronger disclosure is needed). Emails and phone numbers are masked. | Summary text | Display only, never stored as an activity unless the user saves it. |
| Follow-up email draft | Selected activity context | Draft text | Copy-to-clipboard only. Never sent automatically. |

### 20.2 Provider abstraction and controls

- `AiProvider` adapters: `openai_compatible` (any OpenAI-style chat completions endpoint, including self-hosted local model servers) and `anthropic`. Server-side only (worker). Keys are encrypted.
- Instance switch `AI_FEATURES_ENABLED` (default false). Workspace configuration by Owner or Admin, per-feature toggles, a **disclosure listing exact fields per feature** that must be accepted, and visibility to all members that AI is on.
- Output validation with Zod (structured outputs), length limits, rendering as escaped plain text. No tool or function calling, no URL fetching, no SQL or command generation.
- Prompt-injection posture: imported captions, titles, page names, activity notes, and VTA insight text are **untrusted data**, passed in delimited data fields. Because outputs are display-only or user-confirmed, a successful injection can at most produce misleading text, which is labeled as AI output.
- `ai_usage_log` stores metadata only (feature, counts, tokens if reported, status, latency).

---

## 21. Authentication and Authorization

### 21.1 Better Auth (Verify option names)

Email and password (min 12 characters, Provisional). Email verification required when SMTP is configured. Password reset by email (single-use, ≤ 1 h, revokes sessions). Without SMTP: operator reset command (planned). Database sessions with HttpOnly, Secure (https), and SameSite=Lax cookies, 7-day sliding lifetime (Provisional), with session list and revoke. Optional GitHub and Google OAuth (P1). TOTP 2FA (P1). DB-backed rate limiting. Trusted origins (`APP_URL` plus `TRUSTED_ORIGINS`). Registration policy `REGISTRATION_MODE`: `invite_only` (default, first-user bootstrap), `open`, or `closed`.

### 21.2 Workspaces

Organization = workspace (personal auto-created, business on demand). URL slug selection (`/w/[slug]`). The session's active organization is used only as the post-login default. Invitations: 48 h expiry, single use, bound to a verified email when SMTP exists, otherwise a copyable link with documented weaker binding. Revocable. Cannot exceed the inviter's role.

### 21.3 Roles and permissions

Roles: `owner`, `admin`, `member` (Better Auth defaults) plus custom `viewer` via the organization plugin's access control (Verify).

| Permission | Owner | Admin | Member | Viewer |
|---|:-:|:-:|:-:|:-:|
| `workspace.read` (view all CRM and analytics data) | ✓ | ✓ | ✓ | ✓ |
| `workspace.settings.update` | ✓ | ✓ | — | — |
| `workspace.delete`, `workspace.transfer_ownership` | ✓ | — | — | — |
| `members.invite`, `members.update_role`, `members.remove` (non-owners) | ✓ | ✓ | — | — |
| `members.manage_owners` | ✓ | — | — | — |
| `pipelines.configure` (pipelines, stages, probabilities) | ✓ | ✓ | — | — |
| `activity_types.configure` | ✓ | ✓ | — | — |
| `crm.write` (create and edit companies, contacts, clients, leads, deals) | ✓ | ✓ | ✓ | — |
| `crm.archive` | ✓ | ✓ | ✓ | — |
| `crm.delete` (soft delete, restore, purge) | ✓ | ✓ | — | — |
| `crm.merge` (P1) | ✓ | ✓ | — | — |
| `leads.convert` | ✓ | ✓ | ✓ | — |
| `deals.move` (board stage and position, won and lost) | ✓ | ✓ | ✓ | — |
| `deals.reopen` | ✓ | ✓ | owner of the deal only | — |
| `activities.log` and edit own | ✓ | ✓ | ✓ | — |
| `activities.edit_any`, `activities.delete` | ✓ | ✓ | own only | — |
| `tasks.manage` (create, assign to any member, complete) | ✓ | ✓ | ✓ | — |
| `analytics.accounts.manage` (accounts, datasets, client association) | ✓ | ✓ | ✓ | — |
| `imports.run`, `analytics.manual_entry` | ✓ | ✓ | ✓ | — |
| `imports.revert`, `imports.download_source` | ✓ | ✓ | — | — |
| `reports.generate` (PDF) | ✓ | ✓ | ✓ | ✓ |
| `exports.analytics` (CSV and XLSX of analytics views) | ✓ | ✓ | ✓ | ✓ |
| `exports.crm` (bulk export of contacts, companies, leads, deals) | ✓ | ✓ | ✓ | — |
| `data_export.full` (P1) | ✓ | ✓ | — | — |
| `integrations.manage` | ✓ | ✓ | — | — |
| `integrations.send` (send client to Finance OS, request draft invoice, export to VTA) | ✓ | ✓ | ✓ | — |
| `ai.configure` (P2) | ✓ | ✓ | — | — |
| `audit.read` | ✓ | ✓ | — | — |

The permission catalog lives in one module (`platform/authz/permissions.ts`), which also configures Better Auth access control. Object-level policies: `canChangeRole` (INV-21), `canReopenDeal` (role or deal owner), `canEditActivity` (creator or Admin+, system activities immutable). API keys are limited to their scopes ∩ Member permissions. Per-record visibility (private deals or contacts) is **not** supported in MVP (OQ-04 in PRD).

### 21.4 Audited operations

Member and role changes, invitations, ownership transfer, workspace deletion, pipeline and stage changes, deal won, lost, reopen, and delete, lead conversion and disqualification, CRM deletes, restores, and merges, activity edits and deletes, import commits and reverts, report generation, exports (with row counts), integration create, revoke, and secret changes, outbound sends (Finance OS, VTA), AI configuration and disclosure, settings changes.

---

## 22. Security Architecture and Threat Model

### 22.1 Assets

| Asset | Sensitivity |
|---|---|
| CRM personal data of third parties (contacts, leads: names, emails, phones, notes) | **High** (people who never agreed to use the app) |
| Deal values, pipeline, client relationships, activity notes | High (commercially sensitive) |
| Marketing performance data | Medium–High (client confidential) |
| Mirrored invoice status from Finance OS | High |
| Credentials: sessions, API keys, peer API keys, webhook secrets, AI keys | Critical |
| `APP_ENCRYPTION_KEY`, `BETTER_AUTH_SECRET`, `DATABASE_URL` | Critical |
| Uploaded exports and generated PDFs | High |
| Availability | Medium |

### 22.2 Threat actors

Unauthenticated attacker. User from another workspace. Malicious or curious member (escalation, bulk exfiltration). Crafted file author. Author of malicious content text (captions, page titles, lead form inputs: stored XSS or prompt injection). Compromised or malicious integration peer. Webhook forger. Compromised dependency. Operator misconfiguration.

### 22.3 Entry points

UI and Server Actions. `/api/auth/*`. `/api/v1/*`. Webhook receiver. File uploads. Print route (render token). Invitation links. OAuth callbacks. Outbound calls (SMTP, AI, peers). Job payloads. Environment.

### 22.4 Threat table

| # | Threat | Severity | Mitigations | Residual risk |
|---|---|---|---|---|
| T1 | IDOR or cross-workspace access | Critical | §12 layers, 404 semantics, registry-driven isolation tests | New endpoint without guard (caught by matrix and review) |
| T2 | Privilege escalation | High | INV-21 policies, server-side checks, audit | Policy bugs. Dedicated tests. |
| T3 | Credential stuffing | High | DB-backed rate limits, generic errors, 2FA (P1) | Distributed attacks |
| T4 | Session theft | High | Secure cookies, strict CSP with nonces, HTTPS, revocation | Operator without TLS (startup warning) |
| T5 | CSRF | Medium | SameSite=Lax, origin checks, same-origin rule for cookie REST | Misconfigured trusted origins |
| T6 | Stored XSS via names, notes, captions, page titles, lead fields, VTA insight text | High | React escaping, `dangerouslySetInnerHTML` lint-banned, sanitized Markdown subset for notes (allow-list, no raw HTML), CSP | — |
| T7 | Malicious links (`javascript:`, `data:` URLs in websites, content URLs, insight report URLs) | High | Only `http` and `https` URLs rendered as links, with `rel="noopener noreferrer nofollow"` and `target="_blank"`. Others shown as plain text. | — |
| T8 | SQL injection, including through search | High | Prisma parameterization. Trigram queries via parameterized SQL. Unsafe raw APIs lint-banned. | — |
| T9 | Malicious uploads (zip bombs, huge files, macros, formula payloads) | High | Limits, sniffing, XLSX caps, macro formats rejected, no formula evaluation, string cells, worker-side parsing | Parser vulnerabilities |
| T10 | CSV or formula injection in exports | Medium | Prefix `'` for text cells starting with `= + - @ \t \r`. XLSX string-typed cells. | — |
| T11 | Webhook forgery or replay | High | HMAC over raw body, ±300 s timestamp, `(connection, webhook-id)` de-dup, source identifier check, per-connection rate limit | Leaked signing secret (rotate and revoke) |
| T12 | Malicious or compromised peer sending crafted payloads | Medium | Strict Zod schemas per event type, size limits, text treated as untrusted, mirrors limited to linked clients, no executable effects | Misleading data displayed with attribution |
| T13 | SSRF through peer base URLs, AI base URL, future connectors, outbound webhooks (P2) | High | `SafeOutboundHttp` (§22.5) | Operator-allowlisted private hosts |
| T14 | PDF renderer abuse (SSRF, local file read, script execution from data) | High | §22.6 sandbox: print route only, request interception allow-list, no file URLs, data escaped, single-use tokens | Chromium zero-days. Keep updated. |
| T15 | Bulk PII exfiltration by an insider | Medium | `exports.crm` permission (not Viewer), audited exports with row counts, rate limits on export | Members can still read data in the UI by design |
| T16 | Secrets or PII in logs, emails, errors | High | pino redaction, no record content in logs, reminder emails with minimal detail (configurable), sanitized Problem Details | Email content traverses the operator's SMTP provider |
| T17 | Race conditions on the board (lost updates, inconsistent history) | Medium | Optimistic version, server-side rank computation, single transaction with history | — |
| T18 | Supply chain (including Chromium) | High | Lockfile, `npm ci`, audit gate, reviewed updates, pinned renderer, release SBOM (P1) | Zero-days |
| T19 | Proxy or middleware authorization bypass | High | Never authorize in `proxy.ts` | — |
| T20 | Invitation misuse | Medium | Expiry, single use, verified-email binding with SMTP, revocation | Weaker without SMTP (documented) |
| T21 | Resource exhaustion (large imports, many PDFs, search) | Medium | Limits, job concurrency (renderer concurrency 1), rate limits, statement timeouts on search | Single-instance capacity |

### 22.5 `SafeOutboundHttp` (SSRF defense)

HTTPS required (HTTP only for operator-allowlisted hosts in `OUTBOUND_ALLOWED_PRIVATE_HOSTS`, for example `finance-os:3000` on a shared Docker network). DNS resolution with rejection of loopback, RFC 1918, CGNAT, link-local, ULA, multicast, and unspecified addresses unless allow-listed. Cloud metadata addresses always blocked. Connect to the validated IP (anti-rebinding). No redirects for webhook and integration calls (max 3 re-validated hops elsewhere). Timeouts (connect 5 s, total 15 s for integration calls, 30 s for AI). Response size caps (1 MB). Default port 443.

### 22.6 PDF renderer sandbox (ADR-014)

1. Runs only in the worker. Chromium is launched with its sandbox **enabled** (the Docker image provides the required kernel features, or a seccomp profile; **Verify** container settings. Running with `--no-sandbox` is not acceptable in production).
2. The worker creates a **single-use render token** (random 256-bit, stored hashed, bound to `report_export_id` and workspace, TTL 2 min), then navigates to `http://<internal app address>/print/reports/{exportId}?token=…`. The internal address is configured by `INTERNAL_APP_URL` (for example the `app` service on the Docker network).
3. **Request interception:** only requests to the internal app origin for the print page and its static assets are allowed. Everything else (external URLs, `file:`, `data:` for documents) is aborted. JavaScript is allowed (Recharts) under the page CSP.
4. The print route renders only server-loaded, escaped data for that export. No user-supplied HTML. Images are limited to app-hosted assets (workspace logo P1, stored like other files).
5. Output limits: a 60 s render timeout, a page count cap (50, Provisional), and memory supervised by recycling the browser after N renders.
6. The resulting PDF is stored as a `file_object`. The export records `data_as_of` and parameters so its provenance is clear.

### 22.7 Headers and CSP

`Content-Security-Policy` with per-request nonce: `default-src 'self'; script-src 'self' 'nonce-{n}' 'strict-dynamic'; style-src 'self' 'unsafe-inline'` (Radix inline styles, Verify tightening); `img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'`. Also HSTS (https), `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, restrictive `Permissions-Policy`, COOP `same-origin`. Fonts are self-hosted, with no third-party requests at runtime.

### 22.8 Secrets

Validated at startup (Zod). The process refuses to start if they are missing or weak. `APP_ENCRYPTION_KEY` (32 bytes, base64) for AES-256-GCM (`v1:{keyId}:{iv}:{ct}:{tag}`). Rotation tooling is an open question. `.env` is never committed. Non-superuser database role recommended.

### 22.9 Dependency auditing

CI high-severity audit gate with an exception process, lockfile integrity, license allow-list (Provisional). Chromium version pinned with the Playwright version. Image scanning on releases (P1).

---

## 23. Privacy and Data Governance

### 23.1 Principles

- Data belongs to the operator and workspace. **No telemetry, analytics beacons, update pings, or remote error reporting** (Approved).
- CRM data is largely **personal data about third parties** (contacts, leads). The product supports responsible handling (minimal fields, export, erasure, audit) but makes **no compliance claims**. Operators are responsible for their legal basis, notices, and retention.

### 23.2 External data transfers (only when configured)

| Destination | Data | Trigger |
|---|---|---|
| SMTP | Recipient emails. Reminder, digest, invitation, verification, and reset content (minimal record detail by default). | SMTP configured |
| OAuth providers | Sign-in redirects | Enabled providers |
| Finance OS | Client billing identity, draft invoice proposals | Explicit user action per client or deal |
| Viral Trend Analyzer (P2) | Selected content items and metrics (text only if included) | Explicit export |
| AI provider (P2) | Per-feature fields listed in the disclosure | Workspace opt-in |
| Official marketing APIs (future) | OAuth tokens and API calls for the user's own accounts | Connector configured |

### 23.3 Export

- List exports (CSV and XLSX) for CRM entities (`exports.crm`) and analytics views (`exports.analytics`), audited with row counts. MVP.
- **Full workspace export** (P1): ZIP with versioned JSON per entity, CSV equivalents, import source files (if retained), report PDFs (if retained), and a manifest with checksums.
- **Per-person export** (P1): everything stored about one contact or lead (records, activities, associations) as JSON and CSV, to help operators answer access requests.

### 23.4 Deletion

| Action | Behavior |
|---|---|
| Soft delete of a CRM record | Hidden, restorable 30 days, then purged |
| **Erase person** (P1, Admin+) | Immediate hard delete of a contact or lead and their PII. Activities associated only with that person are deleted. Activities shared with other records have the association removed and the person's name redacted from system activity text. Deal links are nulled. External references are removed. Audit entry stores only the record ID and "erased". |
| Remove member | Access revoked. Assignments reassigned per admin choice. Attribution retained. |
| Delete account | Not allowed while the user is the last Owner anywhere. Attribution becomes "Deleted user". |
| Delete workspace | Owner only, typed confirmation, 7-day read-only grace period, then cascade delete of rows and files |
| Backups | Deleted data persists in backups until rotation (documented to operators) |

### 23.5 Retention defaults (Provisional, configurable where noted)

| Data | Retention |
|---|---|
| CRM records, activities, observations | Life of workspace (until deleted) |
| Import raw rows | 90 days after commit (configurable). Counts and errors kept. |
| Import source files | 90 days (configurable, or "delete after commit") |
| Report PDFs | 30 days |
| Exports | 7 days |
| Inbound webhook payloads | 30 days |
| Integration sync logs | 90 days |
| AI usage logs | 90 days |
| Audit events | Life of workspace |
| App logs | Operator-controlled (stdout). ≤ 30 days recommended. |

### 23.6 Logging hygiene

Logs contain IDs, request IDs, types, counts, durations, and error codes. They **never** contain names, emails, phone numbers, notes, captions, metric values, tokens, cookies, or keys. Redaction is enforced by pino `redact` and covered by a unit test.

---

## 24. Error Handling

| Class | Examples | User-facing | Log level |
|---|---|---|---|
| `ValidationError` | Bad email, invalid date, decimal format | Field errors, 400/422 | info |
| `AuthenticationError` | Expired session, bad key, bad webhook signature | Sign-in redirect, 401 | info (signature failures: warn, rate-limited) |
| `AuthorizationError` | Missing permission | Clear message, 403 | warn |
| `NotFoundError` | Missing or foreign record | 404 | info |
| `ConflictError` | Deal moved by someone else, version mismatch, idempotency mismatch, import conflicts unresolved | Revert optimistic UI, refresh prompt, 409 | info |
| `DomainRuleError` | Lost reason missing, stage not in pipeline, deleting a non-empty stage, converting a converted lead | Specific explanation, 422 | info |
| `ExternalProviderError` | SMTP, peer API, AI failures | Non-blocking status with retry info | warn |
| `DatabaseError` | Connectivity, unexpected constraint violations | Generic retry message, 503/500 | error |
| `JobError` | Handler failure | Domain status on the affected record | error |
| `UnexpectedError` | Bugs | Generic message plus request ID, 500 | error (stack in server logs only) |

Rules: typed errors mapped centrally (Problem Details for API, form state for actions). Unique violations are mapped to domain conflicts (for example duplicate email gives "A contact with this email already exists", with a link to it). No stack traces, SQL, paths, or secrets reach clients. Route-segment `error.tsx` boundaries with request ID. All multi-row changes are transactional.

---

## 25. Observability

| Concern | Approach |
|---|---|
| Logging | pino JSON to stdout. Fields `service` (`web` or `worker`), `requestId`, `workspaceId`, `userId` (IDs only), `jobId`, `queue`, `durationMs`, `errorCode`. |
| Correlation | `x-request-id` from `proxy.ts` → AsyncLocalStorage → services, repositories, job payloads (`correlationId`), outbox and sync rows |
| Worker, import, integration logs | Job lifecycle with durations. Batch state transitions and counts. Per-sync and per-webhook status rows visible in the UI. |
| Audit | `audit_event` (§21.4), filterable in-app by Owners and Admins |
| Health | `/api/health/live` (process). `/api/health/ready` (DB `SELECT 1` within 2 s, migrations current, storage writable, worker heartbeat fresh → `degraded` if stale, renderer availability reported by the worker heartbeat) |
| Metrics | Deferred (P2): optional token-protected Prometheus endpoint or OpenTelemetry exporter, disabled by default, never sending to third parties unless configured |

---

## 26. Performance and Scalability

### 26.1 Design envelope (Provisional targets, to validate)

Per workspace: ≤ 100,000 contacts, ≤ 50,000 companies, ≤ 20,000 open deals, ≤ 1,000,000 activities, ≤ 50 marketing accounts, ≤ 20,000,000 metric observations, ≤ 50 members. Target p95 server time ≤ 500 ms for lists, board column pages, and analytics overview on 2 vCPU / 4 GB.

### 26.2 Techniques

- **Keyset pagination** everywhere. Board columns paged per stage. Column totals via `GROUP BY stage_id, currency` aggregates.
- **Search:** trigram GIN indexes, a per-type candidate limit (for example 20 per type) after the workspace filter, a statement timeout (2 s). If search grows beyond the envelope, consider PostgreSQL full-text plus trigram hybrid tuning before any external search engine (Deferred).
- **Analytics:** queries hit the partial index on current observations. The aggregation engine pushes `SUM` and grouping into SQL per metric aggregation type, with the finest-grain-first strategy computed in SQL. If needed: daily rollup tables per account and metric maintained at commit time (Deferred until measured). Table partitioning of `metric_observation` by `period_start` year (Deferred).
- **Imports:** streaming parse, chunked inserts of `import_row` (1,000 rows per statement). Commit in one transaction within the 200k-row cap. Chunked commit Deferred.
- **PDF rendering:** concurrency 1 per worker, browser reuse with periodic recycle.

### 26.3 Connections

Pools: web 10, worker 10, pg-boss 5 (Provisional), summing below `max_connections`. Explicit connection timeouts. PgBouncer is not required. If used, transaction mode is incompatible with some pg-boss features, so keep the worker on direct connections (Verify).

### 26.4 Caching

No cross-request caching of tenant data in MVP (no `"use cache"` for workspace data). `React.cache` per request. Reference data (metric definitions, taxonomy, countries) cached in-process with version stamps.

### 26.5 Concurrency

Optimistic versions on deals, companies, contacts, leads, and tasks. Row locks for pipeline reorder and import commit. Board move idempotency via `clientMutationId`.

### 26.6 Horizontal scaling

The web tier is stateless. Multiple instances are possible with shared storage (until the S3 driver exists), DB-backed rate limits, shared secrets, a single migrate run, and an `INTERNAL_APP_URL` that reaches any web instance. Multiple workers are safe (`SKIP LOCKED`, singleton keys). The single PostgreSQL primary is the ceiling. Read replicas are Deferred.

---

## 27. Backup and Disaster Recovery

> Intended guidance. No scripts exist yet.

| Topic | Approach |
|---|---|
| Database | Daily `pg_dump -Fc` with rotation (7 daily, 4 weekly, 12 monthly suggested). WAL archiving (for example pgBackRest) for point-in-time recovery if desired. |
| Files | Snapshot the volume **after** the DB dump |
| Secrets | `APP_ENCRYPTION_KEY` and `BETTER_AUTH_SECRET` backed up separately and securely. Without the encryption key, peer API keys, webhook secrets, and AI keys are unrecoverable (re-entry required), but CRM and analytics data remain intact. |
| Encryption | Backups contain personal and client data and should be encrypted at rest, with keys separate |
| Restore (planned) | Provision PG 18 → `pg_restore` → restore files → same secrets → deploy the same or newer app version (migrations run forward) → start app and worker → check readiness → spot-check board totals, analytics cards, and report generation |
| Verification | Monthly test restores. A planned admin check verifies invariants (stage and pipeline consistency, single current observation per key) after restore (P2). |
| Objectives (Provisional suggestions) | RPO ≤ 24 h (daily dumps) or ≤ 5 min (WAL). RTO ≤ 4 h. Not guarantees. |
| Upgrade rollback | Mandatory backup before upgrade. Rollback = restore plus previous version (§30). |
| Failure scenarios | DB down: 503 and worker retries. Disk full: uploads, reports, and exports fail clearly, readiness degraded. Worker down: UI works, while imports, reports, reminders, and integrations queue up (readiness degraded). Peer down: sync retries, then FAILED with manual retry. Webhooks from peers are retried by the peer. |

---

## 28. Deployment Architecture

> No Dockerfile, Compose file, or scripts exist yet.

### 28.1 Docker Compose (planned)

| Service | Image | Role | Depends on | Volumes | Health |
|---|---|---|---|---|---|
| `db` | `postgres:18` (pinned minor) | Database | — | `pgdata:/var/lib/postgresql` (PG 18 image path) | `pg_isready` |
| `migrate` | agency-os app image | `prisma migrate deploy` (one-shot), creates `pg_trgm` if permitted | `db` healthy | — | exit 0 |
| `app` | agency-os app image | Next.js server (UI, API, webhook receiver, print route) | `migrate` completed | `appdata:/data` | `/api/health/live` |
| `worker` | agency-os **worker** image target (same codebase, includes the pinned Chromium) | Jobs and PDF rendering | `migrate` completed. `app` healthy (for report rendering via `INTERNAL_APP_URL=http://app:3000`). | `appdata:/data` | heartbeat |

- One internal network. Only `app` publishes a port (bound to localhost by default, behind the operator's reverse proxy with TLS). The DB is not exposed. The print route is reachable on the internal network but requires a valid render token. The reverse proxy should **block `/print/` paths from the public internet** (documented hardening. Tokens already protect it).
- Images: Node.js 24 Debian-slim base (Provisional), non-root, read-only root filesystem, writable `/data`, tmpfs `/tmp`. The worker image adds the Chromium dependencies (larger image, documented). The web image does not include Chromium.
- Upgrade: back up → pull pinned tags → `docker compose up -d` (migrate first) → check readiness → follow release notes. PostgreSQL ≤ 17 volumes require dump and restore to move to 18.
- **Interop on one host:** if Agency OS and Finance OS run on the same Docker host, they remain **separate Compose projects with separate databases**. Connecting them for webhooks requires a shared external Docker network and adding the peer host to `OUTBOUND_ALLOWED_PRIVATE_HOSTS` on the calling side.

### 28.2 Native installation (planned)

Prerequisites: Node.js 24 LTS, npm, PostgreSQL 18 (database plus non-superuser role able to create the `pgboss` schema and, ideally, the `pg_trgm` extension), a persistent file directory, Chromium dependencies for the worker (installed through the Playwright tooling. Commands to be documented and verified), and a process manager. Flow: get a release → install from lockfile → configure environment → build → migrate → start web → start worker → reverse proxy with TLS → backups. Exact commands are documented only once they exist.

---

## 29. Testing Architecture

### 29.1 Layers

| Layer | Tooling | Scope |
|---|---|---|
| Unit | Vitest | Stage transition rules, deal status derivation, fractional ranking, lead conversion dedupe matching, email and domain normalization, task due semantics across time zones, metric aggregation per type, totals vs breakdown rules, comparison math and coverage, date-range presets, import normalization (dates, numbers, durations, percents, missing tokens), traffic-source taxonomy mapping, URL canonicalization, geography parsing, CSV injection sanitizer, log redaction, webhook signature verification. Property-based tests (fast-check, Provisional) for aggregation (`sum` of partitions = sum of whole, non-additive never summed). Domain coverage target ≥ 95% branches (target, not measured). |
| Integration (DB) | Vitest + real PostgreSQL 18 | Repositories, composite FKs, partial unique indexes (current observation, emails, domains), supersede and revert logic, history writes, trigram search with workspace filter, migrations from empty |
| Concurrency | Integration harness | Simultaneous moves of the same deal (one wins, the other gets 409), simultaneous moves into the same position (deterministic order, no lost cards), duplicate `clientMutationId`, parallel import commits (singleton), duplicate webhook deliveries (exactly one processed) |
| Authorization | Integration | Role × permission matrix from the catalog, owner invariants, deal-owner reopen rule, activity edit rules |
| Workspace isolation | Integration + API | §12.5 matrix (release-blocking) |
| API and contracts | Vitest | Schemas, Problem Details, pagination, idempotency, OpenAPI snapshot. Webhook receiver against Standard Webhooks reference vectors. Finance OS event fixtures (shared contract fixtures with the finance-os repo when available). |
| UI component | React Testing Library | Board keyboard drag-and-drop and announcements, optimistic revert on conflict, metric cards' "not available" and partial-coverage states, import mapping UI, timeline rendering of untrusted text |
| E2E | Playwright (+ axe) | Critical journeys below |
| Import corpus | Vitest | Synthetic exports: wide and long time series, content tables, breakdowns, preambles, total rows, missing tokens, ambiguous dates, percent and duration formats, conflicting duplicates, malformed and hostile files. **Synthetic only.** |
| PDF | Worker integration | Render a fixture export. Assert page count, text presence of definitions and range, no external requests attempted (interception log), token single-use, rejection of an invalid token. |
| Security | Mixed | SSRF guard, upload limits, headers and CSP, cookie flags, XSS payloads in notes, captions, and insight text, `javascript:` link neutralization, export injection, webhook replay and forgery, secrets absent from logs |

### 29.2 Critical journeys (must always pass)

1. Bootstrap registration → business workspace → invite Member and Viewer → role restrictions hold.
2. Create a company with two contacts. A duplicate email is blocked with a link to the existing contact.
3. Create a lead → convert (matching an existing company by domain) → a deal is created in New Lead.
4. Drag the deal through stages (pointer and keyboard). History is recorded. Stage totals and pipeline value update. Mark Lost requires a reason. Reopen works.
5. Mark Won → offered "mark as client" → client created. Dashboard cards match their definitions on fixture data (won deals excluded from pipeline value).
6. Log a call with a next action → task created → appears in "Today" for the assignee in their time zone. Overdue logic verified with a controlled clock.
7. Import a website time-series CSV with missing values → preview shows rejected and skipped rows and no zero-filling → commit → overview shows views, conversions, and avg time. Unique visitors are "not available" for a range without exact data. Comparison shows a partial-coverage warning.
8. Re-import a corrected file → conflicts superseded → revert the newest batch → values restored.
9. Associate the account with a client → client page shows analytics → generate the PDF report → the PDF contains client name, generation date, range, definitions, charts, tables, and sources.
10. Cross-workspace URL manipulation and search return nothing from the other workspace.

### 29.3 Environment rules

No real external services in tests (SMTP capture, fake AI provider, local peer stubs implementing the Finance OS contract). Injectable clock and time zones. CI on Node.js 24 and PostgreSQL 18. The PDF test runs in the worker image.

---

## 30. Migration and Upgrade Strategy

1. Every schema change is a reviewed Prisma migration. No `db push` outside throwaway experiments.
2. **Forward-only** in production. Rollback = restore the pre-upgrade backup.
3. **Expand → migrate → contract** across releases for renames, type changes, and drops. Backfills run as idempotent jobs.
4. Long-locking migrations (large tables such as `metric_observation`, `activity`) are flagged in review and release notes, with index creation done `CONCURRENTLY` in separate migrations where possible.
5. Hand-written SQL (composite FKs, partial and trigram indexes, CHECKs, triggers) lives in migration files with invariant references.
6. Seed and reference data changes (metric definitions, taxonomy versions, countries) ship as migrations. **Metric definition semantics are versioned**: changing a definition's aggregation type is a breaking change requiring an ADR and migration notes.
7. Source adapter and taxonomy version changes never rewrite existing observations. New imports record the new versions. Re-normalization of history is an explicit, previewed job (P2).
8. CI applies all migrations from empty and upgrades a seeded snapshot of the previous release (once releases exist).
9. Release notes include: migrations (destructive or not), expected duration, config changes (env vars), API and webhook contract changes, adapter and taxonomy versions, minimum version for a direct upgrade.

---

## 31. Architecture Decision Records

| ID | Topic | Selected approach | Reason | Alternatives | Trade-off | Status |
|---|---|---|---|---|---|---|
| ADR-001 | Structure | Modular monolith with web and worker | Simple self-hosting, shared domain | Microservices | Boundary discipline by lint and review | Approved |
| ADR-002 | Framework | Next.js 16 App Router, server-first | Mandated | Remix, SPA + API | Caching semantics need care | Approved |
| ADR-003 | Database | PostgreSQL 18 only (+ `pg_trgm`) | One dependency for data, jobs, search | MySQL, + Elasticsearch | Search sophistication limited | Approved |
| ADR-004 | ORM | Prisma 7 + adapter-pg + hand-written SQL where needed | Mandated | Drizzle, Kysely | Some constraints outside Prisma DSL | Approved |
| ADR-005 | Money | `NUMERIC` + `Decimal` + currency, no cross-currency sums | Exactness. Ecosystem consistency with Finance OS. | Float, integer minor units | Lint discipline | Approved |
| ADR-006 | Client modeling | `client` relationship record referencing a company XOR a contact | Supports company and individual clients, anchors analytics and Finance OS links, avoids duplicating company data | Client flag on company only, separate client entity with copied fields | Extra join. UI must explain "client" vs "company". | Provisional |
| ADR-007 | Leads | Separate `lead` entity converted into canonical contact, company, and deal | Keeps unverified data out of the canonical CRM. Clean "Total leads" metric. | Lead as lifecycle stage on contacts | Conversion step required | Provisional |
| ADR-008 | Pipeline stages | Configurable stages with `kind` (open, won, lost), one won and one lost per pipeline, default six stages including Lost | Clear lifecycle, flexible naming | Fixed stages, status separate from stage | Validation of stage configuration | Approved |
| ADR-009 | Board ordering | Fractional-index rank strings plus optimistic versioning plus idempotent moves | Single-row writes, reliable concurrent moves | Integer positions with renumbering | Occasional rebalancing job | Provisional |
| ADR-010 | Workspace selection | Slug in URL | Multi-tab safety | Session-only active organization | Longer URLs | Provisional |
| ADR-011 | RLS | Deferred. Composite FKs + guard + tests. | Partial RLS gives false confidence with pooled Prisma | RLS now | Relies on app discipline plus tests | Deferred |
| ADR-012 | Jobs | pg-boss 12 in a worker | Mandated, no Redis | BullMQ | Shares DB load | Approved |
| ADR-013 | Analytics storage | Long-format `metric_observation` with canonical `metric_definition` (aggregation semantics), dimension columns, supersede versioning | Source-agnostic, honest aggregation, correction and revert support | Wide per-source tables, JSON blobs per import | Larger tables. Query engine complexity. | Approved |
| ADR-014 | PDF reports | Headless Chromium (Playwright) in the worker rendering an internal token-protected print route with the same React and Recharts components | Visual parity with on-screen charts, one chart implementation | `@react-pdf/renderer` (second chart implementation), external PDF API (privacy) | Larger worker image. Sandbox hardening required. | Provisional |
| ADR-015 | Auth | Better Auth + organization plugin + custom viewer | Mandated | Auth.js | Coupled to Better Auth schema | Approved (Verify) |
| ADR-016 | Spreadsheets | ExcelJS + csv-parse | Maintained npm distributions, streaming | SheetJS (npm registry version outdated) | Performance on huge files (limits applied) | Provisional (Verify) |
| ADR-017 | Source adapters | Three structural adapters + declarative mapping templates + future connector adapters producing the same records | No provider hardcoding. Presets are data. | One adapter per provider | Users may need to map columns until presets are validated | Approved |
| ADR-018 | Missing data | Absent ≠ zero. Non-additive metrics never summed. Exact-range rule for uniques. | Honesty (A8, A9) | Zero-fill, naive sums | Some cards show "not available" | Approved |
| ADR-019 | Date presets | Complete days ending yesterday (workspace time zone) plus freshness indicator | Avoid partial-day distortion | Ranges including today | Imports with lag show freshness gaps | Provisional |
| ADR-020 | Integrations | REST + Standard Webhooks HMAC, outbox and sync rows, read-only finance mirror | Ecosystem consistency, reliability | Shared DB, central hub | Eventual consistency | Approved |
| ADR-021 | Inbound webhooks | Verify → timestamp → de-dup → enqueue, process async | Fast ack, replay-safe | Synchronous processing | Slight delay before UI reflects events | Approved |
| ADR-022 | Search | `pg_trgm` + workspace-first filtering | No extra service | Meilisearch, Elasticsearch | Relevance tuning limits | Provisional |
| ADR-023 | Tasks time semantics | Date-only (floating) vs timed (instant), viewer time zone for "today" | Correct for distributed teams | Everything as UTC instants | Two modes to explain in the UI | Approved |
| ADR-024 | Registration | `invite_only` default with bootstrap | Safe default | Open registration | Extra step for teams | Provisional |
| ADR-025 | AI | Optional provider abstraction. All features P2, display-only or user-confirmed. | Privacy. Deterministic core. | AI in MVP | Fewer assistive features early | Approved |
| ADR-026 | License | Apache-2.0 | Permissive with patent grant | MIT, AGPL-3.0 | Closed forks are possible | Approved (owner, 2026-12-07) |

---

## 32. Risks and Limitations

### 32.1 Technical risks

| Risk | Mitigation |
|---|---|
| Better Auth custom-role and invitation APIs differ from assumptions | Spike in release 0.1. Our permission catalog stays authoritative. |
| React 19.3 compatibility of dnd-kit, Recharts, RHF, TanStack | Early spike. The board and charts are central, so they are verified first. |
| Chromium sandboxing in containers is non-trivial | Document the required container settings. Test in CI on the worker image. Fallback ADR: `@react-pdf/renderer` with server-rendered SVG charts. |
| Metric semantics vary per source (for example what a "view" or "conversion" means) | Explicit mapping step where users declare meaning. Per-source definition labels. Canonical catalog with descriptions. |
| Third-party export formats change without notice | Templates are data, versioned, and user-editable. Unrecognized columns are reported, not failing. |
| `metric_observation` growth | Indexes, rollups, and partitioning as deferred options with measured triggers |
| Composite FK expressibility in Prisma 7 | Hand-written SQL fallback with integration tests |
| `pg_trgm` unavailable in some managed databases | Graceful fallback to `ILIKE` prefix search, detected at startup |

### 32.2 Provider dependencies

SMTP, OAuth, AI, Finance OS, VTA, and future platform APIs are all optional. Outages degrade only related features.

### 32.3 Scaling limitations

Single PostgreSQL primary. Local storage blocks multi-host until the S3 driver exists. One Chromium per worker.

### 32.4 Security concerns kept visible

Third-party PII in CRM. Invitation binding without SMTP. Allow-listed private hosts. Renderer sandbox. No RLS (ADR-011). Members can read all workspace data (no per-record privacy in MVP).

### 32.5 Unresolved questions

| # | Question | Current assumption |
|---|---|---|
| Q-A1 | Encryption key rotation tooling | Multi-key support by `keyId` and a re-encrypt command (P2) |
| Q-A2 | Per-record privacy (private deals or contacts) | Not in MVP. Consider "team" scoping later. |
| Q-A3 | Multiple companies per contact (role history) | Single primary company in MVP. Associations P2. |
| Q-A4 | Weighted pipeline and forecasting | P1 weighted value only. Forecasting P2. |
| Q-A5 | Exact third-party export layouts for presets | Must be validated against real (anonymized) sample exports before shipping presets |
| Q-A6 | VTA integration contract | To be defined jointly with the VTA repository. Names in §15.3 are provisional. |
| Q-A7 | Email or calendar sync for automatic activity logging | P2. Requires provider OAuth and privacy review. |
| Q-A8 | Custom metrics per workspace | P1 (`metric_definition.scope = workspace`) with explicit aggregation type selection |
| Q-A9 | pg-boss producer-only configuration | Verify during implementation |
| Q-A10 | Chromium sandbox container requirements | Verify during 0.6 |

---

## 33. Future Architecture Roadmap

### 33.1 MVP (0.x up to first alpha)

Web and worker, PostgreSQL 18, local storage. Better Auth with workspaces and roles. Companies, contacts, clients, leads with conversion. Pipelines and board with history. CRM dashboard. Activities and tasks with reminders (SMTP optional). Search. Marketing accounts and datasets. Import pipeline with three structural adapters and user templates. Manual entry. Analytics overview with comparisons, traffic over time, traffic sources, top content, audience location. PDF reports. CSV and XLSX exports. Audit log. Health checks.

### 33.2 Next (P1)

REST API v1 and OpenAPI. Workspace API keys. **Finance OS integration** (customer upsert, draft invoice request, inbound invoice and payment webhooks, finance mirror on client pages). Custom date ranges. Weighted pipeline value. Win rate. CRM CSV import. Merge duplicates. Erase-person and per-person export. Full workspace export. 2FA. OAuth. Validated import presets. Workspace custom metrics. Workspace logo on reports.

### 33.3 Later (P2, with demonstrated need)

Viral Trend Analyzer integration. Outbound generic webhooks. Official API connectors. AI features. Email and calendar sync. S3 storage. Rollup tables and partitioning. Custom fields. Per-record privacy and teams. Multiple companies per contact. Metrics endpoint and OpenTelemetry. RLS defense in depth. Scheduled report emails.

### 33.4 Not planned

Scraping. Visitor tracking scripts. Accounting features. Microservices or Kubernetes-specific architecture. Mandatory Redis or search engine. Hosted SaaS.

---

*End of Architecture.md*
