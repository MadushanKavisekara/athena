# Security

## Reporting a vulnerability

Please report security problems privately, not in a public issue. Use GitHub's
**Report a vulnerability** button on this repository's Security tab (private
vulnerability reporting). Include the steps to reproduce it and the version or
commit affected. Use synthetic data, and leave out real tokens, database URLs,
profile data and anything from a real installation.

You should hear back within a week. Fixes are released as normal commits, with
a note in the release once an installation can update safely.

## How Athena protects data

Everyone signs in with Google. Each person owns their workspaces, and every
page, save and API route checks that ownership on the server. With sign-up
closed, a waitlist request does not grant sign-in: the installation owner
approves or revokes people in Settings, People and sign-up. Each user can create, connect, edit and delete their own workspaces.
Workspace lists, URL lookups, actions and imports check the signed-in owner.
Operator privileges manage access only and do not bypass workspace ownership.
Google tokens belong to workspaces. Bing keys and shared presentation settings
belong to users. Reapproval restores access to retained workspaces.

Pages, actions and sensitive API endpoints verify access on the server. Account
removal is checked against the database. Connection summaries omit credential
columns. Provider tokens are encrypted with AES-256-GCM and stay server-side.
Sign-in state expires and Google connections are bound to the initiating user.
Google identity tokens must contain a verified email. Athena has no local login
passwords. Browser sessions stay in HttpOnly cookies, never local storage.
Search terms and pages that a page asked Google or Bing for are kept in the
browser (IndexedDB) until the end of the UTC day, and signing out clears
them. They are never stored in the database.

AI agents connect through `/mcp` with keys of their own, never the browser's
sign-in. A person approves each one, its keys are stored only as hashes and
expire after an hour, and disconnecting it stops them at once. An agent acts as
the person who approved it, can only be given less than they have, and can't
reach settings, connections or people. See [AI agents](docs/ai-agents.md).

`APP_URL` pins the installation's origin for OAuth and requests carrying
cookies. Browser POST endpoints check Origin. Audits and sitemap/indexing fetches
reject private and reserved addresses, recheck redirects and bound response
sizes. On Cloudflare they use Cloudflare's own fetch, which can't reach private
networks, and check each hop's address where a DNS lookup is available. On
Node they pin validated DNS results for each connection. Local performance
checks are disabled by default. Opt-in checks proxy browser requests through
the same public-address checks and block
service workers and WebSockets. Operators should also restrict network egress
to public destinations at the hosting layer.

The database is Cloudflare D1. It has no public API of its own: only the
Worker (through its binding) and Cloudflare API tokens for the account reach
it. Anyone with access to the Cloudflare account can read it, so keep that
account's access tight. The morning jobs run inside the Worker (cron
triggers and a Cloudflare Queue), so no Cloudflare API token is kept in
GitHub. Workspace isolation is enforced by application authorization.

Per-minute request limits use Cloudflare's rate limiter. Longer windows
(sign-in attempts, uploads, jobs) use atomic database counters shared by every
worker. Production
requires private sign-in/encryption configuration, uses per-request script
nonces, disables browser source maps and avoids raw exception details. Uploaded
avatars are decoded with pixel limits and re-encoded without metadata.

Run `pnpm audit` for known dependency advisories.

## Checks for contributors

Never commit `.env.local`, `.dev.vars` or database files; `.gitignore` covers
them, and `pnpm security:check` looks for credentials in tracked files. Its
pattern checks are a guardrail, not a complete secret audit.

Run `pnpm typecheck && pnpm lint && pnpm build && pnpm test:provenance` and
`pnpm test:security` and `pnpm security:check` after security changes. Database tests use only a fresh
in-memory database and never connect to the live one. Test a hosted copy's HTTPS, environment
separation, provider permissions and backups before giving access.
