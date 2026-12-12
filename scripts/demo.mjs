// Run the real app against a persistent, private sample database.
import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const directory = join(root, ".local", "demo")
// The demo's own local D1 database, apart from the one `pnpm dev` uses.
const stateDir = join(directory, "state")
const appPort = 3200

async function checkPort(port) {
  const server = createServer()
  await new Promise((resolve, reject) => {
    server.once("error", () => reject(new Error(`Port ${port} is already in use. Stop the existing demo before restarting.`)))
    server.listen(port, "127.0.0.1", resolve)
  })
  await new Promise((resolve) => server.close(resolve))
}

await checkPort(appPort)
mkdirSync(directory, { recursive: true })
const secretsPath = join(directory, "secrets.json")
if (!existsSync(secretsPath)) {
  writeFileSync(secretsPath, JSON.stringify({
    encryptionKey: randomBytes(32).toString("base64"),
    sessionSecret: randomBytes(32).toString("base64"),
  }), { mode: 0o600 })
}
const secrets = JSON.parse(readFileSync(secretsPath, "utf8"))
const env = {
  ...process.env,
  DATABASE: "local",
  WRANGLER_HIDE_BANNER: "true",
  ATHENA_STATE_DIR: stateDir,
  APP_URL: `http://localhost:${appPort}`,
  DEV_AUTH_EMAIL: "alex@brightpath.io",
  OAUTH_TOKEN_ENCRYPTION_KEY: secrets.encryptionKey,
  SESSION_SECRET: secrets.sessionSecret,
  HIDE_DEV_BADGE: "1",
}

let child
let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  child?.kill("SIGTERM")
}
process.on("SIGINT", () => void stop())
process.on("SIGTERM", () => void stop())

async function run(args, capture = false) {
  if (stopping) throw new Error("Demo stopped.")
  let output = ""
  const code = await new Promise((resolve, reject) => {
    child = spawn("pnpm", args, { cwd: root, env, stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit" })
    child.stdout?.on("data", (chunk) => { output += chunk })
    child.once("error", reject)
    child.once("exit", resolve)
  })
  child = undefined
  if (code !== 0 && !stopping) throw new Error(`Demo command failed: pnpm ${args.join(" ")}`)
  return output
}

try {
  const wrangler = ["exec", "wrangler", "d1"]
  await run([...wrangler, "migrations", "apply", "athena", "--local", "--persist-to", stateDir])
  await run(["exec", "tsx", "--import", "./scripts/server-cli.mjs", "scripts/bootstrap.ts", env.DEV_AUTH_EMAIL])
  const counted = await run([...wrangler, "execute", "athena", "--local", "--persist-to", stateDir, "--json", "--command", "select count(*) as count from workspaces"], true)
  const empty = JSON.parse(counted)[0].results[0].count === 0
  if (empty) await run(["exec", "tsx", "--import", "./scripts/server-cli.mjs", "scripts/seed.ts"])
  console.log(`\nAthena demo: http://localhost:${appPort}\nSample data is saved in .local/demo.\n`)
  await run(["dev", "--host", "127.0.0.1", "--port", String(appPort), "--strictPort"])
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await stop()
}
