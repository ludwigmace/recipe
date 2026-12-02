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

GitHub Actions can deploy to a Linux server running a self-hosted runner. A push to `main` deploys to stage after checks pass. Production is a manual workflow and should use a protected GitHub Environment with required reviewers. Production deploys the commit selected for the workflow run; start the workflow from `main` after verifying that commit on stage.

```text
stage: /var/lib/reciperepo/stage/recipes.sqlite
prod:  /var/lib/reciperepo/prod/recipes.sqlite
```

### One-time Linux server setup

These instructions assume systemd, Node.js 22 installed at `/usr/bin/node`, the `git`, `curl`, `tar`, and `flock` utilities, and a private-network reverse proxy in front of the app. Keep both app instances private; anonymous visitors can read recipes.

1. Create the release group and isolated accounts/directories. The runner must not run as root:

   ```sh
   sudo groupadd --system reciperepo-release
   sudo useradd --system --create-home --shell /bin/bash github-runner
   sudo useradd --system --no-create-home --shell /usr/sbin/nologin reciperepo-stage
   sudo useradd --system --no-create-home --shell /usr/sbin/nologin reciperepo-prod
   sudo usermod -aG reciperepo-release github-runner
   sudo usermod -aG reciperepo-release reciperepo-stage
   sudo usermod -aG reciperepo-release reciperepo-prod
   sudo install -d -o root -g root -m 0755 /opt/reciperepo
   sudo install -d -o github-runner -g reciperepo-release -m 2775 /opt/reciperepo/stage /opt/reciperepo/stage/releases
   sudo install -d -o github-runner -g reciperepo-release -m 2775 /opt/reciperepo/prod /opt/reciperepo/prod/releases
   sudo install -d -o reciperepo-stage -g reciperepo-stage -m 0700 /var/lib/reciperepo/stage
   sudo install -d -o reciperepo-prod -g reciperepo-prod -m 0700 /var/lib/reciperepo/prod
   sudo install -d -o root -g root -m 0755 /etc/reciperepo
   ```

   If an account or group already exists, reuse it and ensure the group memberships and directory ownership match. Restart the runner service after changing its groups.
2. In GitHub, add a self-hosted runner for this repository. Install/configure it as the unprivileged `github-runner` account, add the custom label `reciperepo-deploy`, and run it as a service. Do not run pull-request workflows on this runner. Keep the runner updated.
3. Create `/etc/reciperepo/stage.env` and `/etc/reciperepo/prod.env`, each with its matching `DATABASE_PATH`:

   ```text
   DATABASE_PATH=/var/lib/reciperepo/stage/recipes.sqlite
   ```

   ```text
   DATABASE_PATH=/var/lib/reciperepo/prod/recipes.sqlite
   ```

   Set each file to owner `root`, group matching its app account, and mode `0640` (for example, `sudo chown root:reciperepo-stage /etc/reciperepo/stage.env && sudo chmod 0640 /etc/reciperepo/stage.env`). Add `LLM_MODEL`, `LLM_KEY`, or `SESSION_COOKIE_SECURE` there if needed. Do not put secrets in GitHub Actions or the repository.
4. From a checked-out copy of this repository on the server, install the service units and narrowly-scoped restart permission from `deploy/`:

   ```sh
   sudo install -m 0644 deploy/systemd/reciperepo-stage.service /etc/systemd/system/
   sudo install -m 0644 deploy/systemd/reciperepo-prod.service /etc/systemd/system/
   sudo install -o root -g root -m 0440 deploy/sudoers/reciperepo-deploy /etc/sudoers.d/reciperepo-deploy
   sudo visudo -cf /etc/sudoers.d/reciperepo-deploy
   sudo systemctl daemon-reload
   sudo systemctl enable reciperepo-stage.service reciperepo-prod.service
   ```

   The runner can restart only these two services; it cannot run arbitrary commands as root. The services bind to `127.0.0.1:3001` (stage) and `127.0.0.1:3002` (production). Configure your private reverse proxy to route to those ports.
5. In GitHub repository settings, create a `production` Environment and require reviewer approval. Protect `main` so changes are reviewed before merge. No deploy secrets are needed in GitHub.

The first deploy creates each `current` release symlink and starts its service. Releases are kept under `/opt/reciperepo/<environment>/releases/<commit-sha>`; a failed restart or health check restores the previous release. Each service uses its own app account and SQLite file. Keep the database files on local persistent storage, not a network filesystem.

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
DATABASE_PATH=/var/lib/reciperepo/prod/recipes.sqlite \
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
