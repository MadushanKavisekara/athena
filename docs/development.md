# Local development

[Back to the README](../README.md)

## Setup

Install dependencies, copy [`.env.example`](../.env.example) to `.env.local`,
and fill in fresh secrets. Follow [self-hosting](self-hosting.md) to create
your first owner. See [integrations](integrations.md) for Google credentials
and [deployment](deployment.md) for the hosted database.

The database is Cloudflare D1. `pnpm dev` runs the app in Cloudflare's local
runtime with a local copy of the database in `.wrangler/state`, never the live
one, and needs no Cloudflare account. Tests never touch it: each run starts a
fresh in-memory database.

```bash
pnpm install
pnpm db:migrate:local
DATABASE=local pnpm db:bootstrap your-google-email@example.com
pnpm dev
```

Open http://localhost:3000. Set `DEV_AUTH_EMAIL` in `.env.local` to an address
on the People list of the local copy to skip Google sign-in under `pnpm dev`
on localhost. This never applies to a production build.

Terminal scripts (`db:bootstrap`, `db:seed`, `sync`, `jobs:run`, `audit:run`)
choose their database with `DATABASE`: `local` (the default) is the copy
`pnpm dev` uses, `remote` is the live database on Cloudflare (run
`pnpm exec wrangler login` first, or set `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` as the morning jobs do) and `memory` is the fresh database the tests use. Set
`ATHENA_STATE_DIR` to keep a separate local copy in another folder, as the
[demo](demo.md) does.

`pnpm db:seed` optionally loads about 16 months of sample data into a database
without workspaces. It never clears existing data.

## Marketing site

The marketing site is a separate Astro project:

```bash
cd marketing
pnpm install
pnpm dev
```

## Migrations

Edit `src/db/schema.ts`, then run `pnpm db:generate` and review the generated
SQL in `migrations/`. Apply it to the local copy with `pnpm db:migrate:local`,
and to the live database with `pnpm db:migrate`. Use migrations instead of
`drizzle-kit push`. The schema is SQLite: timestamps are stored as
milliseconds, booleans as 0/1 and JSON as text.

## Commands

| Command | Does |
|---|---|
| `pnpm dev` | Development server |
| `pnpm db:generate` | Write a migration after a schema change |
| `pnpm db:migrate:local` | Apply pending migrations to the local copy |
| `pnpm db:migrate` | Apply pending migrations to the live D1 database |
| `pnpm db:bootstrap <email>` | Create the first owner and channel definitions |
| `pnpm db:seed` | Load optional sample data into an empty database |
| `pnpm test:security` | Authentication, permissions, origin and network regression checks |
| `pnpm sync` | Sync every connected source now (the morning schedule does the same) |
| `pnpm jobs:run` | Run what the morning schedule has due (GitHub Actions runs it with `DATABASE=remote`) |
| `pnpm audit:run <url>` | Run a site audit from the command line |
| `pnpm typecheck` / `pnpm lint` | Checks |
| `pnpm test:provenance` | A sync can't clobber a manual entry |
| `pnpm test:automation` | Rankings from Search Console, weekly jobs coming due, notifications |
| `pnpm test:manual-entry` | Manual entry rules |
| `pnpm test:outcomes` | Content aggregation |
| `pnpm test:posthog` | PostHog connection and daily update |
| `pnpm test:ai-search` | AI citation checks, AI Visibility, AI Overviews, weekly check |
| `pnpm test:content-board` | Writing board moves and dates |
| `pnpm test:audit` | Audit rules and scoring |
| `pnpm test:gsc-export` | Search Console ZIP parsing |
| `pnpm test:semrush` | Semrush and Ahrefs CSV parsing |
| `pnpm test:performance` | Search performance filters, comparisons, weighted metrics and missing data |
| `pnpm test:bing-ai` | Bing AI citation CSV parsing |
| `pnpm test:profile-photos` | Profile photo save, replace and remove |

Database tests run against a fresh in-memory database (`DATABASE=memory`,
set in each `test:*` script) and refuse anything else, so they never touch
live data. Tests never call Google either: Search Console answers come from a
stand-in (`setSearchConsoleStandIn()` with `fakeSearchConsole()` from
`src/lib/searchStandIn.ts`).

## Required checks

```bash
pnpm typecheck && pnpm lint && pnpm build && pnpm test:provenance
```

`pnpm dev` and `pnpm build` regenerate the route tree (`src/routeTree.gen.ts`)
and the action stubs in `src/actions/`. In a fresh checkout, run one of them
before typechecking.

See [AGENTS.md](../AGENTS.md) for the full contributor rules and
[architecture](architecture.md) for the data model.
