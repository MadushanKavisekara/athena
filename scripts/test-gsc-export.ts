import assert from "node:assert/strict"
import { strToU8, zipSync } from "fflate"
import { parseGscExportZip } from "../src/lib/gscExport"

const files = {
  "Chart.csv": "Date,Clicks,Impressions,CTR,Position\n2026-09-01,2,20,10%,4.5\n2026-09-02,0,10,0%,8.2\n",
  "Queries.csv": "Top queries,Clicks,Impressions,CTR,Position\nbrand,2,15,13.33%,3.2\n",
  "Pages.csv": "Top pages,Clicks,Impressions,CTR,Position\nhttps://www.example.com/,2,20,10%,4.5\n",
  "Countries.csv": "Country,Clicks,Impressions,CTR,Position\nSri Lanka,2,20,10%,4.5\n",
  "Devices.csv": "Device,Clicks,Impressions,CTR,Position\nMobile,2,20,10%,4.5\n",
  "Search appearance.csv": "Search Appearance,Clicks,Impressions,CTR,Position\n",
  "Filters.csv": "Filter,Value\nSearch type,Web\nDate,Last 3 months\n",
}

function archive(source: Record<string, string>) {
  return zipSync(Object.fromEntries(Object.entries(source).map(([name, csv]) => [name, strToU8(csv)])))
}

const parsed = parseGscExportZip(archive(files))
assert.equal(parsed.days.length, 2)
assert.equal(parsed.rows.length, 4)
assert.equal(parsed.dateFrom, "2026-09-01")
assert.equal(parsed.dateTo, "2026-09-02")
assert.deepEqual(parsed.pageHosts, ["example.com"])
assert.equal(parsed.rows.find((row) => row.dimension === "query")?.key, "brand")

assert.throws(
  () => parseGscExportZip(archive({ ...files, "Filters.csv": `${files["Filters.csv"]}Query,brand\n` })),
  /additional filters/,
)
assert.throws(
  () => parseGscExportZip(archive({ ...files, "Chart.csv": files["Chart.csv"].replace("2026-09-02", "2026-09-01") })),
  /duplicate date/,
)
assert.throws(
  () => parseGscExportZip(archive({ ...files, "Pages.csv": "Top pages,Clicks,Impressions,CTR,Position\nnot-a-url,2,20,10%,4.5\n" })),
  /invalid page URL/,
)

console.log("PASS  native Search Console ZIP parsing and validation")
