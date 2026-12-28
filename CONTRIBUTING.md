# Contributing to OWASP Mini CTF Platform

Thank you for contributing! Contributions of bug fixes, security improvements, tests, and documentation are all welcome.

## 1. Fork the Repository

Click **Fork** on GitHub to create a copy of this repository under your account.

## 2. Clone Your Fork

```bash
git clone https://github.com/<your-username>/CTF-PLATFORM.git
cd CTF-PLATFORM
```

Optionally add the upstream repository to stay up to date:

```bash
git remote add upstream https://github.com/owasppccoe/CTF-PLATFORM.git
```

## 3. Create a Branch

Always create a feature or fix branch from an up-to-date `main`:

```bash
git checkout main
git pull upstream main
git checkout -b feat/your-feature-name
```

Use descriptive branch prefixes such as `feat/`, `fix/`, `docs/`, `refactor/`, `test/`, or `chore/`.

## 4. Coding Standards

- **TypeScript strict mode** is enabled in both `backend/` and `frontend/`.
  - `frontend/tsconfig.json` enforces `noUnusedLocals` and `noUnusedParameters` — do not leave unused imports or variables.
- Follow the formatting rules in `.editorconfig` (UTF-8, LF line endings, 2-space indent for TS/JS/JSON/YAML, 4-space indent for Python).
- Validate all incoming API payloads and UUID parameters with **Zod**.
- Never return raw database error messages (`error.message`) to API clients — log them server-side and return generic messages.
- Keep server-only secrets strictly in `backend/`; never expose sensitive keys via `VITE_*` variables.
- Never commit `.env` files, real participant emails, registration spreadsheets, or credential exports.
- Database schema changes must be added as a **new numbered SQL file** in `supabase/migrations/` (never edit previously released migrations).
- Follow our [Code of Conduct](./CODE_OF_CONDUCT.md).

## 5. Commit Message Conventions

We follow [Conventional Commits](https://www.conventionalcommits.org/):

| Prefix | When to Use |
|--------|-------------|
| `feat:` | A new feature |
| `fix:` | A bug fix or security patch |
| `docs:` | Documentation-only changes |
| `refactor:` | Code restructuring without behavior change |
| `test:` | Adding or updating tests |
| `chore:` | Maintenance, dependencies, CI, or config updates |

Example:
```text
fix: enforce event_id scoping on support ticket listing
```

## 6. How to Test Changes

Run the same checks enforced by GitHub Actions CI before pushing:

```bash
# Backend unit tests & TypeScript build
cd backend
npm test
npm run build

# Frontend strict typecheck & production build
cd ../frontend
npm run typecheck
npm run build
```

If you modified scripts under `backend/scripts/`, also verify they typecheck:

```bash
cd backend
npx tsc --noEmit --strict --skipLibCheck --esModuleInterop --resolveJsonModule --module CommonJS --target ES2022 --types node scripts/*.ts
```

## 7. Submitting a Pull Request

1. Push your branch to your fork:
   ```bash
   git push origin feat/your-feature-name
   ```
2. Open a Pull Request against `main`.
3. Fill out the PR template checklist (`.github/PULL_REQUEST_TEMPLATE.md`) and explain what changed and why.
4. Keep PRs focused — split unrelated changes into separate PRs.
5. Respond to review feedback and ensure all CI checks pass.

> **Security issues:** Do **not** open a public issue or PR for a security vulnerability. Follow [SECURITY.md](./SECURITY.md) instead.
