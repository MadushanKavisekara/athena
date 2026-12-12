# Architecture

[Back to the README](../README.md)

Built with TanStack Start, React 19, Tailwind v4 and Tremor Raw, with Drizzle
on Cloudflare D1 (SQLite), hosted on Cloudflare Workers. The morning jobs run
on Cloudflare cron triggers and a Cloudflare Queue.

## The data model

SEO data comes from sources with different access models. Search Console
and Bing have free APIs. DataForSEO uses customer-supplied credentials and
prepaid usage. Ahrefs and Semrush have product-specific API eligibility and
public-app integration rules. Athena also supports their exports.

So every metric lands in one table with a `source` column:

```ts
type Fact = {
  workspaceId: string
  channelId: "organic_search" | "ai_search" | "bing_search"
  date: string          // YYYY-MM-DD
  metricKey: string     // clicks | impressions | position | bing_clicks | ...
  value: number
  source: "gsc" | "ga4" | "posthog" | "bing" | "csv" | "manual"
}
```

The syncs, CSV imports and the manual entry form all write through the same
`upsertFacts()` in `src/db/facts.ts`. When two sources supply the same cell the
higher-priority one wins, and **manual always wins**. A number you corrected by
hand survives the next sync instead of being silently overwritten, and the UI
marks those cells `Overridden`.

Adding a source for headline metrics is one new adapter
that emits `Fact[]`. No schema change. Adding a channel is a row in `channels`.

Ratios are never averaged. CTR is recomputed from summed clicks and
impressions (Google and Bing alike), and average position is
impression-weighted.

## External SEO research

DataForSEO research lives in `seo_research_runs`, not `metric_daily`. These
are bounded snapshots of keywords, link relationships and SERPs, not daily
headline metrics. Provider estimates never overwrite GSC or GA4 observations.

`seo_data_connections` stores encrypted credentials, last checked account
prices and a daily limit per signed-in person and workspace. Both tables are
reached only through authenticated server code. Every new
action resolves the current user and active workspace before reading or writing.
All users share one hosted database. Each workspace has an `owner_email`
referencing `app_users.email`. Users only list, open and mutate their own
workspaces, including Google connections, imports and background jobs.
Bing credentials and AI referral settings use keys scoped to the signed-in user.

An estimate creates a quoted request. Collection checks expiry, connection
revision and remaining budget, then marks the request running in one
conditional update (so two tabs can't both spend the last of the budget)
before making one provider call. Repeated submissions reuse that id.
The ledger reserves the price for the maximum requested rows and later records
the actual reported cost. Ambiguous failures retain the reservation until the
user reconciles it against provider usage. No automatic paid retry runs.

Data and the Research pages receive safe connection summaries, never credential rows.
`resolveSourceStatus()` uses a safe credential-presence marker for this source.
Disconnect clears the secret and invalidates quotes without resetting spending.

## Data coverage and attribution

**Search Console deletes data after 16 months.** Once a sync runs, this
database is the only long-term archive you have. That's why the first sync
backfills the full window, and later syncs reach back to the last day covered,
so an outage never leaves a permanent gap.

**AI traffic is limited to identifiable referrals.** When a visit has no usable
referrer, the dashboard cannot attribute it to an assistant. The app classifies
hostnames against an editable list in Settings > AI search, so its inclusion
rules are explicit. See
[Google's channel definition](https://support.google.com/analytics/answer/9756891?hl=en)
for GA4's separate rules. The AI Search page explains the limitation.

## Filtered search performance

Organic Search reads filtered Google reports through the Search Console API
using the active workspace's stored permission, with a five-minute cache for each
provider request. Unfiltered reports read the saved tables with a one-minute
cache. Cache keys include the owner and workspace, and provider keys additionally
include the property and connection-grant digest. Concurrent identical requests
are deduplicated. Refresh and manual sync invalidate the workspace tag. `loadPerformance()` checks
workspace ownership before reading credentials or making a provider request.
Country, device, query, page and appearance filters combine on the server and
apply consistently to daily totals and dimension rows. A comparison replaces
only its selected dimension, keeping other filters unchanged.

These reads never call `upsertFacts()` or write segmented values into
`metric_daily`. Only refreshed OAuth credentials and request-rate counters are
saved. The existing daily sync and its source-priority rules remain intact.
Unfiltered archived data remains available when Google is disconnected or the
requested period is outside the provider's retention window. Segmented requests
never silently fall back to unfiltered archived totals. Google, All and Bing unfiltered views use saved data, with date filtering and
period comparison. Manual-entry and import layout revalidation clears the saved
report cache. Extra dimensions stream independently from the chart and original
query/page tables, and appearance options are loaded on demand.

## Installation setup

`pnpm db:bootstrap <email>` creates the first owner and channel definitions,
without sample workspaces or provider credentials. It runs only from the
operator's terminal and cannot replace an existing owner. The welcome page
lets an authenticated user create the first workspace.

## Sign-up and workspace ownership

Signing in with Google creates an account while sign-up is open (the
default, `settings.signup:open`). With sign-up closed, the public `/waitlist`
form records a request in `beta_waitlist` and the operator approves users in
Settings > People. A removed person (`app_users.active = false`) is never
re-created by open sign-up. New users begin without workspaces and create their own.
There is no organization, team membership or shared workspace layer.

`requireWorkspaceAccess()` checks the signed-in email against workspace ownership
at mutation entry points. `getWorkspaces()` and `getWorkspaceById()` filter by the
same owner. The active cookie and submitted ids never grant access. Platform
administration does not let the operator browse another user's workspaces.
Server-only sync code processes saved connections using each workspace's owner.
D1 has no public API, only the Worker's binding; server authorization enforces
user isolation.

Every workspace must have an owner: the database refuses one without. Moving
an older Postgres installation to D1 (see [deployment](deployment.md)) keeps
existing ids and owners.
Removing a person sets `app_users.active` to false, preserving workspaces and
provider history for later reapproval.

## Workspace setup

Setup runs in a dialog, opened from the workspace switcher or Settings. Three
steps: the site, the Google properties, then rank tracking. **Every source can
be skipped**, and each one says plainly what skipping costs. Nothing is written
until the last step, so closing the dialog leaves no half-made workspace.

Connections can be changed afterwards on the **Data** page, which renders from
the same registry in `src/lib/dataSources.ts`. **The stored values decide
whether a source counts as set up**, not a status flag: `resolveSourceStatus()`
derives this in one place so the two screens cannot drift.

Sidebar ordering is stored in `settings` under a key scoped to the signed-in
person. Server actions derive that person from the session. The navigation
registry supplies labels, routes and defaults; saved preferences only supply
ordering. Unknown entries are discarded and new pages remain visible. Saving
invalidates the app layout so desktop and mobile navigation use the same order.

Turned-off pages are per workspace, in `workspaces.hidden_pages` (a list of
hrefs, cleaned by `resolveHiddenPages()`). Overview and Data are always on. The
main layout drops turned-off pages from the navigation and `TurnedOffGate`
replaces a turned-off page (and its sub-pages) with a note offering to turn it
back on. `findDueJobs()` skips the weekly audit and index check when Audits or
Indexing is off; the daily update always runs.

## Repository layout

```
src/
  app/
    (main)/            dashboard pages, one folder per sidebar item
    actions/           server actions (entry, imports, syncs, audits, ...)
    api/               sign-in callbacks, cron sync, imports, avatars
  components/          vendored Tremor Raw components (kept close to upstream)
    app/               components specific to this dashboard
  db/
    schema.ts          Drizzle schema
    facts.ts           upsertFacts, the single writer
    queries.ts         the read layer
  lib/
    constants.ts       channels, metrics, sources, AI referrer patterns
    dataSources.ts     connectable sources, drives setup and Settings, Integrations
    audit/             site audit crawler, rules and scoring
    indexing/          URL Inspection runs
    google/ bing/ posthog/   API clients
    sync/              the daily sync
    jobs/              the morning schedule, weekly audit and index check
migrations/            SQL migrations (D1)
marketing/             the Astro marketing site
scripts/               seed, sync, audit runner and tests
```

See [AGENTS.md](../AGENTS.md) for contributor rules and [development](development.md) for commands and checks.
