# Contributing to Athena

Thanks for helping. Bug reports, ideas, docs fixes and pull requests are all
welcome.

## Before you start

- **Bugs:** open an issue with the steps to reproduce it, what you expected
  and what happened. Screenshots help. Never paste real tokens, database URLs
  or data from someone's site.
- **Features:** open an issue first for anything bigger than a small fix, so
  we can agree on the approach before you spend time on it.
- **Security problems:** don't open a public issue. See [SECURITY.md](SECURITY.md).

## Set up

You need Node.js 22.15 or later and pnpm 10.

```bash
pnpm install
cp .env.example .env.local
```

The tests run against a fresh in-memory database, so you can run them without
any setup or accounts. To run the app itself, follow
[local development](docs/development.md) and the
[self-hosting guide](docs/self-hosting.md). `pnpm demo` starts the app with
fictional sample data and no external accounts.

## Making a change

1. Read [AGENTS.md](AGENTS.md). It holds the rules the code depends on, for
   example that every metric is written through `upsertFacts()` and that a
   CTR is never averaged.
2. Keep pull requests focused on one change. Describe what changes for
   someone using the app, and how you checked it.
3. Add or update a test in `scripts/test-*.ts` when you change how data is
   saved, imported, synced or charged.
4. Write user-facing text in plain words. No em-dashes, in copy or comments.
5. Database changes are migrations: edit `src/db/schema.ts`, run
   `pnpm db:generate`, read the SQL in `migrations/`, then apply it to your
   local copy with `pnpm db:migrate:local`.

Before you open the pull request, run:

```bash
pnpm typecheck && pnpm lint && pnpm build && pnpm security:check
```

and the test suites your change touches (`pnpm test:<name>`, listed in
[development](docs/development.md)).

## Licence

By contributing you agree that your contribution is licensed under the
GNU Affero General Public License v3.0, the project's licence (see [LICENSE](LICENSE)).
