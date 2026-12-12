import { db, dbReady } from "../src/db"
import { appUsers, workspaces } from "../src/db/schema"

/**
 * Tests write and delete rows, so they only ever run against an in-process
 * Postgres (DATABASE_URL=pglite://memory, set by the package.json scripts),
 * never Supabase. Starts it, applies the migrations and adds two workspaces.
 */
export async function prepareTestDb() {
  if (!process.env.DATABASE_URL?.startsWith("pglite:")) {
    throw new Error("Tests run against pglite only. Use the pnpm test:* scripts.")
  }
  await dbReady
  await db.insert(appUsers).values({ email: "fixture@example.com", role: "owner" }).onConflictDoNothing()
  await db.insert(workspaces).values([
    { ownerEmail: "fixture@example.com", id: "ws_test_a", name: "Test A", slug: "test-a", domain: "example.com", isDefault: true },
    { ownerEmail: "fixture@example.com", id: "ws_test_b", name: "Test B", slug: "test-b", domain: "example.org" },
  ])
}
