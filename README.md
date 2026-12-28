# OWASP Mini CTF Platform

An open-source, self-hostable Capture The Flag (CTF) competition platform originally built by **OWASP PCCOE**. It provides a dark-themed player portal, a full administrative console, real-time scoreboards, layered API security, and Supabase-backed persistence.

---

## Table of Contents

- [Features](#features)
- [Screenshots & Demo](#screenshots--demo)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Directory Structure](#project-directory-structure)
- [Prerequisites](#prerequisites)
- [Installation & Local Development Setup](#installation--local-development-setup)
- [Environment Variable Configuration](#environment-variable-configuration)
- [Supabase Setup (Database, Migrations, Storage & RLS)](#supabase-setup-database-migrations-storage--rls)
- [Resend (and Mailjet) Email Configuration](#resend-and-mailjet-email-configuration)
- [Creating the First Admin & Enabling 2FA](#creating-the-first-admin--enabling-2fa)
- [Startup, Build & Testing Commands](#startup-build--testing-commands)
- [How to Create and Manage CTF Challenges](#how-to-create-and-manage-ctf-challenges)
- [How Flag Verification Works](#how-flag-verification-works)
- [Utility Scripts & Load Testing](#utility-scripts--load-testing)
- [API Documentation](#api-documentation)
- [Deployment Instructions](#deployment-instructions)
- [Troubleshooting](#troubleshooting)
- [Contributing & Code of Conduct](#contributing--code-of-conduct)
- [Security](#security)
- [License & Third-Party Notices](#license--third-party-notices)
- [Maintainers & Contact](#maintainers--contact)

---

## Features

### Player Portal
- Event-scoped authentication using registered email and access code.
- Single active session per player per event, with explicit force-login support to switch devices.
- Challenge browser with category filtering, search, difficulty badges, and clickable URLs in descriptions.
- Server-side flag verification (default input placeholder: `OWASP{}`) with attempt limits and instant feedback.
- Live scoreboard backed by Supabase Realtime, honoring event freeze (`scoreboard_frozen_at`) and visibility toggles.
- Live announcements feed, challenge reactions (`like` / `dislike`), and player support ticket system.

### Admin Console
- Dashboard overview with event/challenge/ticket metrics and recent audit log activity.
- Event lifecycle management (`draft`, `active`, `paused`, `closed`), scoreboard freeze, and scoreboard visibility toggle.
- Challenge and category manager with solve counts and per-challenge solver lists.
- Player management with **bulk CSV import** (skips existing players by default), single-player invites, bulk access-code generation, per-player code regeneration, session reset, revoke/restore, and formula-injection-safe CSV export.
- Dedicated **Admin Scoreboard** (`/admin/scoreboard`) with event selector, top-3 podium, live search, and CSV export (bypasses freeze/visibility for organizers).
- Broadcast announcements manager, support ticket inbox (with optional email notifications on reply), and searchable admin audit log viewer.
- Optional **TOTP 2FA** (API-supported via `otplib` + QR code setup) and **Argon2id** password hashing for admin accounts.

---

## Screenshots & Demo

No screenshots are checked into this repository yet. To add them in your fork, place images under `docs/screenshots/` and embed them here.

Planned views to capture:
- Landing page (`/`)
- Player dashboard (`/dashboard`) and challenge grid (`/challenges`)
- Live scoreboard (`/scoreboard`)
- Admin console (`/admin`, `/admin/challenges`, `/admin/players`, `/admin/scoreboard`)

---

## Technology Stack

| Layer | Technologies |
|-------|-------------|
| **Frontend** | React 19, TypeScript, Vite 6, React Router v7, Zustand v5, Axios, `lucide-react`, `react-hot-toast`, `date-fns`, `gsap`, `@supabase/supabase-js` |
| **Backend** | Node.js 20+, Express 4, TypeScript, Zod, Argon2 (`argon2`), Helmet, CORS, `express-rate-limit`, `csv-parse`, `otplib`, `qrcode`, Resend, Mailjet, `@supabase/supabase-js`, `ws` |
| **Database & Platform** | Supabase (PostgreSQL, Row Level Security, Storage, Realtime) |
| **Testing & Tooling** | Vitest (backend unit tests), GitHub Actions CI, Python 3.8+ (`requests`) for load benchmarking |
| **Deployment** | Vercel (frontend SPA), Render or any Node.js 20+ host (backend API) |

---

## System Architecture

```mermaid
flowchart LR
  Browser["Browser (React 19 + Vite SPA)"]
  API["Backend API (Node.js 20 + Express + TS)"]
  DB["Supabase Postgres (RLS enabled)"]
  Storage["Supabase Storage (private: challenge-files)"]
  RT["Supabase Realtime (scoreboard_cache, announcements)"]
  Email["Resend / Mailjet API"]

  Browser -->|"HTTPS REST + Bearer Token"| API
  Browser -->|"WSS (anon key, read-only)"| RT
  API -->|"Service Role Key (server-only)"| DB
  API -->|"5-min Signed URLs"| Storage
  API -->|"Invites & Ticket Replies"| Email
  DB -->|"postgres_changes"| RT
```

- **Frontend** never touches `challenge_flags`, sessions, or the Supabase service-role key. It uses `VITE_SUPABASE_ANON_KEY` strictly for read-only Realtime subscriptions.
- **Backend** mediates all authentication, flag checking, player management, scoreboard updates, and signed download URL generation using `SUPABASE_SERVICE_ROLE_KEY`.

---

## Project Directory Structure

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/         # YAML bug report & feature request forms + config
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── workflows/ci.yml        # GitHub Actions CI (backend test/build, frontend typecheck/build)
├── backend/
│   ├── scripts/                # CLI setup, password reset, progress reset & seed scripts
│   │   ├── create_admin.ts
│   │   ├── create_player.ts
│   │   ├── reset_admin_password.ts
│   │   ├── reset_player_progress.ts
│   │   ├── seed_benchmark_users.ts
│   │   ├── seed_challenges.ts
│   │   └── seed_scoreboard.ts
│   ├── src/
│   │   ├── index.ts            # Express app bootstrap, Helmet, CORS, routes, health check
│   │   ├── lib/                # Supabase client, crypto helpers & unit tests
│   │   ├── middleware/         # Player auth (+ tests) + cache, admin auth + audit log, rate limiters
│   │   ├── routes/             # auth, adminAuth, admin, player, submissions
│   │   └── services/           # emailService (+ tests), flagChecker (+ tests), scoreboardCache
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── public/owasp-wasp.png   # Public logo & favicon
│   ├── src/
│   │   ├── components/         # Admin sidebar, player navbar/modal, error boundary, linkifier
│   │   ├── lib/                # Axios clients, CSV escape helper, date helper, Supabase client
│   │   ├── pages/              # Landing, player pages, and admin pages
│   │   ├── store/              # Zustand authStore & cursorStore
│   │   ├── App.tsx             # Routes & route guards
│   │   └── main.tsx
│   ├── .env.example
│   ├── package.json
│   ├── tsconfig.json
│   ├── vercel.json             # Security/CSP headers & SPA rewrite for subdirectory deploys
│   └── vite.config.ts
├── supabase/
│   └── migrations/             # Ordered SQL migrations (001 through 007)
├── benchmark/                  # Python 100-VU load-testing suite + requirements.txt
├── .editorconfig
├── .env.example                # Guide pointing to backend/ and frontend/ templates
├── .gitattributes
├── .gitignore
├── CHANGELOG.md
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── LICENSE                     # Apache License 2.0
├── SECURITY.md
└── vercel.json                 # Security/CSP headers & SPA rewrite for root monorepo deploys
```

---

## Prerequisites

- **Node.js 20+** and **npm**
- A **Supabase** project (URL, anon key, and service-role key)
- *(Optional)* A **Resend** or **Mailjet** account with a verified sender domain for invite and ticket-reply emails
- *(Optional)* **Python 3.8+** if running the load-testing benchmark suite

---

## Installation & Local Development Setup

### 1. Clone the repository

```bash
git clone https://github.com/owasppccoe/CTF-PLATFORM.git
cd CTF-PLATFORM
```

### 2. Configure Supabase

Complete the steps in [Supabase Setup](#supabase-setup-database-migrations-storage--rls) below before starting the backend.

### 3. Install & configure the backend

```bash
cd backend
npm install
cp .env.example .env
# Edit backend/.env with your Supabase URL, service-role key, and local origins
```

### 4. Install & configure the frontend

```bash
cd ../frontend
npm install
cp .env.example .env
# Edit frontend/.env with your Supabase URL, anon key, and http://localhost:3000
```

> **Windows PowerShell:** Use `Copy-Item .env.example .env` instead of `cp`.

### 5. Start both services

In two separate terminals:

```bash
# Terminal 1 — Backend API (http://localhost:3000)
cd backend
npm run dev

# Terminal 2 — Frontend UI (http://localhost:5173)
cd frontend
npm run dev
```

Verify the backend is running by visiting `http://localhost:3000/health` (expected JSON: `{"status":"ok","timestamp":"..."}`).

---

## Environment Variable Configuration

Environment variables are intentionally separated between `backend/.env` and `frontend/.env`. See the root `.env.example`, `backend/.env.example`, and `frontend/.env.example`.

### Backend (`backend/.env`)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `SUPABASE_URL` | **Yes** | — | Supabase project URL (`https://<ref>.supabase.co`). Server exits on startup in `production` if missing. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** | — | Supabase **service role** key. Server-only — never expose to the browser. |
| `ALLOWED_ORIGIN` | **Yes (prod)** | — | Comma-separated exact frontend origin(s), no trailing slash. `http://localhost:*` and `http://127.0.0.1:*` are allowed when `NODE_ENV !== 'production'`. |
| `FRONTEND_URL` | Recommended | First `ALLOWED_ORIGIN` or `http://localhost:5173` | Base frontend URL used in invite and ticket-reply email links. |
| `APP_NAME` | No | `Mini CTF Platform` | Display name used in emails and TOTP authenticator labels. |
| `PORT` | No | `3000` | Port for the Express server. |
| `NODE_ENV` | No | `development` | `development` or `production`. |
| `EMAIL_PROVIDER` | No | `resend` | `resend` or `mailjet`. |
| `RESEND_API_KEY` | If Resend enabled | — | Resend API key. |
| `MJ_APIKEY_PUBLIC` | If Mailjet enabled | — | Mailjet public API key. |
| `MJ_APIKEY_PRIVATE` | If Mailjet enabled | — | Mailjet private API key. |
| `EMAIL_FROM` | Recommended if emailing | `noreply@example.com` | Verified sender email address. |
| `ADMIN_BOOTSTRAP_SECRET` | **Yes (prod bootstrap)** | — | Required in `production` to call `POST /api/admin/auth/create`. |
| `SESSION_TTL_DAYS` | No | `7` | Player session lifetime in days. |
| `ADMIN_SESSION_TTL_HOURS` | No | `4` | Admin session lifetime in hours. |
| `DISABLE_RATE_LIMIT` | No | `false` | Set `true` only during automated/load testing. Never enable in production. |
| `GLOBAL_RATE_LIMIT_MAX` | No | `300` | Global requests per minute per IP. |
| `LOGIN_IP_RATE_LIMIT_MAX` | No | `120` | Failed player login attempts per 5 min per IP. |
| `LOGIN_EMAIL_RATE_LIMIT_MAX` | No | `30` | Failed player login attempts per 5 min per email. |
| `ADMIN_LOGIN_RATE_LIMIT_MAX` | No | `30` | Failed admin login attempts per 10 min per IP. |

### Frontend (`frontend/.env`)

| Variable | Required | Description |
|----------|----------|-------------|
| `VITE_SUPABASE_URL` | **Yes** | Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | **Yes** | Supabase **anon** (public) key — used only for Realtime read subscriptions. |
| `VITE_API_BASE_URL` | **Yes** | Base URL of the Express backend (e.g., `http://localhost:3000` or your Render URL). |

> **Security invariant:** Never place `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, Mailjet keys, or `ADMIN_BOOTSTRAP_SECRET` in `frontend/.env` or any variable prefixed with `VITE_`.

---

## Supabase Setup (Database, Migrations, Storage & RLS)

### 1. Create a Supabase Project

Create a new project in the [Supabase Dashboard](https://supabase.com/dashboard). Copy:
- **Project URL** (`SUPABASE_URL` & `VITE_SUPABASE_URL`)
- **anon public key** (`VITE_SUPABASE_ANON_KEY`)
- **service_role secret key** (`SUPABASE_SERVICE_ROLE_KEY`)

### 2. Run Database Migrations

Open **SQL Editor** in Supabase and run the files in `supabase/migrations/` **strictly in order**:

1. `supabase/migrations/001_core_schema.sql` — Core tables (`players`, `admins`, `events`, `event_players`, `sessions`, `admin_sessions`, `categories`, `challenges`, `challenge_flags`, `challenge_files`, `challenge_reactions`, `submissions`, `scoreboard_cache`, `announcements`, `support_tickets`, `ticket_replies`, `admin_audit_log`, `suspicious_flags`, `login_attempts`).
2. `supabase/migrations/002_rls_policies.sql` — Enables RLS on all tables, revokes `anon` grants on sensitive tables, creates `events_public` & `challenges_public` views, and enables Realtime publications for `scoreboard_cache` and `announcements`.
3. `supabase/migrations/003_indexes.sql` — Core performance indexes.
4. `supabase/migrations/004_event_paused_status.sql` — Adds `paused` event status.
5. `supabase/migrations/005_fix_code_storage.sql` — Adds `event_players.access_code_plain` and `sessions.expires_at`.
6. `supabase/migrations/006_perf_indexes.sql` — Additional composite performance indexes.
7. `supabase/migrations/007_security_hardening.sql` — Restricts `challenges_public` to `active`/`closed` events, enforces `scoreboard_frozen_at` in `scoreboard_cache` RLS, revokes `anon` access to `challenge_reactions` and remaining server-only tables, and creates unique partial index `idx_submissions_unique_solve`.

> If applying `007_security_hardening.sql` to an **existing** database, run the duplicate-solve check query noted at the top of the file first.

### 3. Configure Storage Bucket

1. Go to **Supabase → Storage**.
2. Click **New bucket**.
3. Name it exactly `challenge-files`.
4. Leave **Public bucket** **OFF** (must remain **private**). Downloads are served exclusively through 5-minute signed URLs generated by `GET /api/challenges/:id/file/:file_id`.

### 4. Supabase RLS & Realtime Overview

- Row Level Security is enabled on every table in `public`.
- Sensitive tables (`challenge_flags`, `event_players`, `sessions`, `admin_sessions`, `submissions`, `login_attempts`, `admin_audit_log`, `suspicious_flags`, `admins`, `players`, `events`, `challenges`, `challenge_files`, `support_tickets`, `ticket_replies`, `challenge_reactions`) have direct `anon` privileges revoked.
- `public.events_public` exposes safe columns for `active`/`closed` events.
- `public.challenges_public` exposes visible challenges (excluding `challenge_flags` and `storage_path`) **only** for `active`/`closed` events.
- `scoreboard_cache` RLS allows `anon` reads only when `scoreboard_visible = true`, event is `active`/`closed`, and `updated_at <= scoreboard_frozen_at` (when frozen).
- Realtime publications are enabled on `scoreboard_cache` and `announcements`.

---

## Resend (and Mailjet) Email Configuration

Email sending is optional; if no provider key is configured, inviting players and replying to support tickets still succeed and skip email delivery gracefully.

### Using Resend (Default)
1. Create an account at [resend.com](https://resend.com) and verify a sender domain.
2. Create an API key.
3. Set in `backend/.env`:
   ```env
   EMAIL_PROVIDER=resend
   RESEND_API_KEY=re_your_api_key_here
   EMAIL_FROM=noreply@yourdomain.com
   FRONTEND_URL=https://your-frontend-domain.com
   ```

### Using Mailjet (Alternative)
Set in `backend/.env`:
```env
EMAIL_PROVIDER=mailjet
MJ_APIKEY_PUBLIC=your_mailjet_public_key
MJ_APIKEY_PRIVATE=your_mailjet_private_key
EMAIL_FROM=noreply@yourdomain.com
FRONTEND_URL=https://your-frontend-domain.com
```

All email templates escape user-controlled HTML content, validate `http:`/`https:` link schemes, and strip CRLF characters from subject headers.

---

## Creating the First Admin & Enabling 2FA

### Option A — CLI Script (Recommended)

**Bash / macOS / Linux:**
```bash
cd backend
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD="your-strong-password-12chars+" npx tsx scripts/create_admin.ts
```

**Windows PowerShell:**
```powershell
cd backend
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="your-strong-password-12chars+"
npx tsx scripts/create_admin.ts
```

### Option B — Bootstrap API Endpoint

Only works when **zero** admins exist. In `production`, `ADMIN_BOOTSTRAP_SECRET` **must** be set:

```bash
curl -X POST http://localhost:3000/api/admin/auth/create \
  -H "Content-Type: application/json" \
  -H "x-admin-bootstrap-secret: <your-ADMIN_BOOTSTRAP_SECRET>" \
  -d '{"email": "admin@example.com", "password": "your-strong-password-12chars+"}'
```

### Optional: Enable TOTP 2FA for an Admin Account

> Note: 2FA setup is currently API-driven (there is no dedicated 2FA settings page in the Admin Console yet). Once enabled, `/admin/login` automatically prompts for the 6-digit authenticator code.

1. Log in to obtain an admin token:
   ```bash
   curl -X POST http://localhost:3000/api/admin/auth/login \
     -H "Content-Type: application/json" \
     -d '{"email": "admin@example.com", "password": "your-strong-password-12chars+"}'
   ```
2. Generate a TOTP secret & QR code data URL:
   ```bash
   curl -X POST http://localhost:3000/api/admin/auth/setup-totp \
     -H "Authorization: Bearer <admin-token>"
   ```
   Scan `qrCodeUrl` (or enter `secret`) in Google Authenticator / Authy / Bitwarden.
3. Verify and activate 2FA:
   ```bash
   curl -X POST http://localhost:3000/api/admin/auth/verify-totp \
     -H "Authorization: Bearer <admin-token>" \
     -H "Content-Type: application/json" \
     -d '{"code": "123456"}'
   ```

---

## Startup, Build & Testing Commands

### Backend (`cd backend`)

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev API server with hot reload (`tsx watch src/index.ts`) |
| `npm run build` | Compile TypeScript (`tsc`) to `dist/` |
| `npm start` | Start compiled production server (`node dist/index.js`) |
| `npm test` | Run Vitest unit & mocked workflow tests (`crypto`, `emailService`, `flagChecker`, `auth`) |
| `npm run seed:benchmark` | Seed 100 benchmark users and export `benchmark/users.json` |
| `npm run reset:progress -- <email>` | Reset one player's submissions, scoreboard entry, and reactions |

### Frontend (`cd frontend`)

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Vite dev server on `http://localhost:5173` |
| `npm run typecheck` | Strict TypeScript check (`tsc --noEmit`) with unused locals/params checks |
| `npm run build` | Typecheck and build production bundle to `frontend/dist/` |
| `npm run preview` | Preview the production build locally |

---

## How to Create and Manage CTF Challenges

1. Log in at `/admin/login`.
2. Go to **Events** (`/admin/events`), create an event (`draft`), and set its start/end times (`end_time` must be after `start_time`).
3. Go to **Challenges** (`/admin/challenges`), select your event, and create categories (e.g., Web, Crypto, Forensics, Pwn, Reverse Engineering).
4. Click to create a challenge:
   - Set **title**, **description** (plain `http://`/`https://` URLs are automatically rendered as clickable external links), **points** (positive integer), **difficulty** (`easy`/`medium`/`hard`), **max_attempts** (blank = unlimited), **visible**, and **flag**.
   - Optionally supply `flag_format_regex` (max 200 chars, validated syntax).
   - Flags are stored **only** as SHA-256 hashes in `challenge_flags` — plaintext flags are never stored or returned to clients.
5. Enroll players in **Players** (`/admin/players`):
   - Add individually, or click **Import CSV** with `email,name` headers:
     ```csv
     email,name
     alice@example.com,Team Alpha
     bob@example.com,Team Beta
     ```
   - Already-enrolled players are skipped by default on CSV re-import (`skip_existing: true`) so active codes are not overwritten.
   - Use **Generate Missing Codes** or the key icon on a row to generate/regenerate codes, and **Export CSV** to download credentials safely.
6. Set the event status to **`active`** in **Events** (`/admin/events`). Use **`paused`** to temporarily freeze submissions, or **`closed`** to end the event.

> **Challenge file attachments:** Signed-URL downloads (`GET /api/challenges/:id/file/:file_id`) are implemented, while an admin file-upload UI has not been built yet. Upload binary attachments to the private `challenge-files` bucket in Supabase Storage and insert the corresponding metadata row in `challenge_files` (`file_type`, `storage_path`, `label`), or link external resources directly inside the challenge description.

---

## How Flag Verification Works

When a player submits a flag to `POST /api/submissions`:

1. `requirePlayerAuth` validates the player's Bearer token (SHA-256 hashed in `sessions` with bounded 60s in-memory cache and expiry check).
2. `requireActiveEvent` confirms the event's status is strictly `active`.
3. Layered rate limiters run: `submissionGlobalLimiter` (20 per 10 min per player) and `submissionPerChallengeLimiter` (1 per 5 sec per player + challenge).
4. Zod validates `challenge_id` (UUID) and `value` (`1..512` chars).
5. The backend verifies the challenge belongs to the player's event and is `visible`, fetching `challenge_flags.flag_hash` server-side.
6. `checkFlag()` checks prior submissions:
   - If already solved → returns **`409 Conflict`**.
   - If `max_attempts` reached → returns **`403 Forbidden`**.
7. Input is normalized with `normalizeFlag()` (trims leading/trailing whitespace; case-sensitive), hashed with **SHA-256**, and compared against `flag_hash` via `crypto.timingSafeEqual`.
8. Every attempt (correct or wrong) is logged in `submissions`. A partial unique index (`idx_submissions_unique_solve`) prevents concurrent duplicate winning rows (`23505` maps to `409 Conflict`).
9. On a correct solve, `refreshScoreboardForPlayer()` recalculates total points, solve count, and `last_correct_at` in `scoreboard_cache`, which Supabase Realtime pushes to connected scoreboards.

---

## Utility Scripts & Load Testing

Run CLI helpers from `backend/`:

| Command | Purpose |
|---------|---------|
| `ADMIN_EMAIL=... ADMIN_PASSWORD=... npx tsx scripts/create_admin.ts` | Create an admin account (password ≥ 12 chars) |
| `ADMIN_EMAIL=... ADMIN_PASSWORD=... npx tsx scripts/reset_admin_password.ts` | Reset an admin password (or create if missing) |
| `npx tsx scripts/create_player.ts` | Create a local test player and event enrollment |
| `npx tsx scripts/seed_challenges.ts` | Seed sample challenges across 5 CTF categories |
| `npx tsx scripts/seed_scoreboard.ts` | Seed sample players and scoreboard entries |
| `npm run seed:benchmark` | Seed 100 benchmark users and write `benchmark/users.json` |
| `npm run reset:progress -- <player-email>` | Reset one player's submissions, score, and reactions |

For load testing (up to 100 concurrent virtual users), install `benchmark/requirements.txt` and follow [benchmark/README.md](./benchmark/README.md).

---

## API Documentation

### Health
```text
GET /health
GET /api/health
```

### Player Auth & Gameplay
```text
GET  /api/auth/events                  Active public events for login dropdown
POST /api/auth/login                   Login (email, code, event_id); 409 on active session conflict
POST /api/auth/login/force             Force-login (revokes prior session, invalidates cache)
POST /api/auth/logout                  Revoke current player session

GET  /api/me                           Current authenticated player profile
GET  /api/event-status                 Current player event status & window
GET  /api/dashboard                    Composite profile, event, challenges, announcements & scoreboard
GET  /api/challenges                   Visible challenges (+ ?summary=true) with solve state
GET  /api/challenges/:id/file/:file_id 5-min signed Storage URL or validated http(s) external URL
POST /api/submissions                  Submit a flag (409 if already solved, 403 if attempts exhausted)
POST /api/challenge-reactions          Upsert like/dislike reaction on a visible challenge
GET  /api/scoreboard[/:event_id]       Player event scoreboard (respects freeze & visibility; scoped to req.eventId)
GET  /api/announcements[/:event_id]    Event announcements (scoped to req.eventId)
GET  /api/support/tickets              Player's own tickets for current event
POST /api/support/tickets              Create a ticket in current event (5/hr rate limit)
POST /api/support/tickets/:id/reply    Reply to own open ticket
```

### Admin Auth & Management
```text
POST /api/admin/auth/create            Bootstrap first admin (requires ADMIN_BOOTSTRAP_SECRET in prod)
POST /api/admin/auth/login             Admin login (Argon2id + optional TOTP)
POST /api/admin/auth/logout            Revoke current admin session
POST /api/admin/auth/setup-totp        Generate TOTP secret & QR code (Bearer admin token)
POST /api/admin/auth/verify-totp       Verify 6-digit `code` and enable 2FA (Bearer admin token)
POST /api/admin/auth/disable-totp      Disable 2FA (requires `password`)
POST /api/admin/auth/invite            Create an additional admin account

GET    /api/admin/events               List all events
POST   /api/admin/events               Create event (`draft`)
PATCH  /api/admin/events/:id           Update event status, freeze, visibility, or schedule
GET    /api/admin/stats                Aggregated counts (events, active_events, challenges, open_tickets)

GET    /api/admin/categories           List categories (optional ?event_id=)
POST   /api/admin/categories           Create category

GET    /api/admin/challenges           List challenges with solve counts (optional ?event_id=)
GET    /api/admin/challenges/:id/solves List solvers for a challenge
POST   /api/admin/challenges           Create challenge & hashed flag
PATCH  /api/admin/challenges/:id       Update challenge and/or flag
DELETE /api/admin/challenges/:id       Delete challenge

POST   /api/admin/players/import       Bulk CSV import (max 1000 rows, skip_existing default true)
POST   /api/admin/players/invite       Single-player invite
GET    /api/admin/events/:event_id/players          List enrolled players & status
POST   /api/admin/events/:event_id/players/generate-codes  Bulk generate missing codes (or { force_all: true })
POST   /api/admin/players/:event_player_id/regenerate-code Regenerate one player's code
POST   /api/admin/players/:event_player_id/revoke          Revoke event access & session
POST   /api/admin/players/:event_player_id/restore         Restore event access
POST   /api/admin/players/:event_player_id/reset-session   Clear active session

GET    /api/admin/scoreboard/:event_id Admin scoreboard (bypasses freeze/visibility)

GET    /api/admin/announcements/:event_id  List announcements for event
POST   /api/admin/announcements            Create/broadcast announcement
PATCH  /api/admin/announcements/:id        Update announcement
DELETE /api/admin/announcements/:id        Delete announcement

GET    /api/admin/support/tickets          List tickets (?event_id=, ?status=, ?limit=, ?offset=)
PATCH  /api/admin/support/tickets/:id      Update ticket status (`open` | `in_progress` | `closed`)
POST   /api/admin/support/tickets/:id/reply Reply to ticket (triggers optional email)

GET    /api/admin/audit                Paginated admin audit log (?admin_id=, ?action=, ?limit=, ?offset=)
```

### Frontend Routes

| Route | Access | Description |
|-------|--------|-------------|
| `/` | Public | Landing page |
| `/login?event=<uuid>` | Public | Player login |
| `/dashboard` | Player | Player dashboard |
| `/challenges` | Player | Challenge browser & submission modal |
| `/scoreboard` | Player | Live scoreboard |
| `/support` | Player | Support tickets |
| `/admin/login` | Public | Admin login |
| `/admin` | Admin | Dashboard overview |
| `/admin/events` | Admin | Event management |
| `/admin/challenges` | Admin | Challenges & categories |
| `/admin/players` | Admin | Player roster, CSV import & codes |
| `/admin/announcements` | Admin | Broadcast announcements |
| `/admin/scoreboard` | Admin | Admin scoreboard & CSV export |
| `/admin/support` | Admin | Support ticket inbox |
| `/admin/audit` | Admin | Audit log viewer |

---

## Deployment Instructions

### Frontend (Vercel)
Root `vercel.json` is preconfigured for monorepo deploys (and `frontend/vercel.json` mirrors the same security/CSP headers and SPA rewrites if deploying with Root Directory set to `frontend`).

1. Import the repository into Vercel.
2. Set environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE_URL`.
3. Deploy.

### Backend (Render or any Node.js 20+ host)
1. Create a Web Service with Root Directory `backend`. (Use an always-on instance during live events so the API does not sleep.)
2. Build command: `npm ci && npm run build`
3. Start command: `npm start`
4. Set required environment variables from `backend/.env.example`: `NODE_ENV=production`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_ORIGIN`, `FRONTEND_URL`, and optional email / `ADMIN_BOOTSTRAP_SECRET` settings.

---

## Troubleshooting

| Symptom | Likely Cause & Fix |
|---------|--------------------|
| Backend exits immediately with `[FATAL] SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing...` | Required env vars are missing/placeholder while `NODE_ENV=production`. Set real values in `backend/.env` or your host environment. |
| Browser shows `CORS` / `Origin not allowed by CORS` (`403`) | `ALLOWED_ORIGIN` does not exactly match your frontend origin (check scheme `https://`, subdomain, and remove any trailing `/`). |
| `409 session_conflict` on player login | Player already has an active session on another device. Use **Force Login** on the login page or ask an admin to click **Reset Session** in `/admin/players`. |
| Invite email link points to the wrong domain | Set `FRONTEND_URL` in `backend/.env` to your deployed frontend URL (no trailing slash). |
| Scoreboard or announcements do not update in real time | Confirm migrations `002_rls_policies.sql` and `007_security_hardening.sql` ran, `VITE_SUPABASE_ANON_KEY` is valid, and Realtime is enabled for `scoreboard_cache` and `announcements`. |
| `POST /api/admin/auth/create` returns `403` | Either an admin already exists, or `ADMIN_BOOTSTRAP_SECRET` is missing/mismatched in `production`. Use `backend/scripts/create_admin.ts` instead. |
| `429 Too many requests` during load testing | Rate limiters are active by default. Set `DISABLE_RATE_LIMIT=true` only in isolated test environments. |
| Recursive path errors on Windows inside `backend/node_modules` | Delete `backend/node_modules` and reinstall cleanly with `npm ci`. |

---

## Contributing & Code of Conduct

Contributions are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [Code of Conduct](./CODE_OF_CONDUCT.md) before submitting a pull request.

---

## Security

Please report security vulnerabilities **privately** using GitHub Security Advisories as described in [SECURITY.md](./SECURITY.md). Do not open public issues for security bugs.

---

## License & Third-Party Notices

- **Project license:** Licensed under the [Apache License, Version 2.0](./LICENSE) — Copyright 2026 OWASP PCCOE.
- **Third-party runtime dependencies:** Mostly `MIT`, `ISC`, `BSD-2-Clause`, and `Apache-2.0`. Note that `gsap` uses the [GreenSock Standard "no charge" license](https://gsap.com/standard-license) (free for most web apps, with restrictions on competing animation tools).
- **Fonts & Branding:** Google Fonts (`Chakra Petch`, `JetBrains Mono`, `Share Tech Mono`) are SIL Open Font License. The `frontend/public/owasp-wasp.png` emblem is associated with OWASP — forks for non-OWASP events should replace the logo and update branding in `frontend/index.html`, `frontend/src/pages/landing/LandingPage.tsx`, and `frontend/src/pages/player/LoginPage.tsx`.

---

## Maintainers & Contact

For bug reports, feature requests, and general discussion, please use the repository's **GitHub Issues** (using the YAML forms in `.github/ISSUE_TEMPLATE/`). For security vulnerabilities, use **GitHub Security Advisories** (see [SECURITY.md](./SECURITY.md)).
