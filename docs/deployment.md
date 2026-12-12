# Deployment

[Back to the README](../README.md)

Athena runs on Cloudflare Workers and keeps its data in Cloudflare D1. The
free Workers plan is enough. The free plan cuts long work short, so the
morning jobs run from GitHub Actions instead of on Cloudflare. Each
installation gets its own Worker, database, Google OAuth project and unique
secrets. Follow the
[self-hosting guide](self-hosting.md) for first-owner setup and callback paths.

1. Sign in to Cloudflare with `pnpm exec wrangler login`.
2. Create the database, with its primary copy in eastern North America:
   `pnpm exec wrangler d1 create athena --location enam`. Put its id in
   `wrangler.jsonc` (`d1_databases`, `database_id`).
3. Create the tables with `pnpm db:migrate`, then the first owner with
   `DATABASE=remote pnpm db:bootstrap you@example.com`.
4. Set the private settings as Worker secrets (`pnpm exec wrangler secret put NAME`):
   `APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   `OAUTH_TOKEN_ENCRYPTION_KEY`, `SESSION_SECRET` and `CRON_SECRET`, plus the
   optional `PRIVACY_URL`, `TERMS_URL` and `PAGESPEED_API_KEY`. Never reuse
   credentials from another installation.
5. `pnpm run deploy` builds and uploads the Worker.
6. Set up the morning jobs in your GitHub repository, as described below.

- `APP_URL` is the exact HTTPS origin of the installation (the `workers.dev`
  address or a custom domain). Configure both Google callback paths on that
  origin. Sign-in and uploads reject requests made on another host.
- Per-minute request limits use the rate limiting bindings in
  `wrangler.jsonc`; they need no setup.
- Keep development and preview databases separate from production. `pnpm dev`
  uses a local copy of the database, never the live one.
- D1 has no public API of its own. Only the Worker (through its binding) and
  Cloudflare API tokens for the account reach the database, so protect access
  to the Cloudflare account and its tokens.
- Sign-up is open by default. With it closed, Google sign-in is limited to the
  people in Settings, People and sign-up, which only the installation owner
  can manage. Users create private workspaces and
  manage their own Google/Bing connections.
- Optional `PRIVACY_URL` and `TERMS_URL` must describe your installation. The
  marketing site builds separately and has no default maintainer addresses.

See [SECURITY.md](../SECURITY.md) for the access model and checks.

## The morning jobs

The daily sync, weekly audit and index check run from GitHub Actions, using
`scripts/run-jobs.ts` (`pnpm jobs:run`) with `DATABASE=remote`. That reaches
the live D1 database through Wrangler.

- `.github/workflows/morning-jobs.yml` runs everything due, daily at 00:45 UTC.
- `.github/workflows/first-updates.yml` runs every hour. It first asks D1,
  through Cloudflare's API, whether a newly connected website is waiting for
  its first update, and stops in seconds when none is.

Add these repository secrets in GitHub (Settings, Secrets and variables,
Actions):

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token with **Account: D1 Edit** and
  **Workers Scripts Edit**. Wrangler's remote access runs a temporary Worker,
  so it needs both.
- `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare account id.
- `OAUTH_TOKEN_ENCRYPTION_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `SESSION_SECRET`, `PAGESPEED_API_KEY` and `APP_URL`, the same values as the
  Worker's.

Both workflows only run in the hosted copy's repository. In your own copy,
change the repository name in their `if:` lines, and the `DATABASE_ID` in
`first-updates.yml` to your database id. You can also start either one by
hand from the Actions tab.

## Updating

Apply new migrations with `pnpm db:migrate` before deploying a version that
reads new columns. A migration that removes a table goes after the deploy
instead, once no running code reads it.

### Moving an older Postgres installation to D1

Earlier versions kept their data in Postgres (usually Supabase). After
`pnpm db:migrate` has created the tables in D1, write the old data out as SQL
files:

```bash
POSTGRES_URL=postgres://... pnpm exec tsx scripts/copy-from-postgres.ts .local/d1-copy
```

Load each file in order with
`pnpm exec wrangler d1 execute athena --remote --file .local/d1-copy/000.sql`
(then `001.sql` and so on), and compare the row counts in `counts.json`. The
script never writes to Postgres. The old search term and page tables are not
copied: Athena now asks Google and Bing for those when a page needs them, so
only their daily totals carry over. The files hold your data, so keep them out
of the repository.

## The website

`marketing/` is the public website, a static Astro site deployed as its own
Worker (`cd marketing && pnpm run deploy`). Set `PUBLIC_APP_URL` to your app's
address so its sign-in buttons point there, and replace the custom domains in
`marketing/wrangler.jsonc` with your own.
