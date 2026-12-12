import type { Config } from "drizzle-kit"

/**
 * The database is Cloudflare D1 (SQLite). `pnpm db:generate` writes a new
 * migration into migrations/ from schema.ts; Wrangler applies them
 * (`pnpm db:migrate` for the live database, `pnpm db:migrate:local` for the
 * local copy) and records which ones ran.
 */
export default {
  schema: "./src/db/schema.ts",
  out: "./migrations",
  dialect: "sqlite",
} satisfies Config
