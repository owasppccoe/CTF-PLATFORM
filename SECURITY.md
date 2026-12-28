# Security Policy

## Reporting a Vulnerability Privately

Because this project is a Capture The Flag (CTF) competition platform, security vulnerabilities are treated with high priority.

**Please do NOT report security vulnerabilities through public GitHub issues, discussions, or pull requests.**

Instead, report them privately through **GitHub Security Advisories**:
1. Open the repository on GitHub.
2. Go to the **Security** tab.
3. Click **Report a vulnerability**.
4. Submit a private advisory with:
   - A clear description of the vulnerability and potential impact.
   - Affected file(s), endpoint(s), migration(s), or configuration.
   - Minimal reproduction steps or proof of concept.
   - Suggested remediation, if you have one.

Please allow reasonable time for maintainers to triage, reproduce, and patch the issue before any public disclosure.

## Supported Versions

Security fixes are applied to the latest state of the `main` branch.

## Pre-Event Deployment Security Checklist

Before running a live competition, verify every item below:

- [ ] Apply **all** migrations in `supabase/migrations/` (`001` through `007`), including `002_rls_policies.sql` and `007_security_hardening.sql`.
- [ ] Confirm the `challenge-files` Supabase Storage bucket is set to **private**.
- [ ] Keep `SUPABASE_SERVICE_ROLE_KEY` strictly in backend environment variables — never in `frontend/.env` or any `VITE_*` variable.
- [ ] Put **only** `VITE_SUPABASE_ANON_KEY` in frontend environment variables.
- [ ] Set `NODE_ENV=production` on the backend.
- [ ] Set `ALLOWED_ORIGIN` to your exact frontend origin(s) (no wildcard `*`, no trailing slash).
- [ ] Set `FRONTEND_URL` to your exact frontend base URL so email links point to the right domain.
- [ ] Set `ADMIN_BOOTSTRAP_SECRET` (or create your initial admin via `backend/scripts/create_admin.ts`).
- [ ] Enable TOTP 2FA on all admin accounts.
- [ ] Leave `DISABLE_RATE_LIMIT` unset (or `false`) during live events.
- [ ] Never commit `.env` files, CSV credential exports, or participant registration spreadsheets.
- [ ] Run `npm audit` in both `backend/` and `frontend/` before each event.

## Known Design Tradeoffs (Review Before Production)

- **Browser token storage:** Player and admin bearer tokens are stored in `localStorage` for refresh persistence. Both `vercel.json` and `frontend/vercel.json` ship strict Content-Security-Policy (CSP) headers to mitigate XSS impact.
- **Plaintext access codes (`event_players.access_code_plain`):** Stored to support admin viewing and CSV export in `/admin/players`. Treat database access with strict privilege control.
- **Plaintext `admins.totp_secret`:** Not yet encrypted at rest; restrict database access strictly to trusted operators/service role.
- **In-memory rate limiting & session cache:** Assumes a single backend process. Multi-replica deployments should use a shared store (e.g., Redis).
