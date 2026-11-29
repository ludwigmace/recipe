# RecipeRepo

A small, self-hosted shared recipe library for a trusted household.

## Local development

Requirements: Node.js 20.9+.

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open <http://localhost:3001>. The app creates its SQLite database on first run. Recipes can be viewed without signing in; sign in to add, edit, archive, or import them. The login screen lists registered usernames. Registration asks for a username, email address, and password or PIN.

Set `LLM_MODEL` and `LLM_KEY` in `.env.local` to enable AI recipe extraction and preparation steps. `LLM_TIMEOUT_MS` is optional.

## Self-hosted deployment

Set `DATABASE_PATH` to a persistent path on the Linux host, outside the release directory, and make sure the app process can write to its parent directory. Use a different file for each environment:

```text
stage: /var/lib/reciperepo/stage.sqlite
prod:  /var/lib/reciperepo/prod.sqlite
```

Run one app instance per database file. Keep the files on local persistent storage rather than a network filesystem. Anonymous visitors can read recipes, so keep the service behind your private network or VPN.

Production cookies are secure by default. If the private service is intentionally served over plain HTTP, set `SESSION_COOKIE_SECURE=false`; prefer HTTPS whenever practical.

Back up the active database with:

```sh
npm run db:backup -- /path/to/backup.sqlite
```

Password and PIN resets are administrator-only. On the server, pipe the new credential through stdin so it does not appear in shell history:

```sh
read -s -p "New password or PIN: " PASSWORD
printf '\n'
printf '%s' "$PASSWORD" | npm run admin:reset-password -- username
unset PASSWORD
```

Resetting a credential revokes that user's existing sessions. Emails are stored for account records; the app does not send password-reset emails.

## Importing from the old Supabase database

Stop writes to the old app before exporting. Keep the export file private; it contains recipe data and user email addresses.

```sh
psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 \
  -f scripts/export-supabase.sql > supabase-export.json
DATABASE_PATH=/var/lib/reciperepo/prod.sqlite \
  npm run db:import-supabase -- supabase-export.json
```

Imported accounts have disabled passwords. Reset each account's password or PIN with the admin command above. Recipes are flattened into the one shared library. If multiple old households saved the same source URL, the import keeps every recipe but clears the duplicate source link on later copies and reports them for review.

## Verification

```sh
npm test
npm run typecheck
npm run lint
npm run build
```
