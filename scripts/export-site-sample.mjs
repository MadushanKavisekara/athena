// Copy the demo's page data into the website, so the live product window on
// athenaco.site shows exactly what the app shows for Brightpath.
//
// Needs `pnpm demo` running (http://localhost:3200). Each page is opened
// through the app's own router, and the data its loader returned is saved as
// JSON in marketing/src/demo/sample/, one file per address, so the website
// loads each page's data only when it's opened. Run it again after changing a
// page.
import { chromium } from "playwright-core"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const out = join(root, "marketing", "src", "demo", "sample")
const base = process.env.DEMO_URL ?? "http://localhost:3200"

/** Every address the website's product window can open, with its route id. */
const pages = [
  ["/", "/_main/"],
  ["/?range=7d", "/_main/"],
  ["/?range=90d", "/_main/"],
  ["/?range=180d", "/_main/"],
  ["/?range=365d", "/_main/"],
  ["/?range=16m", "/_main/"],
  ["/?compare=year", "/_main/"],
  ["/organic", "/_main/organic"],
  ["/ai-search", "/_main/ai-search"],
  ["/ai-search?range=7d", "/_main/ai-search"],
  ["/ai-search?range=90d", "/_main/ai-search"],
  ["/ai-search?range=180d", "/_main/ai-search"],
  ["/ai-search?range=365d", "/_main/ai-search"],
  ["/ai-search?range=16m", "/_main/ai-search"],
  ["/content", "/_main/content"],
  ["/keywords", "/_main/keywords/"],
  ["/keywords/rankings", "/_main/keywords/rankings"],
  ["/audits", "/_main/audits/"],
  ["/indexing", "/_main/indexing"],
]

/** "/ai-search?range=7d" is saved as ai-search-range-7d.json and "/" as overview.json. */
export function fileName(href) {
  return href.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "overview"
}

const executablePath =
  process.env.CHROME_PATH ??
  (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : undefined)
const browser = await chromium.launch({ executablePath })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()

try {
  await page.goto(`${base}/`, { waitUntil: "networkidle", timeout: 120_000 })
  const result = { shell: null, pages: {} }
  for (const [href, routeId] of pages) {
    const data = await page.evaluate(
      async ({ href, routeId }) => {
        const router = window.__TSR_ROUTER__
        if (!router) throw new Error("The demo's router isn't reachable. Is this a development build?")
        await router.navigate({ href })
        await router.load()
        // Dates, Maps and Sets don't survive JSON on their own: tag them.
        const pack = (value) => {
          if (value instanceof Date) return { $date: value.toISOString() }
          if (value instanceof Map) return { $map: [...value].map(([k, v]) => [pack(k), pack(v)]) }
          if (value instanceof Set) return { $set: [...value].map(pack) }
          if (Array.isArray(value)) return value.map(pack)
          if (value && typeof value === "object") {
            return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, pack(v)]))
          }
          return value
        }
        const matches = router.state.matches
        const match = matches.find((m) => m.routeId === routeId)
        if (!match) throw new Error(`${href} opened ${matches.at(-1)?.routeId}, not ${routeId}`)
        return {
          shell: pack(matches.find((m) => m.routeId === "/_main")?.loaderData ?? null),
          page: pack(match.loaderData ?? null),
        }
      },
      { href, routeId },
    )
    result.shell ??= data.shell
    result.pages[href] = data.page
    console.log(`${href}: ${JSON.stringify(data.page).length.toLocaleString()} characters`)
  }
  // Always the fictional sample person, whoever ran the demo.
  if (result.shell?.user) result.shell.user = { ...result.shell.user, email: "alex@brightpath.io" }
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, "shell.json"), JSON.stringify(result.shell))
  for (const [href, data] of Object.entries(result.pages)) {
    writeFileSync(join(out, `${fileName(href)}.json`), JSON.stringify(data))
  }
  console.log(`Saved ${Object.keys(result.pages).length} pages in ${out}`)

  // Pictures of the Overview in both themes, for the closing section.
  const shots = join(root, "marketing", "public", "app")
  mkdirSync(shots, { recursive: true })
  for (const theme of ["dark", "light"]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
    await context.addCookies([{ name: "athena_theme", value: theme, url: base }])
    const shot = await context.newPage()
    await shot.goto(`${base}/`, { waitUntil: "networkidle", timeout: 120_000 })
    await shot.evaluate(() => document.fonts.ready)
    await shot.waitForTimeout(800)
    await shot.screenshot({ path: join(shots, `overview-${theme}.jpg`), type: "jpeg", quality: 82 })
    await context.close()
  }
  console.log(`Saved pictures in ${shots}`)
} finally {
  await browser.close()
}
