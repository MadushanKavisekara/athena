import assert from "node:assert/strict"
import {
  resolvePerformanceFilters,
  segmentFilters,
  fitSearchConsoleRetention,
} from "../src/lib/performanceFilters"
import {
  performanceRequest,
  toPerformanceMatrix,
  comparePerformanceRows,
  type PerformanceRequest,
} from "../src/lib/performanceData"
import {
  collectPerformance,
  performanceTotals,
} from "../src/lib/google/performance"
import { bucketSeries, rollingSeries } from "../src/lib/series"
import {
  performanceCacheScope,
  performanceCacheTag,
  deduplicatePerformanceQuery,
} from "../src/lib/google/performanceCache"
import { prepareTestDb } from "./test-db"

async function main() {
  await prepareTestDb()
  const now = new Date("2026-10-08T12:30:00Z")
  const scope = {
    ownerEmail: "one@example.com",
    workspaceId: "site-a",
    property: "sc-domain:example.com",
    refreshToken: "private-token",
  }
  const fingerprint = performanceCacheScope(scope)
  assert.equal(fingerprint.length, 64)
  for (const variant of [
    { ownerEmail: "two@example.com" },
    { workspaceId: "site-b" },
    { property: "sc-domain:other.example" },
    { refreshToken: "replacement-token" },
  ])
    assert.notEqual(
      fingerprint,
      performanceCacheScope({ ...scope, ...variant }),
      "Private provider cache includes user, workspace, site and grant"
    )
  assert.notEqual(
    performanceCacheTag(scope.ownerEmail, scope.workspaceId),
    performanceCacheTag("two@example.com", scope.workspaceId)
  )
  let fetches = 0
  const request = performanceRequest(
    resolvePerformanceFilters({ compare: "none" }, now),
    { from: "2026-09-01", to: "2026-09-02" },
    "date"
  )
  let release!: () => void
  const waiting = new Promise<void>((resolve) => {
    release = resolve
  })
  const fetch = async () => {
    fetches++
    await waiting
    return { rows: [] }
  }
  const first = deduplicatePerformanceQuery(fingerprint, fetch)
  const second = deduplicatePerformanceQuery(fingerprint, fetch)
  const pending = [first(request), second({ ...request })]
  assert.equal(
    fetches,
    1,
    "Simultaneous chart/table requests share a provider request"
  )
  const distinct = deduplicatePerformanceQuery(
    performanceCacheScope({ ...scope, workspaceId: "site-b" }),
    fetch
  )(request)
  assert.equal(fetches, 2, "Different workspaces never share requests")
  release()
  await Promise.all([...pending, distinct])
  await first(request)
  assert.equal(
    fetches,
    3,
    "Completed in-flight entries do not bypass the persistent cache's expiry"
  )
  let failures = 0
  const failed = deduplicatePerformanceQuery("failed", async () => {
    failures++
    throw new Error("provider failed")
  })
  await assert.rejects(failed(request))
  await assert.rejects(failed(request))
  assert.equal(failures, 2, "Failed requests are not retained")

  const base = {
    range: "custom",
    from: "2026-09-01",
    to: "2026-09-02",
    compare: "custom",
    compareFrom: "2026-08-01",
    compareTo: "2026-08-02",
    country: "USA",
    device: "mobile",
    page: "/blog/",
    pageOp: "contains",
    query: "brand|product",
    queryOp: "excludingRegex",
  }
  const filters = resolvePerformanceFilters(base, now)
  assert.equal(filters.engine, "google")
  assert.deepEqual(filters.errors, [])
  assert.equal(filters.compareRange.from, "2026-08-01")
  const requests: PerformanceRequest[] = []
  const report = await collectPerformance(
    async (request) => {
      requests.push(request)
      const previous = request.startDate === "2026-08-01"
      if (request.dimensions[0] === "date")
        return {
          rows: [
            {
              keys: [request.startDate],
              clicks: previous ? 1 : 10,
              impressions: 100,
              position: 10,
            },
            {
              keys: [request.endDate],
              clicks: previous ? 2 : 90,
              impressions: 900,
              position: 2,
            },
          ],
        }
      if (request.dimensions[0] === "searchAppearance")
        return {
          rows: [{ keys: ["PRODUCT_SNIPPETS"], clicks: 1, impressions: 10 }],
        }
      return {
        rows: [
          {
            keys: [previous ? "lost query" : "new query"],
            clicks: 10,
            impressions: 100,
            position: 4,
          },
        ],
      }
    },
    filters,
    now
  )
  const totals = performanceTotals(report.current)
  assert.equal(totals.clicks, 100)
  assert.equal(totals.ctr, 0.1)
  assert.equal(totals.position, 2.8)
  assert.equal(report.rows.length, 2, "Comparison includes disappeared queries")
  for (const request of requests.filter(
    (r) => r.dimensions[0] !== "searchAppearance"
  )) {
    assert.equal(
      request.aggregationType,
      "auto",
      "Page filters require page aggregation for chart and table"
    )
    assert.equal(request.type, "web")
    assert.deepEqual(
      request.dimensionFilterGroups?.[0].filters.map((f) => f.dimension),
      ["country", "device", "query", "page"]
    )
    assert.equal(
      request.dimensionFilterGroups?.[0].filters[0].expression,
      "usa"
    )
    assert.equal(
      request.dimensionFilterGroups?.[0].filters[1].expression,
      "MOBILE"
    )
    assert.equal(
      request.dimensionFilterGroups?.[0].filters[2].operator,
      "excludingRegex"
    )
  }
  assert.equal(
    report.appearances.length,
    0,
    "Appearance options are loaded only on demand"
  )
  assert.ok(
    !requests.some((request) => request.dimensions[0] === "searchAppearance"),
    "The main report does not wait for unused appearance options"
  )
  assert.ok(report.queries?.length)
  assert.ok(report.pages?.length)
  const segment = resolvePerformanceFilters(
    {
      range: "7d",
      compare: "dimension",
      compareDimension: "device",
      compareA: "MOBILE",
      compareB: "DESKTOP",
      country: "lka",
      device: "TABLET",
    },
    now
  )
  assert.deepEqual(
    segmentFilters(segment)
      .filter((r) => r.dimension === "device")
      .map((r) => r.expression),
    ["MOBILE"]
  )
  assert.deepEqual(
    segmentFilters(segment, true)
      .filter((r) => r.dimension === "device")
      .map((r) => r.expression),
    ["DESKTOP"]
  )
  assert.equal(
    performanceRequest(
      segment,
      segment.range,
      "country",
      true
    ).dimensionFilterGroups?.[0].filters.find((f) => f.dimension === "country")
      ?.expression,
    "lka"
  )
  const types = resolvePerformanceFilters(
    {
      compare: "dimension",
      compareDimension: "searchType",
      compareA: "image",
      compareB: "web",
    },
    now
  )
  assert.equal(performanceRequest(types, types.range, "date").type, "image")
  assert.equal(performanceRequest(types, types.range, "date", true).type, "web")
  const dates = await collectPerformance(
    async (request) => ({
      rows: [
        { keys: [request.startDate], clicks: 3, impressions: 10, position: 4 },
      ],
    }),
    resolvePerformanceFilters({ ...base, dimension: "date" }, now),
    now
  )
  assert.equal(
    dates.rows[0].previous?.clicks,
    3,
    "Date comparisons align by relative day"
  )
  const empty = await collectPerformance(
    async () => ({ rows: [] }),
    filters,
    now
  )
  assert.equal(
    empty.current.size,
    2,
    "Successful final responses omit zero-traffic days"
  )
  const freshFilters = resolvePerformanceFilters(
    {
      range: "custom",
      from: "2026-10-06",
      to: "2026-10-08",
      fresh: "1",
      compare: "none",
    },
    now
  )
  const fresh = await collectPerformance(
    async () => ({
      rows: [],
      metadata: { first_incomplete_date: "2026-10-07" },
    }),
    freshFilters,
    now
  )
  assert.ok(fresh.current.has("2026-10-06"))
  assert.ok(
    !fresh.current.has("2026-10-07"),
    "Unavailable preliminary dates remain gaps"
  )
  const hourlyFilters = resolvePerformanceFilters(
    { range: "24h", compare: "previous" },
    now
  )
  assert.equal(
    performanceRequest(hourlyFilters, hourlyFilters.range, "hour").dataState,
    "hourly_all"
  )
  const hourly = await collectPerformance(
    async (request) => ({
      rows:
        request.dimensions[0] === "hour"
          ? [
              {
                keys: [
                  request.startDate === hourlyFilters.range.from
                    ? "2026-10-08T04:00:00-07:00"
                    : "2026-10-07T04:00:00-07:00",
                ],
                clicks: 7,
                impressions: 70,
              },
            ]
          : [],
    }),
    hourlyFilters,
    now
  )
  assert.equal(hourly.current.size, 1)
  assert.equal(
    hourly.rows[0].previous?.clicks,
    7,
    "Hourly comparison matches the prior hour even with missing hours"
  )
  assert.equal(
    resolvePerformanceFilters(
      { range: "custom", from: "2026-02-30", to: "2026-03-01" },
      now
    ).errors.length,
    1
  )
  assert.equal(
    resolvePerformanceFilters(
      { range: "custom", from: "2000-01-01", to: "2026-03-01" },
      now
    ).errors.length,
    1
  )
  assert.ok(
    resolvePerformanceFilters(
      { compare: "custom", compareFrom: "bad", compareTo: "bad" },
      now
    ).errors.length
  )
  assert.ok(
    resolvePerformanceFilters({ country: "invalid" }, now).errors.length
  )
  assert.ok(
    resolvePerformanceFilters({ query: "x".repeat(4097) }, now).errors.length
  )
  assert.ok(
    resolvePerformanceFilters(
      {
        compare: "dimension",
        compareDimension: "device",
        compareA: "MOBILE",
        compareB: "MOBILE",
      },
      now
    ).errors.length
  )
  assert.equal(
    resolvePerformanceFilters({ searchType: "discover" }, now).dimension,
    "page"
  )
  assert.equal(
    resolvePerformanceFilters({ engine: "bing", country: "usa" }, now).engine,
    "google"
  )
  // Long filtered ranges load without the comparison Google can't serve.
  for (const range of ["365d", "16m"]) {
    const fitted = fitSearchConsoleRetention(
      resolvePerformanceFilters({ range, country: "usa" }, now),
      now
    )
    assert.equal(fitted.filters.compare, "none", `${range} drops comparison`)
    assert.ok(fitted.notice)
  }
  const clamped = fitSearchConsoleRetention(
    resolvePerformanceFilters(
      {
        range: "custom",
        from: "2025-04-01",
        to: "2026-09-01",
        compare: "none",
        country: "usa",
      },
      now
    ),
    now
  )
  assert.equal(clamped.filters.range.from, "2025-06-09")
  assert.ok(clamped.notice?.includes("9 Jun 2025"))
  const recent = resolvePerformanceFilters({ range: "90d", country: "usa" }, now)
  assert.deepEqual(fitSearchConsoleRetention(recent, now), {
    filters: recent,
    notice: null,
  })
  let calls = 0
  const unsupported = await collectPerformance(
    async () => {
      calls++
      return { rows: [] }
    },
    resolvePerformanceFilters({ searchType: "discover", query: "x" }, now),
    now
  )
  assert.ok(unsupported.error)
  assert.equal(calls, 0)
  const monthly = bucketSeries(
    [
      { date: "2026-09-01", clicks: 1, impressions: 10, ctr: 0.1, position: 2 },
      {
        date: "2026-09-02",
        clicks: 9,
        impressions: 90,
        ctr: 0.1,
        position: 10,
      },
    ],
    ["clicks", "impressions", "ctr", "position"],
    "month",
    true
  )
  assert.equal(monthly[0].ctr, 0.1)
  assert.equal(monthly[0].position, 9.2)
  assert.equal(monthly[0].clicks, 10)
  const comparedBucket = bucketSeries(
    [
      { date: "2026-09-01", clicks: 1, comparisonDate: "2026-08-01" },
      { date: "2026-09-02", clicks: 2, comparisonDate: "2026-08-02" },
    ],
    ["clicks"],
    "month",
    true
  )
  assert.equal(
    comparedBucket[0].comparisonDate,
    "2026-08-01 to 2026-08-02",
    "Bucketed exports retain comparison dates"
  )
  assert.equal(
    comparePerformanceRows(
      [{ key: "x", clicks: 1, impressions: 1, ctr: 1, position: 1 }],
      [],
      false
    )[0].previous,
    undefined
  )
  const weighted = toPerformanceMatrix([
    { keys: ["2026-09-01"], clicks: 1, impressions: 10, position: 2 },
    { keys: ["2026-09-02"], clicks: 9, impressions: 100, position: 10 },
  ])
  weighted.get("2026-09-01")!.position_impressions = {
    value: 10,
    source: "gsc",
    isOverride: false,
  }
  weighted.get("2026-09-02")!.position_impressions = {
    value: 90,
    source: "gsc",
    isOverride: false,
  }
  assert.equal(
    performanceTotals(weighted).position,
    9.2,
    "Combined engines retain Google-only position weights"
  )
  const zeroDays = bucketSeries(
    [
      {
        date: "2026-09-01",
        clicks: 10,
        impressions: 100,
        ctr: 0.1,
        position: 5,
      },
      {
        date: "2026-09-02",
        clicks: 0,
        impressions: 0,
        ctr: null,
        position: null,
      },
    ],
    ["clicks", "impressions", "ctr", "position"],
    "week",
    true
  )
  assert.equal(
    zeroDays[0].ctr,
    0.1,
    "Observed zero-impression days do not hide a bucket"
  )
  assert.equal(zeroDays[0].position, 5)
  const rolling = rollingSeries(
    [
      { date: "2026-09-01", clicks: 1, impressions: 10, ctr: 0.1, position: 2 },
      {
        date: "2026-09-02",
        clicks: 9,
        impressions: 90,
        ctr: 0.1,
        position: 10,
      },
    ],
    ["clicks", "impressions", "ctr", "position"],
    2
  )
  assert.equal(rolling[1].position__avg, 9.2)
  assert.equal(rolling[1].ctr__avg, 0.1)
  assert.equal(rolling[1].clicks__avg, 5)
  assert.equal(rolling[0].position__avg, null)
  assert.equal(
    resolvePerformanceFilters({ range: "16m", compare: "none" }, now).range
      .from,
    "2025-06-09"
  )
  assert.equal(
    resolvePerformanceFilters({ range: "7d", fresh: "1" }, now).range.to,
    "2026-10-08"
  )
  console.log(
    "Performance filters, request scoping, period and segment comparison, weighted metrics, gaps, hourly data and validation checks passed."
  )
}
// The database stand-in keeps the process open, so leave explicitly.
main().then(() => process.exit(0), (error) => {
  console.error(error)
  process.exit(1)
})
