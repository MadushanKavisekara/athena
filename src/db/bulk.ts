import { getTableColumns, getTableName, is, sql, SQL, type Column } from "drizzle-orm"
import { SQLiteAsyncDialect, type SQLiteTable } from "drizzle-orm/sqlite-core"
import { currentBinding } from "./index"

/**
 * Inserts many rows with few statements.
 *
 * D1 allows 100 values per statement and 1,000 statements per invocation, so
 * the usual multi-row insert would need thousands of statements for one
 * Search Console update. Instead each statement carries its rows as a single
 * JSON value and SQLite unpacks them with json_each(), about a megabyte of
 * rows at a time.
 */

type Conflict<T extends SQLiteTable> =
  | { target: Column[]; nothing: true }
  | { target: Column[]; update: (keyof T["_"]["columns"] & string)[]; where?: SQL }

const MAX_JSON_BYTES = 900_000

/** The stored value a column takes when the row leaves it out. */
function fallback(column: Column) {
  if (column.defaultFn) return column.mapToDriverValue(column.defaultFn())
  if (column.default === undefined || column.default === null) return null
  // SQL defaults here are all "now" in milliseconds, the only one schema.ts uses.
  if (is(column.default, SQL)) return Date.now()
  return column.mapToDriverValue(column.default)
}

function quote(name: string) {
  return `"${name.replace(/"/g, '""')}"`
}

/**
 * The statements that insert `rows` into `table`, ready for `db.batch` (to go
 * with a delete in one atomic step) or for `runBulk`.
 */
export function bulkInsert<T extends SQLiteTable>(
  table: T,
  rows: readonly T["$inferInsert"][],
  conflict?: Conflict<T>,
) {
  if (rows.length === 0) return []
  const columns = getTableColumns(table) as Record<string, Column>
  const keys = Object.keys(columns).filter((key) => rows.some((row) => (row as Record<string, unknown>)[key] !== undefined))
  // Columns with a default that nobody set still get it, from fallback().
  for (const [key, column] of Object.entries(columns)) {
    if (!keys.includes(key) && (column.notNull && (column.default !== undefined || column.defaultFn))) keys.push(key)
  }
  const encoded = rows.map((row) => JSON.stringify(keys.map((key) => {
    const value = (row as Record<string, unknown>)[key]
    const column = columns[key]
    if (value === undefined) return fallback(column)
    if (value === null) return null
    return column.mapToDriverValue(value)
  })))

  const names = keys.map((key) => quote(columns[key].name)).join(", ")
  const picks = keys.map((_, i) => `json_extract(value, '$[${i}]')`).join(", ")
  let tail = ""
  if (conflict) {
    const target = conflict.target.map((column) => quote(column.name)).join(", ")
    if ("nothing" in conflict) {
      tail = ` on conflict (${target}) do nothing`
    } else {
      const set = conflict.update.map((key) => `${quote(columns[key].name)} = excluded.${quote(columns[key].name)}`).join(", ")
      tail = ` on conflict (${target}) do update set ${set}`
    }
  }

  const statements: SQL[] = []
  let part: string[] = []
  let bytes = 0
  const flush = () => {
    if (!part.length) return
    const json = `[${part.join(",")}]`
    const head = sql.raw(`insert into ${quote(getTableName(table))} (${names}) select ${picks} from json_each(`)
    const where = conflict && "where" in conflict && conflict.where ? sql` where ${conflict.where}` : sql``
    // "where true" keeps SQLite from reading ON CONFLICT as part of the SELECT.
    statements.push(sql`${head}${json}) where true${sql.raw(tail)}${where}`)
    part = []
    bytes = 0
  }
  for (const row of encoded) {
    if (bytes + row.length > MAX_JSON_BYTES) flush()
    part.push(row)
    bytes += row.length + 1
  }
  flush()
  return statements
}

/** A statement for runBatch: plain SQL, or a query built with `db`. */
export type BatchStatement = SQL | { toSQL(): { sql: string; params: unknown[] } }

const dialect = new SQLiteAsyncDialect()

/**
 * Runs statements as one atomic step (D1's batch: all of them or none).
 * D1 has no open-ended transactions, so this replaces them.
 */
export async function runBatch(statements: BatchStatement[]) {
  if (statements.length === 0) return []
  const binding = currentBinding()
  const prepared = statements.map((statement) => {
    const query = is(statement, SQL) ? dialect.sqlToQuery(statement) : statement.toSQL()
    return binding.prepare(query.sql).bind(...query.params)
  })
  return binding.batch(prepared)
}
