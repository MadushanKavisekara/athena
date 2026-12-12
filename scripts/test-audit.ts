/**
 * Checks the audit rules, scoring, report import and "done" ticks. Pass an
 * audit-data.json from the original audit tool to also check a real report.
 *
 *   pnpm test:audit [path/to/audit-data.json]
 */
import { existsSync, readFileSync } from "node:fs"
import { isExcluded, normPath, pageType, defaultAuditConfig } from "../src/lib/audit/config"
import { doneState } from "../src/lib/audit/done"
import { parseAuditReport } from "../src/lib/audit/report"
import { resolveIssues, scorePage, summarize } from "../src/lib/audit/score"
import { auditOverview, compareAudits } from "../src/lib/audit/view"
import { buildIssues, siteIssues, sitewideRules } from "../src/lib/audit/rules"
import { extractPage } from "../src/lib/audit/crawl"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` (${detail})` : ""}`)
  if (ok) passed++
  else failed++
}

const config = { ...defaultAuditConfig("example.com"), exclude: ["/portfolio", "^/tmp-"], servicePages: ["/branding"] }

// Settings and page types
check("skips a page and everything under it", isExcluded("/portfolio", config) && isExcluded("/portfolio/x", config))
check("doesn't skip pages that only share a prefix", !isExcluded("/portfolios", config))
check("reads patterns starting with ^ as rules", isExcluded("/tmp-page", config))
check("classifies page types", pageType("/", config) === "Home" && pageType("/branding", config) === "Service" &&
  pageType("/blog/post", config) === "Blog" && pageType("/blog", config) === "Index" && pageType("/privacy-policy", config) === "Legal")
check("treats www and bare host as the same site", normPath("https://www.example.com/a/", "https://example.com", "example.com") === "/a")
check("ignores other sites", normPath("https://other.com/a", "https://example.com", "example.com") === null)

// Scoring
const scores = scorePage([
  { key: "a", id: "a", sitewide: null, sev: "crit", cat: "Content", title: "", ev: "", note: null, steps: [], where: "", also: null },
  { key: "b", id: "b", sitewide: null, sev: "med", cat: "Links", title: "", ev: "", note: null, steps: [], where: "", also: null },
])
check("scores each area from 100 down", scores.Content === 70 && scores.Links === 93 && scores.Technical === 100 && scores.all === 88, JSON.stringify(scores))

// Done ticks carry across audits
const runStart = new Date("2026-10-01T00:00:00Z")
check("a tick after the audit started counts as done", doneState(new Date("2026-10-02"), runStart) === "done")
check("a tick before a newer audit that still finds it shows as back", doneState(new Date("2026-09-25"), runStart) === "back")
check("no tick is open", doneState(undefined, runStart) === "open")

// Rules on a small hand-made page
const html = `<html><head><title>Example - a very long title that goes well past the sixty character limit</title>
<meta name="description" content=""><script type="application/ld+json">{"@type":"BlogPosting","description":"","author":{"url":"jane"}}</script></head>
<body><h1>One</h1><h1>Two</h1><article><p>Body</p><a href="https://dead.example/x">x</a><img src="/a.png"></article><a href="https://">Empty</a></body></html>`
const facts = extractPage("https://example.com/blog/post", { status: 200, finalUrl: "https://example.com/blog/post", html, bytes: html.length }, "example.com", config)
check("reads title, H1s and empty links", facts.h1.length === 2 && facts.emptyLinks === 1 && facts.title.startsWith("Example"))
check("reads BlogPosting schema and author", facts.schema.includes("BlogPosting") && facts.authorUrl === "jane" && facts.bpDesc === "")
const site = {
  host: "example.com", base: "https://example.com", framer: false, month: "2026-09",
  homeTitle: "Home", homeDesc: "Home desc", sharedH1: [], sitemapTotal: 1, sitemapLastmod: 0,
  robots: { status: 404, sitemapListed: false }, retired: [], pages: { "/blog/post": { ...facts } },
}
const issues = buildIssues("/blog/post", { ...facts }, site, null, null, {}, {})
const ids = issues.map((i) => ("sw" in i ? `sw:${i.sw}` : i.id))
check("flags a long title, missing description, 2 H1s, bad author link, no inbound links",
  ["titlelen", "sw:nodesc", "multih1", "sw:author", "sw:onelink", "emptylink"].every((id) => ids.includes(id)), ids.join(","))
const siteLevel = siteIssues(site, [], () => false).map((i) => ("sw" in i ? i.sw : i.id))
check("flags robots.txt and missing lastmod", siteLevel.includes("robots") && siteLevel.includes("lastmod"))
check("uses general wording for non-Framer sites", !sitewideRules({ host: "example.com", framer: false }).utm.steps[0].includes("Framer"))
check("uses Framer menus for Framer sites", sitewideRules({ host: "example.com", framer: true }).utm.steps[0].includes("Framer"))

// A real report, when one is passed in
const file = process.argv[2]
if (file && existsSync(file)) {
  const data = parseAuditReport(JSON.parse(readFileSync(file, "utf8")))
  check("accepts the report file", data != null)
  if (data) {
    const s = summarize(data)
    console.log(`      ${s.pagesAudited} pages, average ${s.avgScore}, ${s.openIssues} issues`)
    const page = data.pages.find((p) => p.issues.some((i) => "sw" in i))
    if (page) {
      const key = resolveIssues(page, data.sitewide).find((i) => i.sitewide)!.key
      const before = auditOverview(data, new Map(), new Date("2000-01-01"))
      const after = auditOverview(data, new Map([[key, new Date()]]), new Date("2000-01-01"))
      const uses = data.pages.filter((p) => p.issues.some((i) => "sw" in i && `sw:${i.sw}` === key)).length
      check("ticking a site-wide fix clears it on every page", before.openIssues - after.openIssues === uses)
    }
    check("comparing a report with itself finds no changes", JSON.stringify(compareAudits(data, data)) === '{"added":0,"fixed":0}')
  }
}
check("rejects a file that isn't a report", parseAuditReport({ hello: "world" }) === null)

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
