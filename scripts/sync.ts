import { syncAllConnected } from "../src/lib/sync/syncAll"

async function main() {
  const outcomes = await syncAllConnected()
  if (outcomes.length === 0) console.log("No connected sources.")
  for (const o of outcomes) {
    const label = `${o.workspaceName}, ${o.provider.toUpperCase()}: `
    if (o.error) console.error(label + o.error)
    else console.log(`${label}${o.written} written, ${o.skipped} kept manual`)
  }
  if (outcomes.some((o) => o.error)) process.exitCode = 1
  process.exit()
}

main().catch(() => {
  console.error("Sync failed. Check the server configuration and provider connections.")
  process.exitCode = 1
})
