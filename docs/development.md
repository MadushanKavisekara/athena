# Local development

[Back to the README](../README.md)

## Setup

Install dependencies, copy [`.env.example`](../.env.example) to `.env.local`,
and configure your own database URLs and fresh secrets. Follow
[self-hosting](self-hosting.md) to create your first owner. See [integrations](integrations.md)
for Google credentials and [deployment](deployment.md) for database connection
settings.

Use a separate database for development, never the one a live installation
uses. Tests never touch it: they run against an in-process Postgres.

```bash
pnpm install
pnpm db:migrate
pnpm db:bootstrap your-google-email@example.com
pnpm dev
```

Open http://localhost:3000. Set `DEV_AUTH_EMAIL` in `.env.local` to an address
on the People list to skip Google sign-in under `pnpm dev` on localhost. This
never applies to a production build.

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
SQL in `drizzle/`. Run `pnpm db:migrate` against the intended database through
`DIRECT_URL`. Each new table needs `ENABLE ROW LEVEL SECURITY` in its migration.
Use migrations instead of `drizzle-kit push`.

## Commands

| Command | Does |
|---|---|
| `pnpm dev` | Development server |
| `pnpm db:generate` | Write a migration after a schema change |
| `pnpm db:migrate` | Apply pending migrations to Supabase |
| `pnpm db:bootstrap <email>` | Create the first owner and channel definitions |
| `pnpm db:seed` | Load optional sample data into an empty database |
| `pnpm test:security` | Authentication, permissions, origin and network regression checks |
| `pnpm db:studio` | Browse the database |
| `pnpm sync` | Sync every connected source now (the morning schedule does the same) |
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

Database tests run against an in-process Postgres (`pglite://memory`) and
refuse anything else, so they never touch live data.

## Required checks

```bash
pnpm typecheck && pnpm lint && pnpm build && pnpm test:provenance
```

`pnpm dev` and `pnpm build` regenerate the route tree (`src/routeTree.gen.ts`)
and the action stubs in `src/actions/`. In a fresh checkout, run one of them
before typechecking.

See [AGENTS.md](../AGENTS.md) for the full contributor rules and
[architecture](architecture.md) for the data model.
