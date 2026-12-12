import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { getActiveWorkspace } from "@/lib/workspace"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"
import {
  resolvePerformanceFilters,
  fitSearchConsoleRetention,
  needsLiveGoogle,
  spanDays,
  SEARCH_TYPES,
  type PerformanceFilters as Filters,
} from "@/lib/performanceFilters"
import {
  loadPerformance,
  loadPerformanceBreakdown,
  performanceTotals,
  countryOptions,
  dimensionLabel,
} from "@/lib/google/performance"
import {
  toSeries,
  sourcesFor,
  getAnnotations,
  type SeriesPoint,
} from "@/db/queries"
import { withComparison } from "@/lib/series"
import { formatRange } from "@/lib/dates"
import { getLatestGscExport } from "@/db/gscExport"
import { OrganicPage } from "@/components/app/pages/OrganicPage"

const KEYS = [
  "clicks",
  "impressions",
  "ctr",
  "position",
  "position_impressions",
]

/** Row labels for a table: country names, device names, times in PT. */
function rowLabels(
  rows: { key: string }[],
  dimension: string,
  hourly: boolean,
) {
  return Object.fromEntries(
    rows.map((row) => [
      row.key,
      hourly
        ? `${new Date(row.key).toLocaleString("en-GB", { timeZone: "America/Los_Angeles" })} PT`
        : dimensionLabel(dimension, row.key),
    ]),
  )
}

/** The chart, the top tables, striking distance and imported breakdowns. */
async function performanceView(
  workspaceId: string,
  site: string,
  requested: Filters,
) {
  const { filters, notice } = needsLiveGoogle(requested)
    ? fitSearchConsoleRetention(requested)
    : { filters: requested, notice: null }
  const querySupported = ![
    filters.searchType,
    ...(filters.compare === "dimension" &&
    filters.compareDimension === "searchType"
      ? [filters.compareA, filters.compareB]
      : []),
  ].some((type) => ["discover", "googleNews"].includes(type))
  const report = await loadPerformance(workspaceId, {
    ...filters,
    dimension: querySupported ? "query" : "page",
  })
  const compare = filters.compare !== "none"
  const positionAvailable = filters.engine !== "bing" && querySupported
  const engineName = { all: "Google and Bing", google: "Google", bing: "Bing" }[
    filters.engine
  ]
  if (report.error) return { error: report.error } as const

  const comparisonLabel =
    filters.compare === "dimension"
      ? filters.compareDimension === "searchType"
        ? SEARCH_TYPES[filters.compareB as keyof typeof SEARCH_TYPES]
        : dimensionLabel(filters.compareDimension, filters.compareB)
      : filters.comparisonLabel
  const currentLabel =
    filters.compare === "dimension"
      ? filters.compareDimension === "searchType"
        ? SEARCH_TYPES[filters.compareA as keyof typeof SEARCH_TYPES]
        : dimensionLabel(filters.compareDimension, filters.compareA)
      : formatRange(filters.range)
  // Period labels read as part of the sentence; segment names keep their case.
  const comparisonPhrase =
    filters.compare === "dimension"
      ? comparisonLabel
      : comparisonLabel.charAt(0).toLowerCase() + comparisonLabel.slice(1)
  const context = `${site} · ${engineName} · ${filters.range.from} to ${filters.range.to} · ${filters.searchType}${filters.filters.map((filter) => ` · ${filter.dimension} ${filter.operator} ${filter.expression}`).join("")}`
  const series = (
    matrix: typeof report.current,
    range: typeof filters.range,
  ): SeriesPoint[] => {
    if (!filters.hourly)
      return toSeries(matrix, KEYS, range).map((point) => ({
        ...point,
        position: point.position === 0 ? null : point.position,
      }))
    const end =
      (report.hourEnd ?? 0) - (matrix === report.previous ? 24 * 3600_000 : 0)
    return Array.from({ length: 24 }, (_, i) => {
      const date = new Date(end - (23 - i) * 3600_000).toISOString()
      const day = [...matrix].find(
        ([key]) => Date.parse(key) === Date.parse(date),
      )?.[1]
      return {
        date,
        ...Object.fromEntries(
          KEYS.map((key) => [key, day?.[key]?.value ?? null]),
        ),
      }
    })
  }
  const a = series(report.current, filters.range),
    b = compare ? series(report.previous, filters.compareRange) : []
  const data = (compare ? withComparison(a, b, KEYS) : a).map((point, i) => ({
    ...point,
    comparisonDate: compare ? (b[i]?.date ?? null) : null,
  }))
  const { sources, hasOverride } = sourcesFor(report.current, "clicks")
  const [exportData, annotations] = await Promise.all([
    !report.live && filters.engine !== "bing"
      ? getLatestGscExport(workspaceId)
      : null,
    !filters.hourly && !filters.errors.length
      ? getAnnotations(workspaceId, filters.range)
      : [],
  ])
  const queries = report.queries ?? [],
    pages = report.pages ?? []
  const tables: {
    dimension: Filters["dimension"]
    title: string
    rows: typeof report.rows
  }[] = filters.hourly
    ? [{ dimension: "date", title: "Recent hours", rows: report.rows }]
    : [
        ...(querySupported
          ? [
              {
                dimension: "query" as const,
                title: "Top queries",
                rows: queries,
              },
            ]
          : []),
        { dimension: "page", title: "Top pages", rows: pages },
      ]
  const span = spanDays(filters.range)

  return {
    error: null,
    engineName,
    description: `${engineName}, ${currentLabel}${compare ? `, vs. ${comparisonPhrase}` : ""}.`,
    badge: {
      sources: report.live ? (["gsc"] as const) : (report.sources ?? sources),
      hasOverride,
    },
    chart: {
      key: `${filters.engine}:${filters.hourly}`,
      data,
      totals: performanceTotals(report.current),
      previousTotals: performanceTotals(report.previous),
      comparisonLabel,
      currentLabel,
      compare,
      hourly: filters.hourly,
      span,
      granularity: filters.granularity,
      // From 28 days, so the default view shows the trend, not the weekend dips.
      smooth: span >= 28 ? 7 : undefined,
      positionAvailable,
      context,
      available: report.current.size > 0,
      previousAvailable: report.previous.size > 0,
      annotations: annotations.map((a) => ({
        id: a.id,
        date: a.date,
        title: a.title,
        type: a.type,
      })),
    },
    notice,
    preliminary: Boolean(report.incomplete || filters.fresh || filters.hourly),
    unevenPeriods:
      compare && !filters.hourly && span !== spanDays(filters.compareRange),
    missingDays:
      !report.live &&
      (report.current.size < span ||
        (compare && report.previous.size < spanDays(filters.compareRange))),
    tables: tables.map(({ dimension, title, rows }) => ({
      dimension,
      title,
      rows,
      labels: rowLabels(rows, dimension, filters.hourly),
    })),
    tableProps: {
      compare,
      google: filters.engine !== "bing",
      hourly: filters.hourly,
      context,
      comparisonLabel,
      positionAvailable:
        positionAvailable || (filters.engine === "bing" && !filters.hourly),
    },
    striking:
      !filters.hourly && querySupported
        ? queries
            .filter(
              (row) =>
                row.currentReturned !== false &&
                row.impressions > 0 &&
                row.position >= 8 &&
                row.position <= 20,
            )
            .sort((a, b) => b.impressions - a.impressions)
        : null,
    exportData,
  }
}

/** The table for an extra dimension (countries, devices, appearance, dates). */
async function additionalBreakdown(
  workspaceId: string,
  site: string,
  requested: Filters,
) {
  const mainLive = needsLiveGoogle(requested)
  const { filters, notice } =
    mainLive || requested.dimension !== "date"
      ? fitSearchConsoleRetention(requested)
      : { filters: requested, notice: null }
  const report =
    filters.dimension === "date"
      ? await loadPerformance(workspaceId, filters)
      : await loadPerformanceBreakdown(workspaceId, filters)
  return {
    title: dimensionTitle(filters.dimension),
    // The main chart already explains a live view's limits.
    notice: notice && !mainLive && !report.error ? notice : null,
    error: report.error ?? null,
    rows: report.rows,
    dimension: filters.dimension,
    compare: filters.compare !== "none",
    labels: rowLabels(report.rows, filters.dimension, false),
    google: filters.engine !== "bing",
    context: `${site} · ${filters.range.from} to ${filters.range.to}`,
    comparisonLabel: filters.comparisonLabel,
  }
}

const loadOrganic = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const filters = resolvePerformanceFilters(params)
    const { workspace } = await getActiveWorkspace()
    if (!workspace) return null
    const [view, breakdown] = await Promise.all([
      performanceView(workspace.id, workspace.domain, filters),
      !filters.hourly && !["query", "page"].includes(filters.dimension)
        ? additionalBreakdown(workspace.id, workspace.domain, filters)
        : null,
    ])
    return {
      workspaceId: workspace.id,
      filters,
      countries: countryOptions,
      view,
      breakdown,
    }
  })

function dimensionTitle(dimension: string) {
  return dimension === "date"
    ? "Dates"
    : dimension === "country"
      ? "Countries"
      : dimension === "device"
        ? "Devices"
        : "Search appearance"
}

export type OrganicPageData = Awaited<ReturnType<typeof loadOrganic>>

export const Route = createFileRoute("/_main/organic")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadOrganic({ data: deps }),
  head: () => pageTitle("Organic Search"),
  pendingComponent: () => (
    <PageSkeleton title="Organic Search" filters sections={["chart", "table"]} />
  ),
  component: OrganicPageRoute,
})

function OrganicPageRoute() {
  return <OrganicPage data={Route.useLoaderData()} />
}
