# Deployment

[Back to the README](../README.md)

Athena runs on Cloudflare Workers (the free plan is enough for a small
installation) and keeps its data in Supabase Postgres, reached through
Cloudflare Hyperdrive. Each installation gets its own Worker, database, Google
OAuth project and unique secrets. Follow the
[self-hosting guide](self-hosting.md) for first-owner setup and callback paths.

1. Create a Hyperdrive config pointing at the database's session pooler
   (`DIRECT_URL`), with its query cache off so saves show at once:
   `pnpm exec wrangler hyperdrive create athena-db --connection-string="$DIRECT_URL" --caching-disabled --origin-connection-limit 10`.
   Put its id in `wrangler.jsonc`.
2. Set the private settings as Worker secrets (`pnpm exec wrangler secret put NAME`):
   `APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   `OAUTH_TOKEN_ENCRYPTION_KEY`, `SESSION_SECRET` and `CRON_SECRET`, plus the
   optional `PRIVACY_URL`, `TERMS_URL` and `PAGESPEED_API_KEY`. Never reuse
   credentials from another installation.
3. `pnpm deploy` builds and uploads the Worker.

- `APP_URL` is the exact HTTPS origin of the installation (the `workers.dev`
  address or a custom domain). Configure both Google callback paths on that
  origin. Sign-in and uploads reject requests made on another host.
- The morning jobs (daily sync, weekly audit and index check) run from GitHub
  Actions, `.github/workflows/morning-jobs.yml`, because the free plan stops
  long work after a few seconds. Add `DATABASE_URL` (the transaction pooler),
  `OAUTH_TOKEN_ENCRYPTION_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `SESSION_SECRET`, `APP_URL` and optionally `PAGESPEED_API_KEY` as repository
  secrets. The workflow only runs from the default branch. In your own copy,
  change the `if: github.repository == ...` line in `morning-jobs.yml` and
  `first-updates.yml` to your repository's name, or the schedule stays off.
- Keep development and preview databases separate from production.
- Supabase tables have RLS enabled with no public policies. The app's private
  database-owner connection bypasses RLS and stays server-side.
- Sign-up is open by default. With it closed, Google sign-in is limited to the
  people in Settings, People and sign-up, which only the installation owner
  can manage. Users create private workspaces and
  manage their own Google/Bing connections.
- Optional `PRIVACY_URL` and `TERMS_URL` must describe your installation. The
  marketing site builds separately and has no default maintainer addresses.

See [SECURITY.md](../SECURITY.md) for the access model and checks.

## Updating

Apply new migrations with `pnpm db:migrate` before deploying a version that
reads new columns. A migration that removes a table goes after the deploy
instead, once no running code reads it.

## The website

`marketing/` is the public website, a static Astro site deployed as its own
Worker (`cd marketing && pnpm run deploy`). Set `PUBLIC_APP_URL` to your app's
address so its sign-in buttons point there, and replace the custom domains in
`marketing/wrangler.jsonc` with your own.
