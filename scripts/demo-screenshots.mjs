// Capture the running local demo, including its saved detail views.
import { chromium } from "playwright-core"
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const directory = join(root, ".local", "demo", "screenshots")
mkdirSync(directory, { recursive: true })
const pages = [
  ["01-overview", "/"], ["02-organic-search", "/organic"], ["03-ai-search", "/ai-search"],
  ["04-content-board", "/content"], ["05-audits", "/audits"], ["06-indexing", "/indexing"],
  ["09-keywords", "/keywords"],
  ["10-keyword-rankings", "/keywords/rankings"], ["11-competitors", "/competitors"], ["12-backlinks", "/backlinks"],
  ["13-annotations", "/annotations"], ["14-keyword-explorer", "/research/keywords"],
  ["15-competitor-explorer", "/research/competitors"], ["16-backlink-explorer", "/research/backlinks"],
  ["17-serp-explorer", "/research/serp"], ["18-saved-research", "/research/saved"], ["18b-ai-visibility", "/research/ai-visibility"], ["19-integrations", "/settings/integrations"],
  ["20-settings-workspaces", "/settings"], ["21-settings-people", "/settings/people"],
  ["22-settings-ai", "/settings/ai"], ["23-settings-sidebar", "/settings/sidebar"], ["24-settings-profile", "/settings/profile"],
  ["25-content-list", "/content?view=list"], ["26-indexing-all", "/indexing?show=all"],
  ["27-competitor-comparison", "/competitors?view=all"],
  ["28-audit-page", "/audits/audit_latest/pages/blog--core-web-vitals-for-marketers"],
  ["29-audit-sitewide", "/audits/audit_latest/sitewide"], ["30-previous-audit", "/audits?run=audit_prev"],
]
const only = process.argv.slice(2)
const selected = only.length ? pages.filter(([name]) => only.some((filter) => name.includes(filter))) : pages
const executablePath = process.env.CHROME_PATH ?? (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : undefined)
const browser = await chromium.launch({ executablePath })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await context.newPage()
const results = []
let current
page.on("pageerror", (error) => current?.errors.push(error.message))
try {
  for (const [name, path] of selected) {
    current = { name, path, errors: [] }
    const response = await page.goto(`http://localhost:3200${path}`, { waitUntil: "load", timeout: 120_000 })
    current.status = response.status()
    if (!response.ok()) throw new Error(`${name} returned ${response.status()}`)
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {})
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(800)
    current.title = await page.title()
    current.text = await page.locator("main").innerText()
    if (!current.text.trim() || current.text.includes("Application error")) throw new Error(`${name} did not render`)
    await page.screenshot({ path: join(directory, `${name}.png`), fullPage: true })
    await page.screenshot({ path: join(directory, `${name}-viewport.png`) })
    results.push(current)
    console.log(`${name}: ${current.status}, ${current.errors.length} browser errors`)
  }
  // Capture citations and Bing AI data lower down the AI Search page.
  if (!only.length || only.includes("details")) {
    await page.goto("http://localhost:3200/ai-search", { waitUntil: "networkidle" })
    await page.getByText("Citation tracker", { exact: true }).evaluate((element) => element.scrollIntoView({ block: "start" }))
    await page.screenshot({ path: join(directory, "31-ai-citations-viewport.png") })
    await page.getByText("Copilot and Bing AI citations", { exact: true }).evaluate((element) => element.scrollIntoView({ block: "start" }))
    await page.screenshot({ path: join(directory, "32-bing-ai-viewport.png") })
    await page.goto("http://localhost:3200/", { waitUntil: "networkidle" })
    await page.getByRole("button", { name: /^Notifications/ }).click()
    await page.getByRole("menu").waitFor()
    await page.screenshot({ path: join(directory, "33-notifications-viewport.png") })
  }
} finally {
  if (results.length) writeFileSync(join(directory, "verification.json"), JSON.stringify(results, null, 2))
  await browser.close()
}
if (results.some((result) => result.errors.length)) process.exitCode = 1
console.log(`Screenshots: ${directory}`)
