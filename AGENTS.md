# Working in this repo

TanStack Start (Vite) · React 19 · Tailwind v4 · Drizzle + Postgres (Supabase),
hosted on Cloudflare Workers (free plan), reaching Supabase through Hyperdrive.
Read [README.md](README.md) first for the app overview, then
[docs/architecture.md](docs/architecture.md) for the data model everything else
follows from.

## Rules that matter

**All metric writes go through `upsertFacts()` in `src/db/facts.ts`.** Never
insert into `metric_daily` directly. That function enforces the source-priority
rule (manual outranks CSV outranks API), and bypassing it means a sync can
silently destroy a number someone entered by hand.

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

**`.env.local` points at the live Supabase data.** Tests run against an
in-process Postgres (`DATABASE_URL=pglite://memory`, set in the `test:*`
scripts) and refuse anything else. Never run ad-hoc writes against
`DATABASE_URL` to try something out.

**Schema changes are migrations.** Edit `schema.ts`, run `pnpm db:generate`,
read the SQL, then `pnpm db:migrate`. Never `drizzle-kit push`. A new table
also needs `ENABLE ROW LEVEL SECURITY` in its migration, or Supabase's public
API can read it.

**Postgres `sum()` and `count()` come back as strings.** Cast in SQL
(`::float8`, `::int`), as the existing queries do.

**Everything is behind sign-in.** `src/server/gate.ts` (run for every request
by `src/start.ts`) lets through only `/login`,
the login callback and the cron route (which checks `CRON_SECRET`).
Under `pnpm dev` on localhost, `DEV_AUTH_EMAIL` in `.env.local` skips Google
sign-in and acts as that account (it must be on the People list). It never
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
- Database connections are per request on Cloudflare (Workers can't share
  one between requests): `db` in `src/db/index.ts` opens one through
  Hyperdrive on first use and closes it after the response. Hyperdrive's query
  cache is off, so a save shows at once. Terminal scripts keep one shared
  client with `max_pipeline: 0` (Supabase's transaction pooler stalls
  without it) and a second client for transactions with `max_pipeline: 1`.
- Google calls go through `src/lib/google/api.ts`, a small fetch client with
  the googleapis call shapes. The googleapis packages are far too large for a
  Worker. Node-only packages (`playwright-core`, `sharp`) never belong in
  `src/` code that a page or action reaches.
- The free plan cuts long work short, so the morning jobs (daily sync, weekly
  audit and index check) run from GitHub Actions (`scripts/run-jobs.ts`,
  `.github/workflows/morning-jobs.yml`).
- PostHog calls go through `src/lib/posthog/api.ts`. Only the US and EU cloud
  hosts are allowed, so a saved setting can never point the server elsewhere.

## Before calling something done

```bash
pnpm typecheck && pnpm lint && pnpm build && pnpm test:provenance
```
