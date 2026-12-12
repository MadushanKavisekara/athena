import { getTableColumns, sql, type Column, type SQL, type SQLWrapper, type Table } from "drizzle-orm"
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1"
import * as schema from "./schema"
import { requestState } from "@/server/context"

/**
 * Cloudflare D1 (SQLite).
 *
 * On Cloudflare each request (and each scheduled run) carries the database
 * binding in its request state, opened as a D1 session so reads can come from
 * the copy closest to the visitor while saves go to the primary. See
 * src/start.ts.
 *
 * Terminal scripts and tests run outside a request. They reach the database
 * through Wrangler's local stand-in (`DATABASE=memory` for tests, `local` for
 * the copy `pnpm dev` uses) or, with `DATABASE=remote`, the live database.
 * They must await `dbReady` first.
 */
export type Db = DrizzleD1Database<typeof schema>

/** The binding as Workers hand it over: a database or one of its sessions. */
export type D1Like = Pick<D1Database, "prepare" | "batch">

const drizzled = new WeakMap<object, Db>()

function wrap(binding: D1Like): Db {
  let instance = drizzled.get(binding)
  if (!instance) {
    instance = drizzle(binding as D1Database, { schema })
    drizzled.set(binding, instance)
  }
  return instance
}

/* ------------------------------------------------------------------ */
/* Scripts and tests                                                    */
/* ------------------------------------------------------------------ */

type ScriptDb = { db?: Db; binding?: D1Like; ready: Promise<void>; dispose?: () => Promise<void> }
let script: ScriptDb | null = null

/** Which database a script talks to. Tests always use a fresh one in memory. */
function scriptMode() {
  const mode = process.env.DATABASE ?? "local"
  if (mode !== "memory" && mode !== "local" && mode !== "remote") {
    throw new Error("DATABASE must be memory, local or remote.")
  }
  return mode
}

function scriptDb() {
  if (script) return script
  const holder: ScriptDb = { ready: Promise.resolve() }
  holder.ready = (async () => {
    // Kept out of the Cloudflare bundle: only terminal scripts load it.
    const helper = "../../scripts/lib/scriptDatabase.mjs"
    const { openScriptDatabase } = await import(/* @vite-ignore */ helper)
    const opened = await openScriptDatabase(scriptMode())
    holder.binding = opened.binding
    holder.db = wrap(opened.binding)
    holder.dispose = opened.dispose
  })()
  script = holder
  return script
}

/** Lets a script exit: closes Wrangler's local stand-in. */
export async function closeDb() {
  if (!script) return
  await script.ready.catch(() => {})
  await script.dispose?.()
  script = null
}

/** The D1 binding (or session) in use: the request's, or the script's. */
export function currentBinding(): D1Like {
  const binding = requestState()?.database
  if (binding) return binding
  const held = scriptDb()
  if (!held.binding) throw new Error("Await dbReady before using the database from a script.")
  return held.binding
}

function currentDb(): Db {
  return wrap(currentBinding())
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
    return (requestState()?.database ? Promise.resolve() : scriptDb().ready).then(resolve, reject)
  },
} as Promise<void>

/**
 * D1 accepts at most 100 values per statement, so long inserts and long
 * `inArray` lists go in slices. `perItem` is how many values one row or
 * entry uses.
 */
export function slices<T>(items: readonly T[], perItem = 1): T[][] {
  const size = Math.max(1, Math.floor(99 / Math.max(1, perItem)))
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** Rows of `table` that fit in one insert: every column may take a value. */
export function insertSlices<T>(table: Table, rows: readonly T[]): T[][] {
  return slices(rows, Object.keys(getTableColumns(table)).length)
}

/**
 * `column IN (list)` for a list of any length: the list travels as one JSON
 * value, where inArray() would bind one value per item and D1 allows 100.
 */
export function inList(column: Column | SQL | SQLWrapper, values: readonly (string | number)[]): SQL {
  return sql`${column} in (select value from json_each(${JSON.stringify(values)}))`
}

export { schema }
