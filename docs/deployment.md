# Deployment

[Back to the README](../README.md)

Athena runs on Cloudflare Workers and keeps its data in Cloudflare D1. It
needs Workers Paid ($5 a month): the morning jobs and audits need more
computing time than the free plan allows. Each
installation gets its own Worker, database, Google OAuth project and unique
secrets. Follow the
[self-hosting guide](self-hosting.md) for first-owner setup and callback paths.

1. Sign in to Cloudflare with `pnpm exec wrangler login`.
2. Create the database, with its primary copy in eastern North America:
   `pnpm exec wrangler d1 create athena --location enam`. Put its id in
   `wrangler.jsonc` (`d1_databases`, `database_id`).
3. Create the jobs queue: `pnpm exec wrangler queues create athena-jobs`.
4. Create the tables with `pnpm db:migrate`, then the first owner with
   `DATABASE=remote pnpm db:bootstrap you@example.com`.
5. Set the private settings as Worker secrets (`pnpm exec wrangler secret put NAME`):
   `APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   `OAUTH_TOKEN_ENCRYPTION_KEY`, `SESSION_SECRET` and `CRON_SECRET`, plus the
   optional `PRIVACY_URL`, `TERMS_URL` and `PAGESPEED_API_KEY`. Never reuse
   credentials from another installation.
6. `pnpm run deploy` builds and uploads the Worker, with its cron triggers
   and queue consumer.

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

The morning jobs run on Cloudflare, in the same Worker as the app. Nothing
needs setting up in GitHub.

- Two cron triggers in `wrangler.jsonc` start them. `45 0 * * *` (00:45 UTC)
  queues everything due: daily updates, weekly audits, index checks and AI
  checks. `15 * * * *` (every hour) queues only the first update of websites
  that never had a successful one.
- Each job goes on the `athena-jobs` queue (binding `JOBS`). The queue runs
  one job per message, up to five at once, and tries a failed job twice more.
- Audits and index checks started by hand (Run audit, Check pages) go through
  the same queue, because work after a response only gets about 30 seconds.
- `limits.cpu_ms` in `wrangler.jsonc` is 300000 (five minutes), which needs
  Workers Paid.

See the runs in the Cloudflare dashboard (Workers, athena, Logs) or with
`pnpm exec wrangler tail`. Scripts can still reach the live database with
`DATABASE=remote` after `pnpm exec wrangler login`.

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
