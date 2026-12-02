# Repository guidance

- Next.js App Router code is under `src/app`; recipe behavior, SQLite storage, and local authentication are under `src/lib`.
- Recipe reads are public on the trusted private network; all mutations require a valid user session. Keep authentication checks in server actions and import routes.
- Recipe URL imports must go through `src/lib/safe-page-fetcher.ts`; keep its public-address and redirect validation in place.
- The SQLite database is selected by `DATABASE_PATH` and initialized automatically. Keep stage and production on separate persistent files; do not store database files in Git.
- Run focused tests with `npm test -- src/lib/<name>.test.ts`; then `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.
- For PRs that change user-visible UI, run the app and capture screenshots of the changed interface using non-sensitive sample data. Include the screenshots in the PR description; if you cannot capture or attach them, explain why and provide reproduction steps.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues; use the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Use `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, and `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.
