/**
 * Copies one demo workspace (Brightpath by default) from a local sample
 * database into another database, owned by an existing person there and
 * marked as a sample so nothing updates, audits or checks it.
 *
 *   pnpm sample:copy --from demo|<local database url> --owner you@example.com [--slug brightpath] [--write]
 *
 * The target is DIRECT_URL (or DATABASE_URL). Without --write the copy runs
 * inside a transaction and is rolled back, so you see what would be added.
 *
 * Every row gets a fresh id and the whole copy is one transaction, so a run
 * either adds a complete workspace or nothing. Rows go in as plain inserts,
 * including metric_daily: the new workspace is checked to be empty inside the
 * same transaction, so there is no manual entry for upsertFacts() to protect.
 */
import { randomBytes } from "node:crypto"
import postgres from "postgres"

try {
  process.loadEnvFile(".env.local")
} catch {}

/** Never copied: the owner's bell, Google tokens encrypted with the demo's own key. */
const SKIP = new Set(["notifications", "google_credentials"])

/** Tables with no workspace_id, reached through the parent they belong to. */
const CHILDREN: Record<string, { column: string; parent: string }> = {
  keyword_rankings: { column: "keyword_id", parent: "keywords" },
  bing_ai_rows: { column: "import_id", parent: "bing_ai_imports" },
  competitor_snapshots: { column: "competitor_id", parent: "competitors" },
  competitor_keywords: { column: "snapshot_id", parent: "competitor_snapshots" },
  gsc_export_rows: { column: "batch_id", parent: "gsc_export_batches" },
  seo_research_runs: { column: "connection_id", parent: "seo_data_connections" },
}

/** Tables that belong to the whole installation or a person, not a workspace. */
const INSTALLATION = new Set([
  "app_users", "user_avatars", "settings", "server_request_limits", "beta_waitlist", "channels",
])

type Row = Record<string, unknown>
type Column = { name: string; serial: boolean }
type Table = { name: string; columns: Column[]; key: string | null; links: Map<string, string> }

function arg(name: string) {
  const at = process.argv.indexOf(`--${name}`)
  return at === -1 ? undefined : process.argv[at + 1]
}

function isLocal(url: string) {
  return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)
}

async function describe(sql: postgres.Sql) {
  const columns = await sql<{ table_name: string; column_name: string; column_default: string | null }[]>`
    select table_name, column_name, column_default from information_schema.columns
    where table_schema = 'public' order by table_name, ordinal_position`
  const keys = await sql<{ table_name: string; column_name: string }[]>`
    select k.table_name, k.column_name from information_schema.table_constraints c
    join information_schema.key_column_usage k using (constraint_schema, constraint_name)
    where c.table_schema = 'public' and c.constraint_type = 'PRIMARY KEY'`
  const links = await sql<{ table_name: string; column_name: string; target: string }[]>`
    select k.table_name, k.column_name, u.table_name as target
    from information_schema.referential_constraints r
    join information_schema.key_column_usage k on k.constraint_name = r.constraint_name and k.constraint_schema = r.constraint_schema
    join information_schema.constraint_column_usage u on u.constraint_name = r.unique_constraint_name and u.constraint_schema = r.unique_constraint_schema
    where k.table_schema = 'public'`
  const tables = new Map<string, Table>()
  for (const c of columns) {
    if (c.table_name.startsWith("__")) continue
    const table: Table = tables.get(c.table_name) ?? { name: c.table_name, columns: [], key: null, links: new Map() }
    table.columns.push({ name: c.column_name, serial: c.column_default?.startsWith("nextval(") ?? false })
    tables.set(c.table_name, table)
  }
  for (const k of keys) {
    const table = tables.get(k.table_name)
    if (table) table.key = k.column_name
  }
  for (const l of links) tables.get(l.table_name)?.links.set(l.column_name, l.target)
  return tables
}

/** Parents before children, so every link points at a row that is already there. */
function copyOrder(tables: Map<string, Table>) {
  const order: string[] = ["workspaces"]
  const wanted = [...tables.values()]
    .filter((t) => !SKIP.has(t.name) && t.name !== "workspaces" &&
      (t.columns.some((c) => c.name === "workspace_id") || t.name in CHILDREN))
    .map((t) => t.name)
  const unknown = [...tables.keys()].filter((name) =>
    !wanted.includes(name) && !SKIP.has(name) && !INSTALLATION.has(name) && name !== "workspaces")
  if (unknown.length) throw new Error(`Don't know how to copy: ${unknown.join(", ")}. Add them to this script.`)
  while (wanted.length) {
    const ready = wanted.findIndex((name) =>
      [...tables.get(name)!.links.values()].every((target) =>
        order.includes(target) || INSTALLATION.has(target) || target === name || !wanted.includes(target)))
    if (ready === -1) throw new Error(`Can't order: ${wanted.join(", ")}`)
    order.push(wanted.splice(ready, 1)[0])
  }
  return order
}

async function main() {
  const from = arg("from") === "demo"
    ? Object.assign(new URL("postgres://127.0.0.1:5546/postgres"), { username: "postgres", password: "postgres" }).href
    : arg("from")
  const owner = arg("owner")?.trim().toLowerCase()
  const slug = arg("slug") ?? "brightpath"
  const write = process.argv.includes("--write")
  const to = process.env.DIRECT_URL ?? process.env.DATABASE_URL
  if (!from || !owner || !to) throw new Error("Usage: pnpm sample:copy --from <local sample database> --owner <email> [--slug brightpath] [--write]")
  if (!isLocal(from)) throw new Error("The sample must come from a local database.")
  if (from === to) throw new Error("Source and target are the same database.")

  const source = postgres(from, { max: 1, onnotice: () => {} })
  const target = postgres(to, { max: 1, prepare: false, onnotice: () => {} })
  try {
    const sourceTables = await describe(source)
    const targetTables = await describe(target)
    for (const [name, table] of sourceTables) {
      const there = targetTables.get(name)?.columns.map((c) => c.name).join(",")
      if (there !== table.columns.map((c) => c.name).join(",")) {
        throw new Error(`The two databases differ in "${name}". Bring both up to date first.`)
      }
    }
    const order = copyOrder(sourceTables)

    const [workspace] = await source<{ id: string }[]>`select id from workspaces where slug = ${slug}`
    if (!workspace) throw new Error(`No workspace "${slug}" in the sample database.`)

    // Read everything first: one workspace, then each child through its parent.
    const rows = new Map<string, Row[]>()
    for (const name of order) {
      const child = CHILDREN[name]
      const parentIds = child && rows.get(child.parent)!.map((r) => String(r[sourceTables.get(child.parent)!.key!]))
      const result = name === "workspaces"
        ? await source.unsafe(`select row_to_json(t) as row from "workspaces" t where id = $1`, [workspace.id])
        : child
          ? await source.unsafe(`select row_to_json(t) as row from "${name}" t where "${child.column}" = any($1)`, [parentIds!])
          : await source.unsafe(`select row_to_json(t) as row from "${name}" t where workspace_id = $1`, [workspace.id])
      rows.set(name, result.map((r) => r.row as Row))
    }

    // Fresh ids for every text key, so nothing collides with what's there.
    const suffix = randomBytes(4).toString("hex")
    const newIds = new Map<string, Map<string, string>>()
    for (const name of order) {
      const table = sourceTables.get(name)!
      const key = table.key
      if (!key || table.columns.find((c) => c.name === key)!.serial) continue
      const map = new Map<string, string>()
      for (const row of rows.get(name)!) {
        const id = String(row[key])
        map.set(id, name === "workspaces" ? `ws_sample_${suffix}` : `${id}_${suffix}`)
      }
      newIds.set(name, map)
    }
    const workspaceId = newIds.get("workspaces")!.get(workspace.id)!

    for (const name of order) {
      const table = sourceTables.get(name)!
      for (const row of rows.get(name)!) {
        for (const column of table.columns) {
          const value = row[column.name]
          if (column.name === table.key && newIds.has(name)) row[column.name] = newIds.get(name)!.get(String(value))
          else if (column.name === "workspace_id" && value != null) row[column.name] = workspaceId
          else if (column.name === "owner_email") row[column.name] = owner
          else if (value != null && table.links.has(column.name) && newIds.has(table.links.get(column.name)!)) {
            const mapped = newIds.get(table.links.get(column.name)!)!.get(String(value))
            if (!mapped) throw new Error(`"${name}.${column.name}" points outside the workspace.`)
            row[column.name] = mapped
          }
        }
        if (name === "workspaces") Object.assign(row, { is_sample: true, is_default: false, created_at: new Date().toISOString() })
        // Placeholder secrets from the demo stay behind.
        if (name === "connections") row.credentials = null
        if (name === "seo_data_connections") Object.assign(row, { encrypted_credentials: null, login: null })
      }
    }

    await target.begin(async (tx) => {
      const [person] = await tx<{ active: boolean }[]>`select active from app_users where email = ${owner}`
      if (!person?.active) throw new Error(`${owner} isn't an active person in the target database.`)
      const [taken] = await tx`select 1 from workspaces where slug = ${slug} or id = ${workspaceId}`
      if (taken) throw new Error(`A workspace called "${slug}" already exists there.`)
      for (const name of order) {
        const list = rows.get(name)!
        if (!list.length) continue
        const columns = sourceTables.get(name)!.columns.filter((c) => !c.serial).map((c) => `"${c.name}"`).join(", ")
        for (let i = 0; i < list.length; i += 2000) {
          await tx.unsafe(
            `insert into "${name}" (${columns}) select ${columns} from json_populate_recordset(null::"${name}", $1::text::json)`,
            [JSON.stringify(list.slice(i, i + 2000))],
          )
        }
        console.log(`${name.padEnd(24)} ${list.length}`)
      }
      if (!write) throw new DryRun()
    }).catch((error) => {
      if (!(error instanceof DryRun)) throw error
      console.log("\nDry run: nothing was saved. Add --write to save it.")
    })
    if (write) console.log(`\nAdded "${slug}" as a sample workspace for ${owner}.`)
  } finally {
    await source.end()
    await target.end()
  }
}

class DryRun extends Error {}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
