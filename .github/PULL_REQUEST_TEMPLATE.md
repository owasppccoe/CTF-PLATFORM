## Summary

Describe what this pull request changes and why.

## Related Issue

Closes #

## Type of Change

- [ ] Bug fix (`fix:`)
- [ ] New feature (`feat:`)
- [ ] Security hardening (`security:` / `fix:`)
- [ ] Documentation (`docs:`)
- [ ] Refactor / cleanup (`refactor:` / `chore:`)

## Security & Hygiene Checklist

- [ ] No secrets, `.env` files, real participant emails, or credential exports are included
- [ ] No server-only keys are exposed through `VITE_*` variables
- [ ] Database changes use a new numbered migration in `supabase/migrations/`

## Verification Checklist

- [ ] `cd backend && npm test && npm run build` passes
- [ ] `cd frontend && npm run typecheck && npm run build` passes
- [ ] `README.md` and relevant `.env.example` files updated (if configuration, setup, or routes changed)
