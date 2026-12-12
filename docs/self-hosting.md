# Run your own Athena

Anyone can run their own copy of Athena. You control its hosting, database,
Google OAuth project, encryption keys, provider accounts and users. The
maintainers have no built-in account or access to your installation.

## Set up

1. Clone this repository.
2. Install Node.js 22.15 or later and pnpm 10.28.2. Run `pnpm install --frozen-lockfile`.
3. Create the local copy of the database with `pnpm db:migrate:local`. The
   database is Cloudflare D1; under `pnpm dev` it lives in `.wrangler/state`
   and needs no account. You create the hosted database later, as described
   in [deployment](deployment.md).
4. Copy `.env.example` to `.env.local`. Set `APP_URL` to `http://localhost:3000`
   locally, or your exact HTTPS origin when hosted. Other hosts are rejected for
   sign-in, account connections and requests that carry cookies.
5. Generate a separate value for each of `SESSION_SECRET`,
   `OAUTH_TOKEN_ENCRYPTION_KEY` and `CRON_SECRET` using `openssl rand -base64 32`.
   Keep the encryption key backed up privately. Replacing it makes existing
   provider credentials unreadable.
6. Create your own Google Cloud project and OAuth web client. Enable Search
   Console, Analytics Data and Analytics Admin APIs. Set the client ID and
   secret in `.env.local`. Register these callback paths on your app origin:
   `/api/auth/login/callback` and `/api/auth/google/callback`.
7. Run `DATABASE=local pnpm db:bootstrap your-google-email@example.com`.
   Bootstrap creates the specified owner and channel definitions. It creates
   no workspaces or Google connections, and cannot replace an existing owner.
8. Run `pnpm dev`, sign in with that Google account and click **New workspace**.
   Connect only your own accounts. Every integration can be skipped.

For local development you can set `DEV_AUTH_EMAIL` to the bootstrapped account.
The bypass works only under `pnpm dev` on localhost. Keep that server bound to
loopback, and never expose a development server to the internet.

Google sign-in uses identity permissions. Connecting analytics separately asks
for read-only Search Console and Analytics access. If the OAuth project is in
Testing, add your account as a test user. Analytics refresh tokens expire after
seven days in that mode. Prepare your own consent screen and policies before
moving your OAuth app into production. Google describes the limits in its
[OAuth documentation](https://developers.google.com/identity/protocols/oauth2).

## Hosting

Deploy to your own Cloudflare account as described in [deployment](deployment.md).
It needs Workers Paid ($5 a month), because the morning jobs and audits need
more computing time than the free plan allows. Create the jobs queue with
`pnpm exec wrangler queues create athena-jobs`. The morning jobs then run on
Cloudflare's cron triggers, with no GitHub secrets (see
[deployment](deployment.md#the-morning-jobs)). Run
`DATABASE=remote pnpm db:bootstrap your-google-email@example.com` once to
create the owner in the hosted database. Configure the same variables with your production `APP_URL`, both Google
callback addresses and a unique cron secret. Keep development, preview and
production databases separate. `wrangler.jsonc` names the hosted copy's custom
domain and D1 database id: replace both with your own before deploying.

`PRIVACY_URL` and `TERMS_URL` are optional links to policies for your own
installation. They have no shared defaults. The optional `marketing/` site
has its own `.env.example` for your website, app and support addresses. Review
its policy text for your actual hosting and data handling before publishing it.

Audits use Google's PageSpeed Insights for performance measurement by default.
An optional `PAGESPEED_API_KEY` belongs to your own Google project. An audit
checks at most 300 sitemap pages and 1,000 links. Skip rules support ordinary
paths, `^/path` prefixes and a trailing `$` for exact matches, without arbitrary
regular expressions. Local Chrome
measurement requires explicit `AUDIT_LOCAL_CHROME=1` and network egress rules
that block private destinations. It executes the audited website's scripts in
an isolated browser context, without dashboard cookies or provider credentials.

`pnpm db:migrate` applies migrations to the hosted database and
`pnpm db:migrate:local` to the local copy. Apply all migrations before starting
a new release. Authentication fails closed if its database protections
are unavailable. Production requires a valid `APP_URL`, Google client details,
a session secret of at least 32 bytes and a 32-byte encryption key. A configured
cron secret must also contain at least 32 bytes.

Per-minute request limits use Cloudflare's rate limiter, set in
`wrangler.jsonc`. Longer windows (sign-in attempts, uploads, jobs) use atomic
database counters, so multiple workers share the same quota. On Cloudflare, `wrangler.jsonc` sets `TRUSTED_PROXY_IP_HEADER` to
`cf-connecting-ip`, which Cloudflare always overwrites. On another host, set
it only when your reverse proxy overwrites that header and direct access to
the server is blocked. Otherwise public
sign-in requests share one installation bucket. Use the hosting provider's
traffic controls for protection before requests reach the application.

D1 has no public API of its own: only your Worker (through its binding) and
Cloudflare API tokens for your account reach the database. The morning jobs
run inside the Worker, so they need no API token. Workspace ownership is
enforced by authenticated server code within one database. Never give collaborators access to your Cloudflare account,
since it can read and change the database.

## Users and data

The installation owner manages sign-up and approvals in Settings, People and sign-up. Users create private workspaces,
manage their own Google and Bing connections and delete their own workspaces.
DataForSEO credentials and research remain scoped to the signed-in person and
workspace. No other user sees these workspaces through the app.

`pnpm db:seed` is optional sample data for an empty database. It never clears
existing data and refuses when a workspace already exists. To try a clean
installation later, create another database rather than wiping a used one.

Deleting a workspace removes its connected data and stored tokens locally.
You can also revoke Athena's Google grant from your Google account settings.
Removing a person blocks their subsequent requests; it does not delete their
workspace data. The operator remains responsible for database backups and any
provider-side account deletion.

Run `pnpm security:check` before committing. It checks tracked environment and
key files and common credential patterns without printing any values.
