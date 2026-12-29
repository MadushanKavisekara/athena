# Architecture

[Back to the README](../README.md)

Built with TanStack Start, React 19, Tailwind v4 and Tremor Raw, with Drizzle
on Cloudflare D1 (SQLite), hosted on Cloudflare Workers (Workers Paid). The
morning jobs run on Cloudflare too: cron triggers put each job on a
Cloudflare Queue, and the same Worker runs them.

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

## What is stored

The database keeps only what can't be fetched again:

- daily totals in `metric_daily` (written only through `upsertFacts()`),
- AI referral detail in `ai_referral_daily`,
- ranking history for tracked keywords in `keyword_rankings`, filled from
  Search Console with one regex filter for just those keywords
  (`src/db/keywordPositions.ts`),
- everything people type or upload.

Visitors, results and recordings are not stored either: `src/lib/visitors/`
asks the website's PostHog project when a page opens.

Search terms and pages are not stored. `src/lib/searchDetail.ts` asks Search
Console and Bing for them when a page needs them (`googleRows()`,
`bingRows()`, `getDimensionWithChange()`). `siteSearchConsole()` uses the
site's stored Google access, so the morning jobs and share links can use it
without a signed-in person; callers check access first. Answers are kept in
the server's memory for a few minutes. Audits, Indexing, the Keywords search
signal and Competitors ask Search Console the same way.

The sample website (`is_sample`) has no Google account. Its search terms and
pages are made up on the spot from its saved daily clicks
(`src/lib/sampleSearch.ts`). Tests use a stand-in for Search Console:
`setSearchConsoleStandIn()` with `fakeSearchConsole()` from
`src/lib/searchStandIn.ts`.

This keeps the hosted database small (about 8 MB).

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
workspaces and the ones shared with them (see below). Google connections,
imports and background jobs belong to the owner alone.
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

**Search Console deletes data after 16 months.** Athena keeps the daily
totals for good, so older history survives as totals only. Search terms and
pages reach back only as far as Search Console does (Bing keeps about six
months). That's why the first sync backfills the full window, and later syncs
reach back to the last day covered, so an outage never leaves a permanent gap.

**AI traffic is limited to identifiable referrals.** When a visit has no usable
referrer, the dashboard cannot attribute it to an assistant. The app classifies
hostnames against an editable list in Settings > AI search, so its inclusion
rules are explicit. See
[Google's channel definition](https://support.google.com/analytics/answer/9756891?hl=en)
for GA4's separate rules. The AI Search page explains the limitation.

## Opening pages quickly

Visitors can be far from the database, so Athena shows what the browser
already has and checks it with the server at the same time.

- **Opening an address.** The service worker (`public/sw.js`) answers with the
  HTML it kept last time and asks the server for the current one. The page
  then reloads its data (`startPageCopies()` in `src/lib/pageCopies.ts`).
- **Moving between pages.** The sidebar loads the other pages' data ahead.
  `fetchPageData()` answers a loader from its copy, asks the server in the
  background and reloads the page's data if the answer changed. Data is kept
  per website, so switching back to one is quick too.
- **Built files** keep the same content under the same name forever
  (`public/_headers`), so browsers never ask for them twice.

Copies live in the browser's Cache Storage for three days at most. All of them
are removed by any save, signing out, the sign-in page, connecting an account,
a sign-in that ended, a different person, and a new version of Athena. The
server decides what may be kept: `markCopy()` in `src/server/gate.ts` marks
successful pages and page data of a signed-in person with the build and an
unreadable form of their email. Share links, agents, saves and sign-in steps
are never kept. Access is still checked on the server for every request; a
person who loses access may see the copy they had for the moment until the
server answers. `pnpm test:page-copies` covers these rules.

If the worker ever has to go, publish a `public/sw.js` that calls
`self.registration.unregister()`: browsers check that file on every visit.

## Filtered search performance

Organic Search reads filtered Google reports through the Search Console API
using the active workspace's stored permission, with a five-minute cache for each
provider request. A filtered view asks Google for everything at once.
Unfiltered reports read the saved daily totals with a one-minute cache. Their
search term and page tables load after the page, from the browser, through
`src/server/actions/searchDetail.ts`, and the browser keeps a copy in
IndexedDB until the end of the UTC day (`src/lib/browserCache.ts`). The
Overview's Top queries card works the same way. Signing out clears the copy.
Share links fetch live on the server. Cache keys include the owner and workspace, and provider keys additionally
include the property and connection-grant digest. Concurrent identical requests
are deduplicated. Refresh and manual sync invalidate the workspace tag. `loadPerformance()` checks
workspace ownership before reading credentials or making a provider request.
Country, device, query, page and appearance filters combine on the server and
apply consistently to daily totals and dimension rows. A comparison replaces
only its selected dimension, keeping other filters unchanged.

These reads never call `upsertFacts()` or write segmented values into
`metric_daily`. Only refreshed OAuth credentials and request-rate counters are
saved. The existing daily sync and its source-priority rules remain intact.
Saved daily totals remain available when Google is disconnected or the
requested period is outside the provider's retention window. Search terms and
pages do not, since they are never stored. Segmented requests never silently
fall back to unfiltered saved totals. Google, All and Bing unfiltered views use
the saved daily totals, with date filtering and period comparison. Manual-entry and import layout revalidation clears the saved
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

### Sharing a workspace

`workspace_members` lists who a workspace is shared with, by email: a `level`
(`view` or `edit`) and `pages`, the hrefs they can open (null means every page,
including ones added later; `/research` covers all research tools). The owner is
never listed. The email needs no account: an invite is enough to create one at
sign-in, even while sign-up is closed. While it is closed, only the
installation owner can invite someone new, and nobody can bring back a removed
person this way.

The rules live in `src/lib/access.ts` (plain functions, used on the server and
to hide buttons). On the server:

- `requireWorkspaceAccess()` is the owner alone. It is the default for anything
  new: settings, connections, people, imports.
- `requirePageAccess(workspaceId, page, "view" | "edit")` also lets in people
  the page is shared with. Use the returned workspace's `ownerEmail` to reach
  connections and the DataForSEO balance, never the visitor's own email.
- A page's loader starts with `getPageWorkspace("/its-href")`, which is null
  when the page isn't shared. `getActiveWorkspace()` is for Settings and is
  null in a shared workspace.
- `buildOverview()` leaves out the numbers of pages that aren't shared.
- `publicWorkspace()` strips secrets and connection details before a shared
  workspace reaches the browser.

In the browser, `<EditOnly>`, `<OwnerOnly>` and `useCanEdit()`
(`src/components/app/Access.tsx`) hide what wouldn't work, and `Link` drops
links to pages that aren't shared. **Preview** sets a cookie that narrows the
owner's own access; it can only take away, so it isn't signed, and saves are
refused while it is on. `pnpm test:access` tries every save as each kind of person.


Every mutation entry point calls one of the two checks above. `getWorkspaces()` and `getWorkspaceById()` filter by the
same owner. The active cookie and submitted ids never grant access. Platform
administration does not let the operator browse another user's workspaces.
Server-only sync code processes saved connections using each workspace's owner.
D1 has no public API of its own. Only the Worker's binding and Cloudflare API
tokens for the account (such as the one the morning jobs use) reach it;
server authorization enforces user isolation.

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
  server.ts            the Worker: pages, cron triggers and the jobs queue
  server/jobs.ts       schedules the morning jobs and runs each queued one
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
    keywordPositions.ts  tracked keywords' positions from Search Console
  lib/
    constants.ts       channels, metrics, sources, AI referrer patterns
    dataSources.ts     connectable sources, drives setup and Settings, Integrations
    searchDetail.ts    search terms and pages, asked of Google and Bing
    pageCopies.ts      the browser's copies of pages and their data
    browserCache.ts    the browser's copy of search detail for the day
    audit/             site audit crawler, rules and scoring
    indexing/          URL Inspection runs
    google/ bing/ posthog/   API clients
    sync/              the daily sync
    jobs/              the morning schedule, weekly audit and index check
migrations/            SQL migrations (D1)
marketing/             the Astro marketing site
scripts/               seed, sync, audit runner and tests
.github/workflows/     checks
```

See [AGENTS.md](../AGENTS.md) for contributor rules and [development](development.md) for commands and checks.
