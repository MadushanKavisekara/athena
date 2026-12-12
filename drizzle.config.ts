import type { Config } from "drizzle-kit"

// drizzle-kit does not read .env.local on its own. Where the variables are
// already set (CI, a hosting dashboard), the file may be absent.
try {
  process.loadEnvFile(".env.local")
} catch {}

/**
 * Migrations use the session pooler (DIRECT_URL, port 5432), since the
 * transaction pooler the app uses can't run multi-statement migrations safely.
 */
export default {
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "",
  },
} satisfies Config
