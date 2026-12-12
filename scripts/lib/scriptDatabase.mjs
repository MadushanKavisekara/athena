// How terminal scripts and tests reach the D1 database, through Wrangler's
// platform proxy (the same stand-in `pnpm dev` uses):
//
//   memory  a fresh, empty database with the migrations applied (tests)
//   local   the local copy in .wrangler/state, shared with `pnpm dev`
//           (or in ATHENA_STATE_DIR, as the sample-data demo sets it)
//   remote  the live database on Cloudflare (needs `wrangler login`)
//
// Loaded only by src/db/index.ts outside a request, never by the Worker.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../../", import.meta.url))

/** Splits a migration file into the statements drizzle-kit marked. */
export function migrationStatements(text) {
  return text
    .split("--> statement-breakpoint")
    .map((part) => part.trim())
    .filter(Boolean)
}

export function migrationFiles() {
  const dir = `${root}migrations`
  return readdirSync(dir).filter((file) => file.endsWith(".sql")).sort().map((file) => `${dir}/${file}`)
}

/** The project's Wrangler config with the database marked remote, for `remote` mode. */
function remoteConfig() {
  const source = readFileSync(`${root}wrangler.jsonc`, "utf8")
  // Strip // comments (none sit inside strings in this file), then parse.
  const config = JSON.parse(source.replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1"))
  config.d1_databases = config.d1_databases.map((database) => ({ ...database, remote: true }))
  delete config.main
  const dir = `${root}node_modules/.cache/athena`
  mkdirSync(dir, { recursive: true })
  const path = `${dir}/wrangler.remote.json`
  writeFileSync(path, JSON.stringify(config, null, 2))
  return path
}

export async function openScriptDatabase(mode) {
  const { getPlatformProxy } = await import("wrangler")
  const proxy = await getPlatformProxy({
    configPath: mode === "remote" ? remoteConfig() : `${root}wrangler.jsonc`,
    persist: mode === "memory" ? false : process.env.ATHENA_STATE_DIR ? { path: `${process.env.ATHENA_STATE_DIR}/v3` } : true,
    remoteBindings: mode === "remote",
    envFiles: [],
  })
  const binding = proxy.env.DB
  if (!binding) throw new Error("wrangler.jsonc has no D1 database bound as DB.")
  if (mode === "memory") {
    for (const file of migrationFiles()) {
      for (const statement of migrationStatements(readFileSync(file, "utf8"))) {
        await binding.prepare(statement).run()
      }
    }
  } else if (mode === "local" && !existsSync(process.env.ATHENA_STATE_DIR ?? `${root}.wrangler/state`)) {
    console.warn("No local database yet. Run `pnpm db:migrate:local` first.")
  }
  return { binding, dispose: () => proxy.dispose() }
}
