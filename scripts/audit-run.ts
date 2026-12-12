/**
 * Runs a site audit from the command line and prints the headline numbers.
 * Handy for comparing against an older report.
 *
 *   pnpm audit:run https://example.com [config.json] [gsc.json] [out.json]
 */
import { readFileSync, writeFileSync } from "node:fs"
import { defaultAuditConfig, type AuditConfig } from "../src/lib/audit/config"
import { runAudit, type GscPageRow } from "../src/lib/audit/run"
import { summarize } from "../src/lib/audit/score"

async function main() {
  const [site, configPath, gscPath, outPath] = process.argv.slice(2)
  if (!site) throw new Error("Pass a site address")
  const config: AuditConfig = {
    ...defaultAuditConfig(site),
    site,
    ...(configPath && configPath !== "-" ? JSON.parse(readFileSync(configPath, "utf8")) : {}),
  }
  let gsc: { range: string; rows: GscPageRow[] } | null = null
  if (gscPath && gscPath !== "-") {
    const raw = JSON.parse(readFileSync(gscPath, "utf8"))
    gsc = { range: raw.range, rows: raw.rows }
  }
  let last = ""
  const started = Date.now()
  const { data, notes } = await runAudit({
    config,
    gsc,
    onProgress: (stage) => {
      const head = stage.replace(/ \(.*/, "")
      if (head !== last) console.log(`${Math.round((Date.now() - started) / 1000)}s  ${head}`)
      last = head
    },
  })
  console.log(notes)
  console.log(summarize(data))
  console.log("site-wide fixes:", Object.keys(data.sitewide).join(", "))
  if (outPath) writeFileSync(outPath, JSON.stringify(data))
}

main().catch(() => {
  console.error("Audit failed. Check the website and local configuration.")
  process.exit(1)
})
