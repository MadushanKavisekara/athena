// Run the real app against a persistent, private sample database.
import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import EmbeddedPostgres from "embedded-postgres"
import postgres from "postgres"

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const directory = join(root, ".local", "demo")
const databaseDir = join(directory, "pgdata")
const appPort = 3200
const databasePort = 5546

async function checkPort(port) {
  const server = createServer()
  await new Promise((resolve, reject) => {
    server.once("error", () => reject(new Error(`Port ${port} is already in use. Stop the existing demo before restarting.`)))
    server.listen(port, "127.0.0.1", resolve)
  })
  await new Promise((resolve) => server.close(resolve))
}

await checkPort(appPort)
await checkPort(databasePort)
mkdirSync(directory, { recursive: true })
const secretsPath = join(directory, "secrets.json")
if (!existsSync(secretsPath)) {
  writeFileSync(secretsPath, JSON.stringify({
    encryptionKey: randomBytes(32).toString("base64"),
    sessionSecret: randomBytes(32).toString("base64"),
  }), { mode: 0o600 })
}
const secrets = JSON.parse(readFileSync(secretsPath, "utf8"))
// A throwaway local database, so its password is the embedded default.
const databaseUrl = Object.assign(new URL(`postgres://127.0.0.1:${databasePort}/postgres`), { username: "postgres", password: "postgres" }).href
const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  DIRECT_URL: databaseUrl,
  APP_URL: `http://localhost:${appPort}`,
  DEV_AUTH_EMAIL: "alex@brightpath.io",
  OAUTH_TOKEN_ENCRYPTION_KEY: secrets.encryptionKey,
  SESSION_SECRET: secrets.sessionSecret,
  HIDE_DEV_BADGE: "1",
}

const pg = new EmbeddedPostgres({
  databaseDir, user: "postgres", password: "postgres", port: databasePort,
  persistent: true, postgresFlags: ["-h", "127.0.0.1"],
  onLog: () => {},
})
let child
let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  child?.kill("SIGTERM")
  await pg.stop()
}
process.on("SIGINT", () => void stop())
process.on("SIGTERM", () => void stop())

async function run(args) {
  if (stopping) throw new Error("Demo stopped.")
  const code = await new Promise((resolve, reject) => {
    child = spawn("pnpm", args, { cwd: root, env, stdio: "inherit" })
    child.once("error", reject)
    child.once("exit", resolve)
  })
  child = undefined
  if (code !== 0 && !stopping) throw new Error(`Demo command failed: pnpm ${args.join(" ")}`)
}

try {
  if (!existsSync(join(databaseDir, "PG_VERSION"))) await pg.initialise()
  await pg.start()
  await run(["db:migrate"])
  await run(["exec", "tsx", "--import", "./scripts/server-cli.mjs", "scripts/bootstrap.ts", env.DEV_AUTH_EMAIL])
  const sql = postgres(databaseUrl, { max: 1 })
  let empty
  try {
    const [row] = await sql`select count(*)::int as count from workspaces`
    empty = row.count === 0
  } finally {
    await sql.end()
  }
  if (empty) await run(["exec", "tsx", "--import", "./scripts/server-cli.mjs", "scripts/seed.ts"])
  console.log(`\nAthena demo: http://localhost:${appPort}\nSample data is saved in .local/demo.\n`)
  await run(["dev", "--host", "127.0.0.1", "--port", String(appPort), "--strictPort"])
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await stop()
}
