/**
 * One-off move from the old Postgres database to D1.
 *
 * Reads every table the app knows (schema.ts) from Postgres at
 * POSTGRES_URL, converts the values to how D1 stores them (timestamps as
 * milliseconds, true/false as 1/0, JSON as text) and writes SQL files of
 * inserts into the folder given as the first argument. Load them with
 *
 *   wrangler d1 execute athena --remote --file <folder>/<file>.sql
 *
 * after `pnpm db:migrate` has created the tables. Nothing is written to
 * Postgres. The files hold your data, so keep them out of the repository.
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { getTableColumns, getTableName, type Column } from "drizzle-orm"
import { SQLiteTable } from "drizzle-orm/sqlite-core"
import postgres from "postgres"
import * as schema from "../src/db/schema"

/** Parents before children, so foreign keys hold as rows arrive. */
const ORDER = [
  "app_users", "user_avatars", "beta_waitlist", "settings", "channels", "workspaces",
  "connections", "google_credentials", "metric_daily", "gsc_query_daily", "gsc_page_daily",
  "bing_search_stats", "ai_referral_daily", "bing_ai_imports", "bing_ai_rows", "keywords",
  "keyword_rankings", "backlink_snapshots", "ai_citations", "content_items", "custom_fields",
  "import_column_memory", "audit_runs", "audit_done", "index_runs", "index_pages",
  "competitors", "competitor_snapshots", "competitor_keywords", "annotations",
  "notifications", "sync_runs", "imports", "gsc_export_batches", "gsc_export_rows",
  "seo_data_connections", "seo_research_runs", "server_request_limits",
]

/** D1 refuses statements longer than 100 KB. */
const MAX_STATEMENT = 90_000
/** Keeps each file small enough to upload comfortably. */
const MAX_FILE = 40_000_000

/** The value as D1 stores it: timestamps as milliseconds, true/false as 1/0, JSON as text. */
function stored(column: Column, value: unknown): unknown {
  if (value === null || value === undefined) return null
  return column.mapToDriverValue(value)
}

function literal(value: unknown): string {
  if (value === null || value === undefined) return "NULL"
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL"
  if (typeof value === "bigint") return value.toString()
  return `'${String(value).replace(/'/g, "''")}'`
}

/** Long text (a whole site audit) arrives in pieces this size. */
const PIECE = 40_000

async function main() {
  const out = process.argv[2]
  const url = process.env.POSTGRES_URL
  if (!out || !url) throw new Error("Usage: POSTGRES_URL=... tsx scripts/copy-from-postgres.ts <output folder>")
  mkdirSync(out, { recursive: true })

  const tables = new Map<string, SQLiteTable>()
  for (const value of Object.values(schema)) {
    if (value instanceof SQLiteTable) tables.set(getTableName(value), value)
  }
  const missing = [...tables.keys()].filter((name) => !ORDER.includes(name))
  if (missing.length) throw new Error(`Add these tables to ORDER: ${missing.join(", ")}`)

  const sql = postgres(url, { max: 1, prepare: false })
  let fileIndex = 0
  let file: string[] = []
  let fileBytes = 0
  const counts: Record<string, number> = {}
  const flushFile = () => {
    if (!file.length) return
    const name = `${out}/${String(fileIndex++).padStart(3, "0")}.sql`
    writeFileSync(name, `PRAGMA defer_foreign_keys = true;\n${file.join("\n")}\n`)
    file = []
    fileBytes = 0
  }
  const add = (statement: string) => {
    if (fileBytes + statement.length > MAX_FILE) flushFile()
    file.push(statement)
    fileBytes += statement.length + 1
  }

  for (const name of ORDER) {
    const table = tables.get(name)
    if (!table) continue
    const columns = Object.values(getTableColumns(table)) as Column[]
    const key = columns.find((c) => c.primary)
    const names = columns.map((c) => `"${c.name}"`).join(", ")
    const head = `INSERT INTO "${name}" (${names}) VALUES `
    let rows: string[] = []
    let bytes = head.length
    const flush = () => {
      if (rows.length) add(`${head}${rows.join(",")};`)
      rows = []
      bytes = head.length
    }
    counts[name] = 0
    // Postgres reads in pages so a large table never sits in memory at once.
    const cursor = sql.unsafe(`SELECT ${columns.map((c) => `"${c.name}"`).join(", ")} FROM "${name}"`).cursor(2000)
    for await (const page of cursor) {
      for (const row of page) {
        const values = columns.map((c) => stored(c, row[c.name]))
        // A value too long for one statement starts empty and is appended to
        // in pieces after the row is in.
        const pieces: { column: Column; text: string }[] = []
        values.forEach((value, i) => {
          if (typeof value === "string" && value.length > PIECE && key) {
            pieces.push({ column: columns[i], text: value })
            values[i] = ""
          }
        })
        const tuple = `(${values.map(literal).join(", ")})`
        if (bytes + tuple.length + 1 > MAX_STATEMENT) flush()
        rows.push(tuple)
        bytes += tuple.length + 1
        counts[name]++
        if (pieces.length) {
          flush()
          for (const { column, text } of pieces) {
            for (let at = 0; at < text.length; at += PIECE) {
              add(`UPDATE "${name}" SET "${column.name}" = "${column.name}" || ${literal(text.slice(at, at + PIECE))} WHERE "${key!.name}" = ${literal(stored(key!, row[key!.name]))};`)
            }
          }
        }
      }
    }
    flush()
  }
  flushFile()
  await sql.end()
  writeFileSync(`${out}/counts.json`, JSON.stringify(counts, null, 2))
  console.log(`Wrote ${fileIndex} files. Rows per table are in counts.json.`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
