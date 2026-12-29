# Working in this repo

TanStack Start (Vite) · React 19 · Tailwind v4 · Drizzle + Cloudflare D1
(SQLite), hosted on Cloudflare Workers (Workers Paid), with the morning
jobs on Cloudflare cron triggers and a queue.
Read [README.md](README.md) first for the app overview, then
[docs/architecture.md](docs/architecture.md) for the data model everything else
follows from.

## Rules that matter

**All metric writes go through `upsertFacts()` in `src/db/facts.ts`.** Never
insert into `metric_daily` directly. That function enforces the source-priority
rule (manual outranks CSV outranks API), and bypassing it means a sync can
silently destroy a number someone entered by hand.

**Search terms and pages are never stored.** Athena keeps daily totals in
`metric_daily`, AI referral detail, tracked keywords' ranking history and what
people type or upload. Search terms and pages are asked of Search Console and
Bing when a page needs them, through `src/lib/searchDetail.ts` (`googleRows()`,
`bingRows()`, `getDimensionWithChange()`, `siteSearchConsole()`). Only add a
stored table for data that can't be fetched again. Tests use the stand-in
from `src/lib/searchStandIn.ts` (`setSearchConsoleStandIn()` with
`fakeSearchConsole()`), never Google.

**Never average a CTR or an average position.** CTR is recomputed from summed
clicks and impressions; position is impression-weighted. `aggregate()` in
`src/db/queries.ts` already does both, so use it rather than reducing values
yourself.

**Pages load data through server functions.** A page is a route file in
`src/routes/` whose `loader` calls a `createServerFn()` defined in the same
file. Database, auth and anything importing `@tanstack/react-start/server-only`
may only be used inside a server function's `handler`: the build strips those
bodies from the browser bundle, but a loader or component runs in both places.
Each handler checks sign-in itself (`requireUser()` and friends), because
server functions are public endpoints.

**A workspace can be shared, so check access per page.** A page's loader starts
with `getPageWorkspace("/its-href")` and a save tied to a page calls
`requirePageAccess(workspaceId, "/its-href", "edit")`. Everything else
(settings, connections, people) uses `requireWorkspaceAccess()`, which is the
owner alone. Reach connections and paid accounts through
`workspace.ownerEmail`, never the visitor's email, and wrap edit buttons in
`<EditOnly>`. Add each new save to `scripts/test-access.ts`.

**An AI agent is a person with less access.** Requests to `/mcp` set
`requestState().agent`, and `currentUser()`, `requirePageAccess()` and
`requireWorkspaceAccess()` read it, so agents pass the same checks as people.
A tool (`src/server/agents/tools.ts`) starts with `openWebsite(id, "/its-href")`
and saves only by calling the page's own action. Tools never offer visitors,
recordings, settings or anything that spends money, and tell the agent about a
problem with `AgentError`. Add each new tool to `scripts/test-agents.ts` and
[docs/ai-agents.md](docs/ai-agents.md).

**Only plain data crosses the server/client boundary.** Loaders return
serialisable values (Maps and Dates are fine), never functions or JSX. Charts
take a `format` name (`"compact"`, `"percent"`, …), not a formatter function.

**Saves live in `src/server/actions/*.ts`.** Each exported async function is
callable from the browser through one server function (`src/lib/rpc/client.ts`).
Components import them from `@/actions/<file>`, which `scripts/generate-actions.mjs`
writes (it runs before `pnpm dev` and `pnpm build`). Calling `revalidatePath()`
from `@/server/request` makes the page reload its data after the save.

**`src/components/*.tsx` is vendored Tremor Raw.** Keep it close to upstream so
it can be re-synced; lint rules are relaxed there. Our own components live in
`src/components/app/` and are held to the full rules.

**Adding a data source** means one new adapter that emits `Fact[]`, not a schema
change. Adding a channel is a row in `channels`.

**Data sources are defined once, in `src/lib/dataSources.ts`.** The setup dialog
and Settings, Integrations both render from that list. Never hardcode a source
in a component. Add it to the registry and both screens pick it up.

**Never read a source's connection status directly.** Use
`resolveSourceStatus()`, which treats the stored field values as the truth and
falls back to the connection row only for skip and auth state. Reading the raw
status lets the UI claim "Skipped" for a property the sync is actively using.

**Never render a raw percentage change.** Use `describeChange()` from
`src/lib/format.ts`. It handles the two cases a bare percentage gets wrong: a
ranking that moves 9.6 to 9.5 is "up 0.1 places", not "-1.3%", and growth from 4
to 235 is "59x", not "+5772%". It also flips the arrow for `lowerIsBetter`
metrics so the arrow means "moved up the page".

**The Overview opens with its primary cards**, without an introductory
summary. Detail pages start with their primary cards, chart, or table. Add
a summary only when it explains a risk, anomaly, or decision that the
content below does not already state.

**Never write an em-dash in copy or comments.** Use a comma, a colon, a full
stop, or parentheses. This applies to UI strings, code comments and docs alike.

**Scripts pick their database with `DATABASE`.** `memory` is a fresh
database with the migrations applied (set in the `test:*` scripts, which
refuse anything else), `local` (the default) is the copy in `.wrangler/state`
that `pnpm dev` also uses, and `remote` is the live D1 database. Never run
ad-hoc writes with `DATABASE=remote` to try something out.

**Schema changes are migrations.** Edit `schema.ts`, run `pnpm db:generate`,
read the SQL in `migrations/`, then `pnpm db:migrate:local` (and
`pnpm db:migrate` for the live database). Never `drizzle-kit push`. The schema
is SQLite: timestamps are stored as milliseconds, booleans as 0/1 and JSON as
text.

**D1 has no open-ended transactions and a 100-value limit per statement.**
Saves that must land together go through `runBatch()` in `src/db/bulk.ts` (one
atomic D1 batch). Large inserts use `bulkInsert()`, which sends the rows as
one JSON value, and long `IN` lists use `inList()` from `src/db/index.ts`
instead of drizzle's `inArray()`. A Worker invocation also stops at about
1,000 statements, so never insert or update row by row in a loop.

**Everything is behind sign-in.** `src/server/gate.ts` (run for every request
by `src/start.ts`) lets through only `/login`,
the login callback and the cron route (which checks `CRON_SECRET`).
Under `pnpm dev` on localhost, `DEV_AUTH_EMAIL` in `.env.local` skips Google
sign-in and acts as that account (it must be on the People list of the local
copy, so run `pnpm db:bootstrap` with it first). It never
applies to a production build. Use it to check pages yourself instead of asking
for a sign-in.

## Conventions

- Date range lives in the URL (`?range=28d&compare=previous`); the active
  workspace lives in a cookie.
- KPI rows use `<KpiRow caption={...}>` with `describeComparison()`, so "+2.7%"
  always has a stated baseline on screen.
- Daily charts over ~45 points pass `smooth={7}`. Search traffic has a hard
  weekly rhythm; without it the sawtooth is all you see.
- Two series with different magnitudes need `axis="right"` on the smaller one,
  or it flattens into the baseline.
- Every page sets a `pendingComponent` using `<PageSkeleton>`, shaped like the
  page and carrying its real title.
- The database is the D1 binding `DB` in `wrangler.jsonc`. `src/start.ts`
  opens a D1 session for each request, so reads can come from the copy
  nearest the visitor, and keeps a bookmark cookie (`athena_db`) so a visitor
  always sees their own saves. Terminal scripts and tests reach D1 through
  Wrangler's platform proxy (`scripts/lib/scriptDatabase.mjs`) and must await
  `dbReady` first.
- Google calls go through `src/lib/google/api.ts`, a small fetch client with
  the googleapis call shapes. The googleapis packages are far too large for a
  Worker. Node-only packages (`playwright-core`, `sharp`) never belong in
  `src/` code that a page or action reaches.
- The Worker's entry is `src/server.ts`: `fetch` (TanStack Start),
  `scheduled` (cron triggers) and `queue`. Two cron triggers in
  `wrangler.jsonc` start the morning schedule: `45 0 * * *` for everything
  due (daily updates, weekly audits, index checks, AI checks) and
  `15 * * * *` for the first update of websites that never had a successful
  one. `scheduleJobs()` in `src/server/jobs.ts` puts each job on the
  `athena-jobs` queue (binding `JOBS`), and the queue handler runs one job
  per message (`max_batch_size` 1, `max_retries` 2, `max_concurrency` 5).
  `limits.cpu_ms` is 300000, which needs Workers Paid.
- Work after a response only gets about 30 seconds on Cloudflare. Anything
  that takes minutes goes through the queue: Run audit and Check pages record
  the run at once and call `queueOrRun()` (`src/server/jobs.ts`), which sends
  an `audit-run` or `index-run` message with the `runId`. Outside Cloudflare
  (scripts, tests) it runs after the response instead.
- Website fetching for audits and indexing goes through `publicFetch()` in
  `src/lib/publicFetch.ts`. On Cloudflare it uses Cloudflare's `fetch`, which
  can't reach private networks, and still checks each hop's address where a
  DNS lookup is available. On Node it pins each socket to the checked
  address.
- Search terms and pages that a page loads after it opens (the Overview's Top
  queries card, Organic Search's tables in a plain view) come through
  `src/server/actions/searchDetail.ts`. The browser keeps a copy in IndexedDB
  until the end of the UTC day (`useBrowserCached()` in
  `src/lib/browserCache.ts`), and signing out clears it.
- Pages open from the browser's own copies, then bring themselves up to date.
  `src/lib/pageCopies.ts` (every server function call goes through its
  `fetchPageData()`) keeps page data, and the service worker `public/sw.js`
  keeps the HTML. The gate marks what may be kept (`X-Athena-Copy`: this
  build and person). Every save drops all copies, so never save outside
  `src/server/actions` without calling `useRouter().refresh()` afterwards. A
  loader answer that went wrong but isn't an error sets
  `requestState().copyable = false`. Off under `pnpm dev`; try it on a build.
  See [docs/architecture.md](docs/architecture.md#opening-pages-quickly).
- Every database question is a trip of its own (often 50 ms or more), so ask
  side by side with `Promise.all()` and use a subquery rather than waiting for
  an id. The person, their workspaces and shared ones are already being looked
  up when a loader starts (`lookUp()` in `src/server/gate.ts`). Never write
  while loading a page unless a read showed it is needed.
- Tables that can hold hundreds of rows draw with `useGrowingList()`.
- Per-minute request limits use the Workers Rate Limiting bindings
  (`RATE_20` to `RATE_300`) in `src/lib/requestLimits.ts`, with no database
  trip. Longer windows (sign-in attempts, uploads, jobs) use the
  `server_request_limits` table.
- PostHog calls go through `src/lib/posthog/api.ts`. Only the US and EU cloud
  hosts are allowed, so a saved setting can never point the server elsewhere.

## Before calling something done

```bash
pnpm typecheck && pnpm lint && pnpm build && pnpm test:provenance
```
