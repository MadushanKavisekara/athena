// Starts the app locally (http://localhost:3000 unless --port says otherwise)
// in Cloudflare's local runtime. Settings come from .env.local; any of them
// passed in by the caller (the sample-data demo) win. The database
// connection goes straight to DIRECT_URL, standing in for Hyperdrive's pool.
import { spawn } from "node:child_process"
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"

// Every copy shares one .dev.vars, so a second copy would swap the first
// one's address and sign-in settings out from under it. Vite refuses a second
// copy too, but only after this script has already written the file, so check
// its lock first and leave the running copy alone.
const lockDir = new URL("../node_modules/.vite/lock/", import.meta.url)
for (const file of existsSync(lockDir) ? readdirSync(lockDir) : []) {
  try {
    const lock = JSON.parse(readFileSync(new URL(file, lockDir), "utf8"))
    if (lock.command !== "dev" || !lock.pid) continue
    process.kill(lock.pid, 0)
    const where = lock.urls?.local?.[0] ?? `process ${lock.pid}`
    console.error(`Athena is already running at ${where}. Stop that copy before starting another one.`)
    process.exit(1)
  } catch {
    // A stale lock (its process has gone) or an unreadable file: carry on.
  }
}

const SETTINGS = [
  "DATABASE_URL", "DIRECT_URL", "APP_URL", "DEV_AUTH_EMAIL", "OAUTH_TOKEN_ENCRYPTION_KEY",
  "SESSION_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "CRON_SECRET",
  "PAGESPEED_API_KEY", "PRIVACY_URL", "TERMS_URL", "AUDIT_LOCAL_CHROME",
]
const envFile = new URL("../.env.local", import.meta.url)
const fileEnv = existsSync(envFile)
  ? Object.fromEntries(
      readFileSync(envFile, "utf8")
        .split("\n")
        .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/))
        .filter(Boolean)
        .map(([, key, value]) => [key, value.replace(/^"(.*)"$/, "$1")]),
    )
  : {}
const env = { ...fileEnv }
for (const key of SETTINGS) if (process.env[key]) env[key] = process.env[key]

// Wrangler reads local settings from .dev.vars (never committed).
const skip = new Set(["DATABASE_URL", "DIRECT_URL"])
writeFileSync(
  new URL("../.dev.vars", import.meta.url),
  SETTINGS.filter((key) => env[key] && !skip.has(key)).map((key) => `${key}=${JSON.stringify(env[key])}`).join("\n") + "\n",
)
const child = spawn("pnpm", ["exec", "vite", "dev", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: env.DIRECT_URL ?? env.DATABASE_URL },
})
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal))
child.on("exit", (code) => process.exit(code ?? 0))
