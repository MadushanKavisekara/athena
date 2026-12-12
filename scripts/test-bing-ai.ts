import assert from "node:assert/strict"
import { parseBingAiCsv, summarizeBingAi } from "../src/lib/bingAi"

// By page: the total belongs to the page; the per-query rows are a sample.
const byPage = parseBingAiCsv(
  "﻿URL,Total Citations,Grounding Query,Intent,Topic,Citation Share,Citations\n" +
    "https://example.com/a,10,seo audit,Informational,SEO,30%,3\n" +
    "https://example.com/a,10,site audit,Informational,SEO,20%,2\n" +
    "https://example.com/b,4,seo audit,Informational,SEO,10%,4\n",
)
assert.ok(byPage.ok)
assert.equal(byPage.mode, "page")
const pageSummary = summarizeBingAi(byPage.mode, byPage.rows)
assert.equal(pageSummary.total, 14)
assert.deepEqual(pageSummary.pages.map((p) => [p.key, p.citations]), [
  ["https://example.com/a", 10],
  ["https://example.com/b", 4],
])
// Query figures are summed from rows, never taken from the page's total.
assert.equal(pageSummary.queries.find((q) => q.key === "seo audit")?.citations, 7)

// By query: the total belongs to the query.
const byQuery = parseBingAiCsv(
  "Grounding Query,Intent,Topic,Citation Share,Total Citations,URL,Citations\n" +
    "seo audit,Informational,SEO,30%,9,https://example.com/a,5\n" +
    "seo audit,Informational,SEO,30%,9,https://example.com/b,4\n",
)
assert.ok(byQuery.ok)
assert.equal(byQuery.mode, "query")
const querySummary = summarizeBingAi(byQuery.mode, byQuery.rows)
assert.equal(querySummary.total, 9)
assert.equal(querySummary.pages.find((p) => p.key === "https://example.com/a")?.citations, 5)

// Over time, with a title line above the header and thousands separators.
const daily = parseBingAiCsv(
  "AI Performance export\nDate,Citations,Cited pages\n2026-09-01,\"1,200\",3\n2026-09-02,30,2\n",
)
assert.ok(daily.ok)
assert.equal(daily.mode, "daily")
assert.equal(summarizeBingAi(daily.mode, daily.rows).total, 1230)

// Only a total column still works.
const totalsOnly = parseBingAiCsv("URL,Total Citations\nhttps://example.com/a,6\n")
assert.ok(totalsOnly.ok)
assert.equal(summarizeBingAi(totalsOnly.mode, totalsOnly.rows).total, 6)

assert.equal(parseBingAiCsv("Query,Clicks\nx,1\n").ok, false)
assert.equal(parseBingAiCsv("Citations,Share\n4,10%\n").ok, false)

console.log("Bing AI export checks passed.")
