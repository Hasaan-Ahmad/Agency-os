# Agency OS

**Self-hostable, open-source CRM and marketing analytics for freelancers, agencies, marketers and small businesses. Manage relationships, pipelines and follow-ups, and report honestly on marketing performance from your own server.**

[![CI](https://github.com/Hasaan-Ahmad/Agency-os/actions/workflows/ci.yml/badge.svg)](https://github.com/Hasaan-Ahmad/Agency-os/actions/workflows/ci.yml)
License: [Apache-2.0](./LICENSE)

---

## Project Status

> 🧪 **Status: In development, pre-alpha.**
>
> The CRM (companies, contacts, clients, leads, deals pipeline, activities, tasks) and the marketing analytics core (accounts, CSV imports with review and revert, overview, client report) work. Automated tests cover them: unit tests, integration tests against a real PostgreSQL 18, and an end-to-end Docker smoke test. Several features from the [PRD](./PRD.md) are **not built yet** (see [Core Features](#core-features)). Do not rely on it for client work until the first alpha release.

| Stage | State |
|---|---|
| Planning | ✅ Done ([Architecture.md](./Architecture.md), [PRD.md](./PRD.md)) |
| In development | ✅ Current |
| Alpha / Beta / Stable | ⏳ Not yet |

---

## Introduction

Agency OS brings two closely related jobs into one workspace:

1. **CRM and sales.** Companies, contacts, clients and leads. Deals on a drag-and-drop pipeline. Activity timelines. Tasks and follow-ups. A dashboard with precisely defined numbers.
2. **Marketing analytics.** Import your **own** marketing data (website traffic, social insights, content performance) from CSV exports or manual entry. See views, unique visitors, time on page, conversions, traffic sources, top content and audience location, compared with the previous period, and print client-ready reports.

**Who it's for:** freelancers, digital agencies, marketing consultants, and small businesses doing their own marketing.

**What it is not:** accounting software (see the sister project [Finance OS](https://github.com/Hasaan-Ahmad/Finance-os)), a website tracking script, a social media scraper, a content-research tool, or an email marketing platform. It makes **no** regulatory compliance claims.

---

## Core Features

**Legend:** ✅ implemented · 📋 planned (documented, not built yet)

### CRM
- ✅ Companies and contacts stored once: duplicate emails and domains are rejected (also by the database), possible duplicates by similar name are flagged
- ✅ Clients as a relationship with a company or with an individual contact; one client per company or contact
- ✅ Leads with sources, status and disqualification reasons, and **conversion** into contact, company and deal that reuses existing records (matching email, domain or similar name)
- ✅ **Pipeline board**: drag and drop with mouse, touch or **keyboard**, per-currency stage totals, Won and Lost (Lost asks for a reason), reopen, full stage history (append-only, enforced by the database)
- ✅ Configurable pipeline stages: rename, probability, add, reorder, delete when empty
- ✅ CRM dashboard (7, 30, 90 days, this month): new leads, open deals, pipeline value (open deals only, per currency), won deals
- ✅ Activity timelines (calls, emails, meetings, notes and custom types) linked to several records; a "next action" creates a follow-up task
- ✅ Tasks with priority, assignee, due date and time; Overdue, Today, Upcoming and Later views in the workspace time zone
- ✅ Global search (similar spelling tolerated) and CSV export of companies, contacts, leads and deals (formula injection neutralized)
- 📋 Email reminders and daily digest · merge duplicates · CRM CSV import · weighted pipeline and win rate

### Marketing analytics
- ✅ Marketing accounts (website, Instagram, Facebook, TikTok, YouTube, LinkedIn, X, newsletter, other), optionally linked to a client
- ✅ **CSV import workflow**: detect encoding and delimiter, map columns (reusable mapping templates, no per-provider hardcoding), check every row, review accepted, rejected and conflicting values, then confirm
- ✅ Corrections by re-import (old values kept as history), "keep existing" option, **revert** of any import, exact duplicate files detected
- ✅ Manual entry of values for platforms without exports
- ✅ **Honest metrics**: missing values stay missing (never 0), unique visitors are never summed across days, average time on page is weighted by views, values that only partly overlap a range are excluded and counted
- ✅ Overview: metric cards with previous-period comparison, daily trend chart, traffic sources, top content, audience location (country, region or city, only as provided), data freshness and sources
- ✅ Printable client report (use the browser's **Save as PDF**)
- 📋 Excel (XLSX) import and export · server-generated PDF reports · custom date ranges and metrics · scheduled reports

### Teams and security
- ✅ Email/password accounts (Better Auth), personal workspace per user, team workspaces
- ✅ Roles: Owner, Admin, Member, Viewer, from one central permission catalog, enforced server-side
- ✅ Invitations (48 h, single use; copyable link when email is not configured)
- ✅ Registration policy: `invite_only` (default, the first user bootstraps), `open`, `closed`
- ✅ Workspace isolation: membership checked on every request, composite foreign keys in the database, isolation test suite
- ✅ Append-only audit log (database-enforced), security headers with a CSP nonce, database-backed auth rate limits
- ✅ Health endpoints and a background worker (pg-boss) with heartbeat and daily maintenance (expired files, old import rows, sessions)
- 📋 Two-factor authentication · OAuth sign-in · full workspace export · per-person export and erasure

### Later releases (planned)
- 📋 REST API v1 (OpenAPI 3.1) with workspace API keys and signed webhooks
- 📋 Optional **Finance OS** connection: send clients as customers, request draft invoices, see invoice status on client pages
- 📋 Optional **Viral Trend Analyzer** connection for content research
- 📋 Optional AI assistance using **your own** provider credentials (off by default)

What exists and where the code differs from the design: [Architecture §0](./Architecture.md#0-implementation-status-2026-12-07).

---

## Why This Project?

- **Open source** (Apache-2.0): read, audit, modify, contribute.
- **Self-hosted**: your server, your database. No per-seat fees, no account with us, no telemetry.
- **Honest numbers**: every metric has a definition, a source and an aggregation rule ([Architecture §13.4](./Architecture.md#134-analytics-semantics-metric-observations)).
- **Reliable pipeline**: every board move is checked against the latest version on the server; conflicting edits are refused, not silently overwritten.
- **Independent**: needs only PostgreSQL and a disk; never requires Finance OS or Viral Trend Analyzer.

---

## Screenshots

> 🖼️ Screenshots will be added with the first alpha release.

---

## Technology Stack

Next.js 16 (App Router) · React 19.3 · TypeScript (strict) · Node.js 24 LTS · PostgreSQL 18 (with `pg_trgm`) · Prisma ORM 7 (with `@prisma/adapter-pg`) · Better Auth (organization plugin) · Tailwind CSS 4 · Zod 4 · dnd-kit · Recharts · pg-boss 12 · Vitest · Docker. Details: [Architecture §5](./Architecture.md#5-technology-stack).

---

## Installation

There are two ways to run Agency OS:

| | **Option 1: Docker** (recommended) | **Option 2: Native** |
|---|---|---|
| You install | Docker only | Node.js 24 + PostgreSQL 18 |
| Database | Included (PostgreSQL 18 container) | You provide it |
| Best for | Most people, home servers, VPS | Developers, existing PostgreSQL servers |

---

## Option 1: Run with Docker (recommended)

Docker runs Agency OS and its database in isolated containers, so you don't need to install Node.js or PostgreSQL yourself. Everything stays on your machine.

> ✅ This setup is tested automatically on every change: CI builds the image, starts the full stack on Linux, runs an end-to-end smoke test and checks that data survives a restart. Docker Desktop on Windows and macOS uses the same images.

### What gets started

| Container | What it does |
|---|---|
| `db` | PostgreSQL 18 database (data kept in the `pgdata` volume) |
| `migrate` | Runs once at every start: checks `.env`, creates or updates the database tables, then exits |
| `app` | The Agency OS website on port 3000 |
| `worker` | Background jobs (daily maintenance, health heartbeat) |

Uploaded import files are kept in the `appdata` volume. Volumes survive restarts and updates.

### Step 0: Install Docker

- **Windows / macOS:** install [Docker Desktop](https://docs.docker.com/desktop/) and start it (on Windows, use the WSL 2 backend).
- **Linux:** install [Docker Engine](https://docs.docker.com/engine/install/) and the Compose plugin.

Check that it works:

```bash
docker --version
docker compose version     # must print v2.x
```

Plan for about 3 GB of free disk space and 2 GB of free memory.

### Step 1: Download Agency OS

```bash
git clone https://github.com/Hasaan-Ahmad/Agency-os.git
cd Agency-os
```

No Git? Download the ZIP from the GitHub page (**Code → Download ZIP**), extract it and open a terminal in that folder.

### Step 2: Create your configuration file

Copy the example file:

```bash
# macOS / Linux / Git Bash
cp .env.example .env
```

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

Generate three random secrets. This command works on every operating system (it only needs Docker):

```bash
docker run --rm node:24-alpine node -e "const c=require('crypto');console.log('BETTER_AUTH_SECRET='+c.randomBytes(32).toString('base64'));console.log('APP_ENCRYPTION_KEY='+c.randomBytes(32).toString('base64'));console.log('POSTGRES_PASSWORD='+c.randomBytes(24).toString('hex'))"
```

It prints three lines. Open `.env` in a text editor and replace the empty lines with them (copy the whole line, including the `=` sign and any trailing `=`):

> ⚠️ **Don't type your own passwords here.** These must be long random values. A short or hand-typed value stops Agency OS from starting, and `docker compose up` tells you which line is wrong.

```ini
APP_URL=http://localhost:3000
BETTER_AUTH_SECRET=<first generated value>
APP_ENCRYPTION_KEY=<second generated value>
POSTGRES_PASSWORD=<third generated value>
```

> 🔐 Keep `.env` private and back it up somewhere safe. Never commit it or share it.
>
> `APP_URL` must be **exactly** the address you will type in the browser. Keep `http://localhost:3000` if you only use Agency OS on this computer.
>
> Already running **Finance OS** on port 3000? Set `APP_PORT=3001` and `APP_URL=http://localhost:3001` here. The two stacks don't share anything else.

### Step 3: Start Agency OS

```bash
docker compose up -d --build
```

The first start downloads and builds everything and takes a few minutes. Later starts take seconds.

Check that everything is running:

```bash
docker compose ps
```

You should see `db` **healthy**, `migrate` **exited (0)**, `app` **healthy** (it shows `health: starting` for up to a minute) and `worker` **running**. You can also open <http://localhost:3000/api/health/ready>; it should say `"status":"ok"`.

### Step 4: Create your account

1. Open **<http://localhost:3000>** and choose **Create account**.
2. The **first** account becomes the owner of this installation. After that, new people can only join through an invitation (see `REGISTRATION_MODE`).
3. Optional: in **Settings**, set your workspace **time zone** and **default currency**. "Today", task due dates and the dashboard ranges use that time zone.

That's it: you're running Agency OS. 🎉

**First steps:** add a lead or a deal from the dashboard. For analytics, go to **Marketing → Accounts**, add a website or social account, then **Imports → Import CSV** with an export from Google Analytics, Search Console, Instagram, YouTube or similar.

### Everyday commands

Run these from the `Agency-os` folder:

| Task | Command |
|---|---|
| See status | `docker compose ps` |
| Follow the logs | `docker compose logs -f app worker` |
| Stop (keeps everything) | `docker compose stop` |
| Start again | `docker compose start` |
| Remove containers (keeps your data) | `docker compose down` |
| Start after `down` | `docker compose up -d` |
| ⚠️ Delete **everything, including all data** | `docker compose down -v` |

Containers restart automatically after a reboot as long as Docker itself starts (enable "Start Docker Desktop when you sign in" on Windows/macOS).

### Updating to a new version

1. **Back up first** (see below).
2. Get the new code and rebuild:

   ```bash
   git pull
   docker compose up -d --build
   ```

The `migrate` container upgrades the database automatically before the new version starts. Read the release notes for any manual steps.

### Backups and restore

Back up **three things**: the database, your uploaded files, and your `.env` file.

**Back up** (works on Windows, macOS and Linux):

```bash
# 1. Database → agency-os-db.dump
docker compose exec -T db pg_dump -U agency_os -Fc -f /tmp/agency-os-db.dump agency_os
docker compose cp db:/tmp/agency-os-db.dump ./agency-os-db.dump

# 2. Uploaded files → agency-os-files/
docker compose cp app:/data/files ./agency-os-files

# 3. Copy your .env file somewhere safe as well
```

Store backups somewhere other than this computer and preferably encrypted. They contain your contacts and your clients' data.

**Restore** into a fresh installation (same `.env`):

```bash
docker compose up -d db                                     # start only the database
docker compose cp ./agency-os-db.dump db:/tmp/restore.dump
docker compose exec -T db pg_restore -U agency_os -d agency_os --clean --if-exists /tmp/restore.dump
docker compose up -d                                        # start everything else
docker compose cp ./agency-os-files/. app:/data/files      # put files back
```

Test a restore occasionally. A backup you have never restored is not yet a backup.

### Using it from other devices or the internet

**On your home or office network:** in `.env` set

```ini
APP_BIND=0.0.0.0
APP_URL=http://192.168.1.50:3000      # this computer's network address
```

then run `docker compose up -d`. Open exactly that `APP_URL` from other devices.

**On the internet (VPS / domain):** never expose plain `http` publicly. Keep `APP_BIND=127.0.0.1` and put a reverse proxy with HTTPS in front, for example [Caddy](https://caddyserver.com/) with this `Caddyfile`:

```
crm.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

and set `APP_URL=https://crm.example.com` in `.env`, then `docker compose up -d`. If your proxy limits upload size, allow at least 21 MB for CSV imports.

### Troubleshooting

| Problem | Fix |
|---|---|
| `Set POSTGRES_PASSWORD in .env` | `.env` is missing or `POSTGRES_PASSWORD` is empty (Step 2). |
| Port 3000 is already in use | Set `APP_PORT=3001` and `APP_URL=http://localhost:3001` in `.env`, then `docker compose up -d`. |
| Sign-in or sign-up silently fails | `APP_URL` must match the browser address exactly (including `http`/`https` and port). |
| `service "migrate" didn't complete successfully: exit 1` | Run `docker compose logs migrate`. If it says **your .env file has a problem**, it names the variable and prints a command to generate a valid value. Paste it into `.env`, then `docker compose up -d`. Otherwise the database password probably changed (see next row). |
| Changed `POSTGRES_PASSWORD` after the first start | The database keeps the password it was created with. Put the old one back, or (⚠️ deletes data) `docker compose down -v` and start fresh. |
| Readiness shows `"worker":"degraded"` | `docker compose logs worker`; then `docker compose restart worker`. |
| Browser shows "This page couldn't load … A server error occurred" | Run `docker compose logs app`. `Invalid configuration` means a value in `.env` is wrong. The log names the variable (never its value). Fix it as above, then `docker compose up -d`. |
| CSV upload fails with "too large" | The limit is `UPLOAD_MAX_BYTES` (default 20 MB). Split the export by date range. |
| Using an old PostgreSQL ≤ 17 volume | PostgreSQL 18 stores data differently; migrate with a dump and restore. |

---

## Option 2: Native installation

Requirements: **Node.js 24 LTS**, npm, and a **PostgreSQL 18** database (UTF-8) with a dedicated user. The migrations enable the `pg_trgm` extension, which is part of standard PostgreSQL packages.

```bash
git clone https://github.com/Hasaan-Ahmad/Agency-os.git
cd Agency-os
npm install                 # also runs `prisma generate`
cp .env.example .env        # set APP_URL, DATABASE_URL, BETTER_AUTH_SECRET, APP_ENCRYPTION_KEY
npx prisma migrate deploy   # create tables, constraints and triggers
npm run db:seed             # reference data (currencies, metric catalog)
npm run build
npm start                   # web app on http://localhost:3000
npm run worker              # in a second terminal: background jobs
```

Open `http://localhost:3000/sign-up`; the first account becomes the owner. Use a process manager (systemd, pm2, …) to keep `npm start` and `npm run worker` running, and a reverse proxy for HTTPS.

> npm 11 may ask you to approve install scripts for `prisma`, `@prisma/engines` and `esbuild`; they are listed under `allowScripts` in `package.json`.

---

## Configuration

All settings live in `.env` (see [`.env.example`](./.env.example)).

| Variable | Required | Purpose |
|---|---|---|
| `APP_URL` | Yes | Exact public address of the app (scheme, host, port) |
| `BETTER_AUTH_SECRET` | Yes | ≥ 32 random characters |
| `APP_ENCRYPTION_KEY` | Yes | 32 random bytes, base64 |
| `POSTGRES_PASSWORD` | Docker | Password of the bundled database (letters and digits) |
| `APP_PORT` / `APP_BIND` | Docker | Host port (default `3000`) and interface (`127.0.0.1` local only, `0.0.0.0` network) |
| `DATABASE_URL` | Native | PostgreSQL connection string (Docker sets this itself) |
| `REGISTRATION_MODE` | No | `invite_only` (default), `open`, `closed` |
| `TRUSTED_ORIGINS` | No | Extra allowed origins, comma-separated |
| `STORAGE_LOCAL_PATH` | No | File directory (Docker uses `/data/files` on a volume) |
| `UPLOAD_MAX_BYTES` | No | Largest accepted import file (default 20 MB; requests are capped at 21 MB, so larger values have no effect) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | No | Outgoing email |
| `LOG_LEVEL` | No | `info` (default), `debug`, `warn`, `error` |

The app refuses to start with missing or weak secrets and names the variable (never the value). **Without SMTP**, email verification and emailed password resets are off and invitations are shared as links.

---

## Database

- Schema changes are Prisma migrations in `prisma/migrations/`. Rules Prisma cannot express (stage kinds, append-only history and audit, one client per company, tenant-safe foreign keys, trigram search indexes) live in hand-written SQL in the `*_constraints` migration.
- Docker applies migrations automatically (`migrate` container). Natively, run `npx prisma migrate deploy` before starting a new version.
- Back up the database **and** the file directory, and keep `BETTER_AUTH_SECRET` / `APP_ENCRYPTION_KEY` safely and separately.

---

## Development

```bash
npm run db:local          # local PostgreSQL 18 via embedded binaries (dev only), port 5434
npm run dev               # Next.js dev server
npm run worker            # background worker
npm run typecheck
npm run lint
npm test                  # unit + integration tests
node scripts/smoke-test.mjs http://localhost:3000   # end-to-end check of a FRESH instance (creates a user)
```

Integration tests start a throwaway PostgreSQL 18 automatically (or use `TEST_DATABASE_URL` if set). With `db:local`, use `DATABASE_URL=postgresql://postgres:postgres@localhost:5434/agency_os`.

CI runs typecheck, lint, unit tests, integration tests (PostgreSQL 18), the production build, and the full Docker stack with the smoke test on every push and pull request.

---

## Data and Privacy

Your data lives only in your PostgreSQL database and file directory (with Docker: the `pgdata` and `appdata` volumes). Agency OS sends **no telemetry**. Outbound connections happen only for SMTP if you configure it. Uploaded import files are deleted after 90 days, and the per-row import detail 30 days after an import is finished (the imported values stay). Logs contain IDs and counts, never contact details, metric values or secrets.

---

## Security

Please report vulnerabilities **privately** via [GitHub private vulnerability reporting](https://github.com/Hasaan-Ahmad/Agency-os/security/advisories/new), not public issues. Threat model: [Architecture §22](./Architecture.md#22-security-architecture-and-threat-model).

Hosting checklist: use HTTPS for anything beyond your own computer, keep `.env` private, keep the database port closed (the Docker setup never publishes it), update regularly, and encrypt backups.

---

## Contributing

Issues and pull requests are welcome at [github.com/Hasaan-Ahmad/Agency-os](https://github.com/Hasaan-Ahmad/Agency-os). Reference requirement IDs (e.g. `DEAL-002`) in pull requests, keep money and metric values as decimal strings / `Decimal` (never JavaScript numbers), authorize every action on the server, and add tests. Tenant-scoped features must be covered by isolation tests. Changes to the invariants in [Architecture §13](./Architecture.md#13-domain-rules-and-invariants) need an ADR. Never attach real client data or analytics exports to issues.

---

## Roadmap

No dates promised ([PRD §18](./PRD.md#18-release-roadmap)).

| Release | Theme | State |
|---|---|---|
| 0.1 Foundation | Accounts, workspaces, roles, invitations, audit, health, Docker | ✅ done |
| 0.2 CRM core | Companies, contacts, clients, leads and conversion, search | ✅ done (merge pending) |
| 0.3 Pipeline | Board, deal lifecycle, history, CRM dashboard | ✅ done |
| 0.4 Follow-through | Activities ✅ · tasks ✅ · email reminders 📋 | in progress |
| 0.5 Analytics | CSV imports, accounts, overview, traffic, sources, content, audience | ✅ done (XLSX pending) |
| 0.6 Reports | Printable report ✅ · server PDF 📋 · Excel export 📋: **first alpha** | in progress |
| 0.7+ | REST API, Finance OS integration, CRM import, merge, full export, 2FA, optional AI | planned |

---

## License

Licensed under the [Apache License 2.0](./LICENSE).

## Ecosystem

Part of an independent open-source ecosystem with [**Finance OS**](https://github.com/Hasaan-Ahmad/Finance-os) (invoicing and expenses) and **Viral Trend Analyzer** (content research). Each product installs and runs on its own; connecting them is optional.
