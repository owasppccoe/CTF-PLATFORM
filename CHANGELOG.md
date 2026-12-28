# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Migration `007_security_hardening.sql` to restrict `challenges_public` to `active`/`closed` events, respect `scoreboard_frozen_at` in `scoreboard_cache` RLS, revoke direct `anon` access to server-only tables and `challenge_reactions`, and enforce unique winning solves per `(challenge_id, player_id)`.
- Shared CSV escaping and filename sanitization utility (`frontend/src/lib/csv.ts`) protecting against spreadsheet formula injection.
- Unit tests for email HTML escaping and URL sanitization (`backend/src/services/emailService.test.ts`).
- Bulk access-code generation and per-player code regeneration in the Admin Players Manager.
- Admin Scoreboard page (`/admin/scoreboard`) with event selector, podium view, and CSV export.
- Open-source repository governance and automation: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `CHANGELOG.md`, `.editorconfig`, `.gitattributes`, `benchmark/requirements.txt`, GitHub Actions CI, YAML issue forms, and PR template.
- Security and Content-Security-Policy headers in `vercel.json` and `frontend/vercel.json`.

### Changed
- Reorganized CLI and seeding scripts from `backend/src/` into `backend/scripts/` so they are excluded from production builds (`backend/dist/`).
- Removed hardcoded CORS origins, org/personal email defaults, and event-specific scripts; CORS is now strictly driven by `ALLOWED_ORIGIN` (with localhost allowed outside production).
- Deduplicated player login and force-login flows in `backend/src/routes/auth.ts` and blocked `draft` event logins.
- Updated `backend/src/routes/submissions.ts` to return `409 Conflict` on duplicate solves (matching `ChallengeModal.tsx`) and handle unique-index `23505` errors.
- Switched `generateAccessCode` to `crypto.randomInt` to avoid modulo bias.
- Added Zod input validation, generic error responses, `FRONTEND_URL` invite link resolution, `skip_existing` CSV import default, and best-effort ticket-reply emails across backend routes.
- Enabled `noUnusedLocals` and `noUnusedParameters` in `frontend/tsconfig.json` and removed unused imports/variables.
- Consolidated duplicate `owasp-wasp.png` asset into `frontend/public/owasp-wasp.png`.
- Replaced deprecated/unused dependencies (`multer`, `@types/multer`, `nanoid`, `three`, `@types/three`), moved build/type packages to `devDependencies`, and applied non-breaking `npm audit fix` updates (frontend now reports `0` known vulnerabilities).
- Updated `backend/package.json` `build` script from `npm install && tsc` to `tsc`.

### Fixed
- Cross-event IDOR on `/api/scoreboard/:event_id`, `/api/announcements/:event_id`, `POST /api/support/tickets`, and `GET /api/support/tickets`.
- Post-freeze score leakage in `GET /api/dashboard`.
- Missing session-cache invalidation on force-login and admin session reset; bounded `sessionCache` size with targeted per-player invalidation.
- HTML injection and CRLF header injection risks in email templates (`backend/src/services/emailService.ts`).
- External URL scheme check (`http:`/`https:`) on challenge file links.
- Mandatory `ADMIN_BOOTSTRAP_SECRET` enforcement (timing-safe comparison) for `POST /api/admin/auth/create` in production.
- Production fail-fast check in `backend/src/lib/supabase.ts` when Supabase env vars are missing.
- Corrected misleading token-storage comments in `frontend/src/store/authStore.ts` and `frontend/src/lib/api.ts`.

### Removed
- Event-specific registration data, credential CSVs, one-off setup/import scripts, internal audit docs, unused `suspiciousActivity.ts`, `SuspiciousActivityFeed.tsx`, `LightPillar.*`, and dead `/api/admin/suspicious` endpoints.

## [Prior History]
- Initial open-source baseline built by OWASP PCCOE featuring React 19 + Vite player/admin portals, Express + TypeScript backend, Supabase schema/RLS/migrations (`001`–`006`), Resend/Mailjet email support, challenge search/filtering, `OWASP{}` flag format, and 100-VU Python load-testing suite.
