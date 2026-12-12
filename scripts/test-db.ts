import { db, dbReady } from "../src/db"
import { appUsers, workspaces } from "../src/db/schema"

/**
 * Tests write and delete rows, so they only ever run against a fresh
 * in-memory database (DATABASE=memory, set by the package.json scripts),
 * never the live one. Starts it, applies the migrations and adds two workspaces.
 */
export async function prepareTestDb() {
  if (process.env.DATABASE !== "memory") {
    throw new Error("Tests run against the in-memory database only. Use the pnpm test:* scripts.")
  }
  await dbReady
  await db.insert(appUsers).values({ email: "fixture@example.com", role: "owner" }).onConflictDoNothing()
  await db.insert(workspaces).values([
    { ownerEmail: "fixture@example.com", id: "ws_test_a", name: "Test A", slug: "test-a", domain: "example.com", isDefault: true },
    { ownerEmail: "fixture@example.com", id: "ws_test_b", name: "Test B", slug: "test-b", domain: "example.org" },
  ])
}
