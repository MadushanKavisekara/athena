import { drizzle } from "drizzle-orm/postgres-js"
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js"
import postgres from "postgres"
import * as schema from "./schema"
import { requestState } from "@/server/context"

/**
 * Postgres on Supabase.
 *
 * On Cloudflare each request opens its own connection through Hyperdrive,
 * which keeps a warm pool next to the database, and closes it after the
 * response. Workers can't share a connection between requests, so nothing is
 * kept at module level there.
 *
 * Terminal scripts (sync, seed, tests) run outside a request and keep one
 * shared client, as before. Tests set DATABASE_URL=pglite://memory to run
 * against an in-process Postgres instead, so they never touch real data. They
 * must await `dbReady` first, which applies the migrations to that empty
 * database.
 */
type Db = PostgresJsDatabase<typeof schema>

function openClient(url: string, max: number) {
  // prepare: false keeps the Supabase transaction pooler happy when a script
  // connects through it. fetch_types: false skips a type lookup per connection.
  return postgres(url, { prepare: false, fetch_types: false, max, idle_timeout: 20, connect_timeout: 10 })
}

/** One connection per request on Cloudflare, opened when first needed. */
function requestDb(): Db | null {
  const state = requestState()
  if (!state?.databaseUrl) return null
  if (!state.db) {
    // Workers allow six open connections per request; leave room for fetches.
    // Locally there is no Hyperdrive pool in front of Supabase, whose session
    // pooler takes 15 clients in all, so each request keeps to two.
    const client = openClient(state.databaseUrl, import.meta.env?.DEV ? 2 : 4)
    state.db = drizzle(client, { schema })
    state.closers.push(() => client.end({ timeout: 5 }))
  }
  return state.db as Db
}

/**
 * Scripts and tests: one shared client for the life of the process.
 *
 * max_pipeline: 0 sends one query per connection at a time. By default
 * postgres-js queues extra queries on a busy connection, and Supabase's
 * transaction pooler stalls on that until Postgres's 2 minute statement
 * timeout. Transactions need their own client with max_pipeline: 1, since
 * max_pipeline: 0 never lets `begin` claim a connection (UNSAFE_TRANSACTION).
 */
let shared: { db: Db; ready: Promise<void> } | null = null

function sharedDb() {
  if (shared) return shared
  const url = process.env.DATABASE_URL ?? ""
  if (url.startsWith("pglite:")) {
    const holder: { db?: Db } = {}
    const ready = (async () => {
      // Kept out of the Cloudflare bundle: only tests ever load it.
      const pglite = "@electric-sql/pglite"
      const driver = "drizzle-orm/pglite"
      const migrator = "drizzle-orm/pglite/migrator"
      const { PGlite } = await import(/* @vite-ignore */ pglite)
      const { drizzle: drizzlePglite } = await import(/* @vite-ignore */ driver)
      const { migrate } = await import(/* @vite-ignore */ migrator)
      const instance = drizzlePglite(new PGlite(), { schema })
      await migrate(instance, { migrationsFolder: "drizzle" })
      holder.db = instance as unknown as Db
    })()
    const db = new Proxy({} as Db, {
      get(_, key) {
        if (!holder.db) throw new Error("Await dbReady before using the test database.")
        const value = Reflect.get(holder.db, key)
        return typeof value === "function" ? value.bind(holder.db) : value
      },
    })
    shared = { db, ready }
    return shared
  }

  // No throw when DATABASE_URL is missing: postgres-js connects lazily, so
  // only queries fail.
  const timeouts = { idle_timeout: 20, connect_timeout: 10, max_lifetime: 60 * 5 }
  const client = postgres(url, { prepare: false, max: 10, ...timeouts, ...({ max_pipeline: 0 } as object) })
  const txClient = postgres(url, { prepare: false, max: 3, ...timeouts, ...({ max_pipeline: 1 } as object) })
  const db = drizzle(client, { schema })
  const txDb = drizzle(txClient, { schema })
  db.transaction = txDb.transaction.bind(txDb)
  shared = { db, ready: Promise.resolve() }
  return shared
}

function currentDb(): Db {
  return requestDb() ?? sharedDb().db
}

export const db: Db = new Proxy({} as Db, {
  get(_, key) {
    const target = currentDb()
    const value = Reflect.get(target, key)
    return typeof value === "function" ? value.bind(target) : value
  },
})

export const dbReady: Promise<void> = {
  then(resolve, reject) {
    return (requestState()?.databaseUrl ? Promise.resolve() : sharedDb().ready).then(resolve, reject)
  },
} as Promise<void>

export { schema }
