<div align="center">

<img src="frontend/public/owasp-wasp.png" alt="OWASP Mini CTF Platform Logo" width="88" height="88" />

# OWASP Mini CTF Platform

**An open-source, self-hostable Capture The Flag (CTF) competition platform built for speed, security, and effortless event hosting.**

Originally built and open-sourced by **OWASP PCCOE**.

[![CI](https://github.com/owasppccoe/CTF-PLATFORM/actions/workflows/ci.yml/badge.svg)](https://github.com/owasppccoe/CTF-PLATFORM/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)
[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%7C%20Storage%20%7C%20Realtime-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)

[Features](#-features) ·
[Architecture](#-architecture) ·
[Quick Start](#-quick-start) ·
[Admin Guide](#-creating-and-managing-ctf-challenges) ·
[API Reference](#-api-reference) ·
[Deployment](#-deployment) ·
[Security](#-security)

</div>

---

## Why OWASP Mini CTF Platform?

Running a club, university, or workshop CTF shouldn't require wrestling with heavy infrastructure or risking leaked flags. **OWASP Mini CTF Platform** pairs a sleek, responsive **React 19 + Vite** interface with a hardened **Node.js + Express + TypeScript** API and **Supabase** (PostgreSQL + RLS + private Storage + Realtime) — deployable in minutes on **Vercel** and **Render**.

- **Zero exposed flags** — Flags are stored strictly as SHA-256 hashes and verified server-side with `crypto.timingSafeEqual`.
- **Real-time by default** — Live scoreboards and announcements stream straight to players via Supabase Realtime.
- **Built for real campus & community events** — Bulk CSV imports, single-session enforcement with force-login, scoreboard freeze, event pausing, and formula-safe CSV exports.
- **Security-first architecture** — Custom session auth, Argon2id admin passwords, optional TOTP 2FA, strict CORS allowlist, CSP headers, layered rate limiting, and defense-in-depth RLS policies.

---

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

### 🎮 Player Portal
- **Event-scoped login** with email & personal access code
- **Single active session** per player per event (with explicit force-login to switch devices)
- **Challenge browser** with category filters, search, difficulty badges, and auto-linkified URLs
- **Instant flag verification** (`OWASP{}` placeholder) with optional attempt limits
- **Live scoreboard** with automatic Realtime updates, freeze support, and visibility toggles
- **Announcements feed**, challenge reactions (`like` / `dislike`), and **support tickets**
- **Custom cursor modes** (`Normal`, `Box`, `Cyber`)

</td>
<td width="50%" valign="top">

### 🛡️ Admin Console
- **Operations dashboard** with live event, challenge, ticket & audit metrics
- **Event lifecycle controls** (`draft` → `active` → `paused` → `closed`), freeze & visibility toggles
- **Challenge & category CRUD** with solve counts and per-challenge solver lists
- **Player management** with bulk CSV import (`skip_existing` default), single invites, bulk code generation, code regeneration, session reset, revoke/restore & safe CSV export
- **Admin Scoreboard** (`/admin/scoreboard`) with event selector, top-3 podium, search & CSV export (bypasses freeze/visibility)
- **Announcements broadcaster**, **support inbox** (optional email reply notifications) & **audit log viewer**
- **Argon2id + optional TOTP 2FA** (API-supported via `otplib`)

</td>
</tr>
</table>

---

## 📸 Screenshots & Demo

> [!NOTE]
> Screenshots are not yet checked into this repository. To showcase your deployment, place captures under `docs/screenshots/` and embed them here.

| View | Route |
| :--- | :--- |
| Landing Page | `/` |
| Player Dashboard | `/dashboard` |
| Challenge Browser & Submission Modal | `/challenges` |
| Live Scoreboard | `/scoreboard` |
| Admin Console & Scoreboard Podium | `/admin` · `/admin/scoreboard` |

---

## 🏗 Architecture

```mermaid
flowchart LR
  subgraph Client["Frontend (Vercel / Static Host)"]
    UI["React 19 + Vite + TypeScript\nPlayer Portal & Admin Console"]
  end

  subgraph Server["Backend API (Render / Node 20+)"]
    API["Express + TypeScript\nAuth · Flag Check · Rate Limits · Zod"]
  end

  subgraph Supa["Supabase"]
    DB[("PostgreSQL\nRLS Enabled")]
    ST["Storage\nprivate: challenge-files"]
    RT["Realtime\nscoreboard_cache · announcements"]
  end

  EM["Resend / Mailjet\n(Optional Email)"]

  UI -->|"HTTPS REST + Bearer Token"| API
  UI -.->|"WSS (anon key, read-only)"| RT
  API -->|"Service Role Key (server-only)"| DB
  API -->|"5-min Signed URLs"| ST
  API -->|"Invites & Ticket Replies"| EM
  DB -->|"postgres_changes"| RT
```

> **Authentication note:** This platform uses **custom server-side authentication** (not Supabase GoTrue `auth.users`). Player sessions (`public.sessions`) and admin sessions (`public.admin_sessions`) store only SHA-256 hashes of 256-bit CSPRNG tokens. The browser only ever holds `VITE_SUPABASE_ANON_KEY` for read-only Realtime subscriptions.

### Flag Verification Flow

```mermaid
sequenceDiagram
  actor Player
  participant API as Express API
  participant DB as Supabase Postgres
  participant RT as Realtime

  Player->>API: POST /api/submissions { challenge_id, value }
  API->>API: requirePlayerAuth + requireActiveEvent + rate limiters + Zod
  API->>DB: Verify visible challenge & fetch challenge_flags.flag_hash
  API->>DB: Check prior solves & max_attempts
  alt Already solved
    API-->>Player: 409 Conflict
  else Attempts exhausted
    API-->>Player: 403 Forbidden
  else Verify flag
    API->>API: normalizeFlag (trim) → SHA-256 → timingSafeEqual
    API->>DB: Insert submission (unique partial index guards duplicates)
    opt Correct flag
      API->>DB: refreshScoreboardForPlayer → upsert scoreboard_cache
      DB-->>RT: Broadcast scoreboard_cache update
      RT-->>Player: Live scoreboard refresh
    end
    API-->>Player: 200 { correct, points_awarded, message }
  end
```

---

## 🧰 Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19 · TypeScript · Vite 6 · React Router v7 · Zustand v5 · Axios · `lucide-react` · `react-hot-toast` · `date-fns` · `gsap` · `@supabase/supabase-js` |
| **Backend** | Node.js 20+ · Express 4 · TypeScript · Zod · Argon2id (`argon2`) · Helmet · CORS · `express-rate-limit` · `csv-parse` · `otplib` · `qrcode` · Resend · Mailjet · `ws` |
| **Data & Realtime** | Supabase (PostgreSQL, Row Level Security, private Storage, Realtime) |
| **Testing & QA** | Vitest (unit & mocked workflow tests) · GitHub Actions CI · Python 3.8+ (`requests`) 100-VU load benchmark |
| **Deployment** | Vercel (Frontend SPA + CSP headers) · Render / any Node.js 20+ host (Backend API) |

---

## 🚀 Quick Start

### Prerequisites

- **Node.js 20+** and **npm**
- A **Supabase** project ([create one free](https://supabase.com/dashboard))
- *(Optional)* A **Resend** or **Mailjet** account with a verified sender domain for invite and ticket-reply emails
- *(Optional)* **Python 3.8+** for the load-testing suite in `benchmark/`

### 1. Clone the repository

```bash
git clone https://github.com/owasppccoe/CTF-PLATFORM.git
cd CTF-PLATFORM
```

### 2. Set up Supabase (Database, Storage & RLS)

Open your project's **SQL Editor** in Supabase and run all **7 migrations strictly in order**:

```text
1. supabase/migrations/001_core_schema.sql
2. supabase/migrations/002_rls_policies.sql
3. supabase/migrations/003_indexes.sql
4. supabase/migrations/004_event_paused_status.sql
5. supabase/migrations/005_fix_code_storage.sql
6. supabase/migrations/006_perf_indexes.sql
7. supabase/migrations/007_security_hardening.sql
```

Then go to **Supabase → Storage → New bucket**:
- Name: **`challenge-files`**
- **Public bucket:** **OFF** (keep it strictly **private**)

> [!IMPORTANT]
> If applying `007_security_hardening.sql` to an **existing** database, run the duplicate-solve check query noted at the top of the file first before creating `idx_submissions_unique_solve`.

### 3. Configure & start the Backend

```bash
cd backend
npm ci
cp .env.example .env      # PowerShell: Copy-Item .env.example .env
# Fill in SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env
npm run dev               # Runs on http://localhost:3000
```

### 4. Configure & start the Frontend

```bash
cd frontend
npm ci
cp .env.example .env      # PowerShell: Copy-Item .env.example .env
# Fill in VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, and VITE_API_BASE_URL=http://localhost:3000
npm run dev               # Runs on http://localhost:5173
```

> [!WARNING]
> **Only** `VITE_SUPABASE_ANON_KEY` belongs in `frontend/.env`. Never expose `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, Mailjet keys, or `ADMIN_BOOTSTRAP_SECRET` in frontend code or any `VITE_*` variable.

### 5. Verify it's alive

Open `http://localhost:3000/health` → you should see:

```json
{ "status": "ok", "timestamp": "..." }
```

### 6. Create your first Admin account

**CLI script (recommended):**

```bash
# Bash / macOS / Linux
cd backend
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD="your-strong-password-12chars+" npx tsx scripts/create_admin.ts
```

```powershell
# Windows PowerShell
cd backend
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="your-strong-password-12chars+"
npx tsx scripts/create_admin.ts
```

Then sign in at **`http://localhost:5173/admin/login`**.

<details>
<summary><b>Alternative: Bootstrap API endpoint & Optional TOTP 2FA setup</b></summary>

`POST /api/admin/auth/create` works **only when zero admins exist** and requires `ADMIN_BOOTSTRAP_SECRET` when `NODE_ENV=production`:

```bash
curl -X POST http://localhost:3000/api/admin/auth/create \
  -H "Content-Type: application/json" \
  -H "x-admin-bootstrap-secret: <your-ADMIN_BOOTSTRAP_SECRET>" \
  -d '{"email": "admin@example.com", "password": "your-strong-password-12chars+"}'
```

**Enable TOTP 2FA (API-driven):**
1. Log in at `POST /api/admin/auth/login` to obtain an admin Bearer token.
2. Request a QR code & secret:
   ```bash
   curl -X POST http://localhost:3000/api/admin/auth/setup-totp \
     -H "Authorization: Bearer <admin-token>"
   ```
3. Scan `qrCodeUrl` in Google Authenticator / Authy / Bitwarden and verify:
   ```bash
   curl -X POST http://localhost:3000/api/admin/auth/verify-totp \
     -H "Authorization: Bearer <admin-token>" \
     -H "Content-Type: application/json" \
     -d '{"code": "123456"}'
   ```

Once enabled, `/admin/login` automatically prompts for the 6-digit authenticator code.

</details>

---

## ⚙️ Environment Variables

Environment configs are strictly separated between `backend/.env` and `frontend/.env` (see root [.env.example](./.env.example)).

<details>
<summary><b>Backend (<code>backend/.env</code>) — full reference</b></summary>

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `SUPABASE_URL` | **Yes** | — | Supabase project URL. Server exits on startup in `production` if missing. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** | — | Service-role secret key (server-only). |
| `ALLOWED_ORIGIN` | **Yes (prod)** | — | Comma-separated exact frontend origins (no trailing slash). Localhost allowed when `NODE_ENV !== 'production'`. |
| `FRONTEND_URL` | Recommended | First `ALLOWED_ORIGIN` / `http://localhost:5173` | Base frontend URL used inside invite & ticket-reply email links. |
| `APP_NAME` | No | `Mini CTF Platform` | Display name used in emails and TOTP authenticator labels. |
| `PORT` | No | `3000` | Express server port. |
| `NODE_ENV` | No | `development` | `development` or `production`. |
| `EMAIL_PROVIDER` | No | `resend` | `resend` or `mailjet`. |
| `RESEND_API_KEY` | Optional | — | API key from [resend.com](https://resend.com). |
| `MJ_APIKEY_PUBLIC` | Optional | — | Mailjet public API key. |
| `MJ_APIKEY_PRIVATE` | Optional | — | Mailjet private API key. |
| `EMAIL_FROM` | Optional | `noreply@example.com` | Verified sender email address. |
| `ADMIN_BOOTSTRAP_SECRET` | **Prod bootstrap** | — | Required in `production` for `POST /api/admin/auth/create`. |
| `SESSION_TTL_DAYS` | No | `7` | Player session validity in days. |
| `ADMIN_SESSION_TTL_HOURS` | No | `4` | Admin session validity in hours. |
| `DISABLE_RATE_LIMIT` | No | `false` | Set `true` only in isolated test/load-test environments. |
| `GLOBAL_RATE_LIMIT_MAX` | No | `300` | Global requests per minute per IP. |
| `LOGIN_IP_RATE_LIMIT_MAX` | No | `120` | Failed player logins per 5 min per IP. |
| `LOGIN_EMAIL_RATE_LIMIT_MAX` | No | `30` | Failed player logins per 5 min per email. |
| `ADMIN_LOGIN_RATE_LIMIT_MAX` | No | `30` | Failed admin logins per 10 min per IP. |

</details>

<details>
<summary><b>Frontend (<code>frontend/.env</code>) — full reference</b></summary>

| Variable | Required | Description |
| :--- | :---: | :--- |
| `VITE_SUPABASE_URL` | **Yes** | Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | **Yes** | Supabase public **anon** key (Realtime reads only). |
| `VITE_API_BASE_URL` | **Yes** | Base URL of your backend API (e.g., `http://localhost:3000`). |

</details>

---

## 🎯 Creating and Managing CTF Challenges

1. Sign in at `/admin/login`.
2. **Create an event** in `/admin/events` (`draft` status, `end_time > start_time`).
3. **Add categories & challenges** in `/admin/challenges`:
   - Configure **title**, **description** (`http://` / `https://` links auto-linkify safely), **points**, **difficulty** (`easy` / `medium` / `hard`), **max_attempts**, **visible**, and **flag** (hashed with SHA-256 on save — never stored in plaintext).
4. **Enroll players** in `/admin/players` individually or via **Import CSV**:
   ```csv
   email,name
   alice@example.com,Team Alpha
   bob@example.com,Team Beta
   ```
   Already-enrolled players are skipped by default (`skip_existing: true`) so existing access codes aren't overwritten. Export credentials anytime using **Export CSV** (protected against spreadsheet formula injection).
5. **Go live** by changing the event status to **`active`** in `/admin/events`. Use **`paused`** to temporarily halt submissions, or **`closed`** to conclude the event.

> [!TIP]
> **Challenge files:** Signed-URL downloads (`GET /api/challenges/:id/file/:file_id`) are built in, while an admin file-upload UI isn't included yet. Upload binaries to the private `challenge-files` bucket in Supabase Storage and insert metadata into `challenge_files`, or link external files directly in the challenge description.

---

## 🧪 Commands, Utility Scripts & Testing

| Directory | Command | Description |
| :--- | :--- | :--- |
| `backend/` | `npm run dev` | Hot-reload dev server (`tsx watch src/index.ts`) |
| `backend/` | `npm test` | Run Vitest suite (`crypto`, `emailService`, `flagChecker`, `auth` — 24 tests) |
| `backend/` | `npm run build` | Clean `dist/` and compile TypeScript (`tsc`) |
| `backend/` | `npm start` | Start compiled production API (`node dist/index.js`) |
| `frontend/` | `npm run dev` | Vite dev server (`http://localhost:5173`) |
| `frontend/` | `npm run typecheck` | Strict TypeScript check (`noUnusedLocals` & `noUnusedParameters`) |
| `frontend/` | `npm run build` | Typecheck and build production bundle (`frontend/dist/`) |
| `frontend/` | `npm run preview` | Preview the production build locally |

<details>
<summary><b>CLI Utility Scripts & Load Testing (<code>backend/scripts/</code> & <code>benchmark/</code>)</b></summary>

Run from `backend/` (requires a configured `backend/.env`):

| Command | Purpose |
| :--- | :--- |
| `ADMIN_EMAIL=... ADMIN_PASSWORD=... npx tsx scripts/create_admin.ts` | Create an admin account (password ≥ 12 chars) |
| `ADMIN_EMAIL=... ADMIN_PASSWORD=... npx tsx scripts/reset_admin_password.ts` | Reset an admin password (or create if missing) |
| `npx tsx scripts/create_player.ts` | Create a local test player and event enrollment |
| `npx tsx scripts/seed_challenges.ts` | Seed sample challenges across 5 CTF categories |
| `npx tsx scripts/seed_scoreboard.ts` | Seed sample players and scoreboard entries |
| `npm run seed:benchmark` | Seed 100 benchmark users and write `benchmark/users.json` |
| `npm run reset:progress -- <player-email>` | Reset one player's submissions, score & reactions |

**Load benchmarking:** Install `benchmark/requirements.txt` and see [benchmark/README.md](./benchmark/README.md) to simulate up to 100 concurrent virtual users.

</details>

---

## 📁 Project Structure

```text
CTF-PLATFORM/
├── .github/
│   ├── ISSUE_TEMPLATE/         # YAML bug report & feature request forms
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── workflows/ci.yml        # GitHub Actions CI (Node 20, npm ci, test & build)
├── backend/
│   ├── scripts/                # CLI admin, player & seeding scripts (excluded from dist/)
│   ├── src/
│   │   ├── index.ts            # Express bootstrap, Helmet, CORS, error handling
│   │   ├── lib/                # Supabase client, crypto helpers (+ tests)
│   │   ├── middleware/         # Player auth (+ tests), admin auth, rate limiters
│   │   ├── routes/             # auth, adminAuth, admin, player, submissions
│   │   └── services/           # emailService (+ tests), flagChecker (+ tests), scoreboardCache
│   └── .env.example
├── frontend/
│   ├── public/owasp-wasp.png   # Logo & favicon
│   ├── src/
│   │   ├── components/         # Admin sidebar, navbar, challenge modal, linkifier
│   │   ├── lib/                # Axios clients, CSV escape helper, date utils, Supabase
│   │   ├── pages/              # Landing, player & admin pages
│   │   └── store/              # Zustand authStore & cursorStore
│   ├── vercel.json             # Security/CSP headers (subdirectory deploy)
│   └── .env.example
├── supabase/migrations/        # Ordered SQL migrations (001 through 007)
├── benchmark/                  # Python 100-VU load-testing suite
├── vercel.json                 # Security/CSP headers (monorepo root deploy)
├── LICENSE                     # Apache License 2.0
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── SECURITY.md
└── CHANGELOG.md
```

---

## 🔌 API Reference

<details>
<summary><b>Health & Player Endpoints</b></summary>

```text
GET  /health  |  GET /api/health

GET  /api/auth/events                    Active public events for login
POST /api/auth/login                     Login (email, code, event_id); 409 on conflict
POST /api/auth/login/force               Force-login (revokes old session, clears cache)
POST /api/auth/logout                    Revoke current player session

GET  /api/me                             Current player profile
GET  /api/event-status                   Current event status & window
GET  /api/dashboard                      Composite dashboard payload (respects freeze)
GET  /api/challenges                     Visible challenges (+ ?summary=true)
GET  /api/challenges/:id/file/:file_id   5-min signed URL or validated http(s) link
POST /api/submissions                    Submit flag (409 already solved, 403 max attempts)
POST /api/challenge-reactions            Upsert like/dislike reaction
GET  /api/scoreboard[/:event_id]         Event scoreboard (scoped to req.eventId)
GET  /api/announcements[/:event_id]      Event announcements (scoped to req.eventId)
GET  /api/support/tickets                Player tickets (scoped to req.eventId)
POST /api/support/tickets                Create ticket (5/hr rate limit)
POST /api/support/tickets/:id/reply      Reply to own open ticket
```

</details>

<details>
<summary><b>Admin Auth & Management Endpoints</b></summary>

```text
POST /api/admin/auth/create              Bootstrap first admin (ADMIN_BOOTSTRAP_SECRET in prod)
POST /api/admin/auth/login               Admin login (Argon2id + optional TOTP)
POST /api/admin/auth/logout              Revoke admin session
POST /api/admin/auth/setup-totp          Generate TOTP secret & QR code
POST /api/admin/auth/verify-totp         Verify 6-digit `code` & enable 2FA
POST /api/admin/auth/disable-totp        Disable 2FA (requires `password`)
POST /api/admin/auth/invite              Create additional admin account

GET    /api/admin/events                 List all events
POST   /api/admin/events                 Create event (`draft`, end_time > start_time)
PATCH  /api/admin/events/:id             Update status, freeze, visibility or schedule
GET    /api/admin/stats                  Dashboard counts

GET    /api/admin/categories             List categories (?event_id=)
POST   /api/admin/categories             Create category

GET    /api/admin/challenges             List challenges with solve counts (?event_id=)
GET    /api/admin/challenges/:id/solves  List solvers for a challenge
POST   /api/admin/challenges             Create challenge & hashed flag
PATCH  /api/admin/challenges/:id         Update challenge / flag (404 if missing)
DELETE /api/admin/challenges/:id         Delete challenge (404 if missing)

POST   /api/admin/players/import         Bulk CSV import (max 1000 rows, skip_existing default true)
POST   /api/admin/players/invite         Single-player invite
GET    /api/admin/events/:event_id/players          List enrolled players
POST   /api/admin/events/:event_id/players/generate-codes  Bulk generate codes
POST   /api/admin/players/:event_player_id/regenerate-code Regenerate one code
POST   /api/admin/players/:event_player_id/revoke          Revoke access & session
POST   /api/admin/players/:event_player_id/restore         Restore access
POST   /api/admin/players/:event_player_id/reset-session   Reset active session

GET    /api/admin/scoreboard/:event_id   Admin scoreboard (bypasses freeze/visibility)

GET    /api/admin/announcements/:event_id  List event announcements
POST   /api/admin/announcements            Broadcast announcement
PATCH  /api/admin/announcements/:id        Update announcement
DELETE /api/admin/announcements/:id        Delete announcement

GET    /api/admin/support/tickets          List tickets (?event_id=, ?status=, ?limit=, ?offset=)
PATCH  /api/admin/support/tickets/:id      Update ticket status
POST   /api/admin/support/tickets/:id/reply Reply to ticket (triggers optional email)

GET    /api/admin/audit                  Paginated admin audit log
```

</details>

<details>
<summary><b>Frontend Routes</b></summary>

| Route | Access | Description |
| :--- | :---: | :--- |
| `/` | Public | Landing page |
| `/login?event=<uuid>` | Public | Player login |
| `/dashboard` | Player | Player dashboard |
| `/challenges` | Player | Challenge grid & flag submission modal |
| `/scoreboard` | Player | Live scoreboard |
| `/support` | Player | Support tickets |
| `/admin/login` | Public | Admin login |
| `/admin` | Admin | Operations dashboard |
| `/admin/events` | Admin | Event lifecycle & controls |
| `/admin/challenges` | Admin | Challenges & categories |
| `/admin/players` | Admin | Player roster, CSV import & codes |
| `/admin/announcements` | Admin | Announcements broadcaster |
| `/admin/scoreboard` | Admin | Admin scoreboard, podium & CSV export |
| `/admin/support` | Admin | Support ticket inbox |
| `/admin/audit` | Admin | Audit log viewer |

</details>

---

## ☁️ Deployment

### Frontend — Vercel
Root `vercel.json` is preconfigured for monorepo deployment (and `frontend/vercel.json` mirrors the same security/CSP headers and SPA rewrites if deploying from `frontend/`).

1. Import `owasppccoe/CTF-PLATFORM` into Vercel.
2. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_API_BASE_URL`.
3. Deploy.

### Backend — Render (or any Node.js 20+ host)
1. Set Root Directory to `backend` *(use an always-on instance during live events so the API does not sleep)*.
2. **Build command:** `npm ci && npm run build`
3. **Start command:** `npm start`
4. Set `NODE_ENV=production`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_ORIGIN`, `FRONTEND_URL`, and optional email / `ADMIN_BOOTSTRAP_SECRET` variables.

---

## 🔒 Security

| Control | Implementation |
| :--- | :--- |
| **Flag verification** | Server-side only · SHA-256 + `crypto.timingSafeEqual` |
| **Session tokens** | 256-bit CSPRNG tokens · SHA-256 hashed at rest · bounded cache with targeted invalidation |
| **Admin passwords & 2FA** | Argon2id · optional TOTP 2FA (`otplib`) |
| **Database & Storage** | RLS enabled across all tables · `anon` revoked from server-only tables · private `challenge-files` bucket |
| **Web & API hardening** | Helmet · strict `ALLOWED_ORIGIN` CORS · CSP headers · Zod validation · layered rate limits |
| **Email & CSV safety** | HTML escaping · `http(s)` URL checks · CRLF subject stripping · CSV formula-injection neutralization |

Found a vulnerability? **Do not open a public issue.** Report it privately via GitHub Security Advisories — see [SECURITY.md](./SECURITY.md) for details, our pre-event checklist, and known architectural tradeoffs.

---

## 🔧 Troubleshooting

<details>
<summary><b>Common setup & runtime issues</b></summary>

| Symptom | Cause & Fix |
| :--- | :--- |
| Backend exits with `[FATAL] SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing...` | Missing/placeholder env vars with `NODE_ENV=production`. Set real values in `backend/.env` or your host. |
| Browser reports `Origin not allowed by CORS` (`403`) | `ALLOWED_ORIGIN` must exactly match your frontend origin (scheme + domain, no trailing `/`). |
| `409 session_conflict` on login | Active session exists on another device. Use **Force Login** or click **Reset Session** in `/admin/players`. |
| Invite email links go to the wrong host | Set `FRONTEND_URL` in `backend/.env` to your deployed frontend URL. |
| Scoreboard/announcements aren't live | Confirm migrations `002` and `007` ran, `VITE_SUPABASE_ANON_KEY` is valid, and Realtime is enabled for `scoreboard_cache` and `announcements`. |
| `POST /api/admin/auth/create` returns `403` | Either an admin already exists or `ADMIN_BOOTSTRAP_SECRET` is missing/mismatched in production. Use `backend/scripts/create_admin.ts`. |
| `429 Too many requests` during load tests | Set `DISABLE_RATE_LIMIT=true` only in isolated test environments. |

</details>

---

## 🤝 Contributing

Contributions are welcome! Check out our [Contributing Guide](./CONTRIBUTING.md), [Code of Conduct](./CODE_OF_CONDUCT.md), and [open issues](https://github.com/owasppccoe/CTF-PLATFORM/issues) to get started.

---

## 📄 License & Third-Party Notices

- **License:** Licensed under the [Apache License, Version 2.0](./LICENSE) — Copyright 2026 OWASP PCCOE.
- **Third-party packages:** Most dependencies use `MIT`, `ISC`, `BSD-2-Clause`, or `Apache-2.0`. Note that `gsap` uses the [GreenSock Standard "no charge" license](https://gsap.com/standard-license) (free for most web apps, with restrictions on competing animation tools).
- **Fonts & Branding:** Google Fonts (`Chakra Petch`, `JetBrains Mono`, `Share Tech Mono`) are SIL Open Font License. `frontend/public/owasp-wasp.png` is associated with OWASP — forks for non-OWASP events should replace the logo and update branding in `frontend/index.html`, `frontend/src/pages/landing/LandingPage.tsx`, and `frontend/src/pages/player/LoginPage.tsx`.

---

<div align="center">

Built with ❤️ by **OWASP PCCOE** · [Report a Bug](https://github.com/owasppccoe/CTF-PLATFORM/issues/new?template=bug_report.yml) · [Request a Feature](https://github.com/owasppccoe/CTF-PLATFORM/issues/new?template=feature_request.yml) · [Security Policy](./SECURITY.md)

</div>
