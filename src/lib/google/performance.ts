import "@tanstack/react-start/server-only"
import { cached } from "@/server/cache"
import { searchconsole } from "@/lib/google/api"
// The plain entry: the default one loads every language with a dynamic
// require, which the Worker bundle cannot do. English is registered below.
import countries from "i18n-iso-countries/index"
import en from "i18n-iso-countries/langs/en.json"
import { requirePageAccess, requireUser } from "@/lib/auth/access"
import { createGoogleOAuthClient, persistClientTokens } from "./oauth"
import {
  getStoredGoogleCredential,
  hasStoredGoogleCredential,
} from "./credentials"
import {
  performanceRequest,
  toPerformanceMatrix,
  toPerformanceRows,
  comparePerformanceRows,
  dimensionAvailable,
  ROW_LIMIT,
  type PerformanceResponse,
  type PerformanceRow,
  type QueryPerformance,
} from "@/lib/performanceData"
import {
  cachedPerformanceQuery,
  performanceCacheTag,
  performanceCacheScope,
} from "./performanceCache"
import {
  needsLiveGoogle,
  type PerformanceFilters,
} from "@/lib/performanceFilters"
import { rangeDays, earliestGscDate, type DateRange } from "@/lib/dates"
import {
  aggregate,
  getMatrix,
  sourcesFor,
  type Matrix,
} from "@/db/queries"
import { getBingDimensionWithChange, getDimensionWithChange } from "@/lib/searchDetail"
import { combineEngines, mergeEngineRows } from "@/lib/searchEngines"
import {
  consumeRequestLimit,
  REQUEST_LIMITS,
  RequestLimitError,
} from "@/lib/requestLimits"

const performanceWorkspace = (workspaceId: string) => requirePageAccess(workspaceId, "/organic")
countries.registerLocale(en)
export const countryOptions = Object.entries(countries.getAlpha3Codes())
  .map(([code]) => ({
    value: code.toLowerCase(),
    label: countries.getName(code, "en") ?? code,
  }))
  .sort((a, b) => a.label.localeCompare(b.label))
export function dimensionLabel(dimension: string, key: string) {
  if (dimension === "country")
    return countries.getName(key.toUpperCase(), "en") ?? key
  if (dimension === "device")
    return key.charAt(0).toUpperCase() + key.slice(1).toLowerCase()
  if (dimension === "searchAppearance")
    return key
      .toLowerCase()
      .replaceAll("_", " ")
      .replace(/^./, (c) => c.toUpperCase())
  return key
}
export type PerformanceReport = {
  current: Matrix
  queries?: PerformanceRow[]
  pages?: PerformanceRow[]
  sources?: import("@/lib/constants").SourceId[]
  previous: Matrix
  rows: PerformanceRow[]
  appearances: { value: string; label: string }[]
  live: boolean
  truncated: boolean
  hourEnd?: number
  incomplete: string | null
  error?: string
}
const empty = (): PerformanceReport => ({
  current: new Map(),
  previous: new Map(),
  rows: [],
  appearances: [],
  live: false,
  truncated: false,
  incomplete: null,
})

function completeDailyMatrix(
  response: PerformanceResponse,
  range: DateRange,
  fresh: boolean,
  now = new Date()
): Matrix {
  const matrix = toPerformanceMatrix(response.rows ?? [])
  const incomplete = response.metadata?.first_incomplete_date
  const finalDate = new Date(now.getTime() - 3 * 86_400_000)
    .toISOString()
    .slice(0, 10)
  // A successful filtered request omits days with no matching traffic.
  for (const date of rangeDays(range)) {
    if (
      matrix.has(date) ||
      (incomplete && date >= incomplete) ||
      (!fresh && date > finalDate)
    )
      continue
    matrix.set(
      date,
      toPerformanceMatrix([
        { keys: [date], clicks: 0, impressions: 0, position: 0 },
      ]).get(date)!
    )
  }
  return matrix
}
function hourlyMatrix(
  response: PerformanceResponse,
  secondary: boolean,
  now: Date
): Matrix {
  const hour = Math.floor(now.getTime() / 3600_000) * 3600_000
  const end = hour - (secondary ? 24 * 3600_000 : 0)
  const start = end - 23 * 3600_000
  return toPerformanceMatrix(
    (response.rows ?? [])
      .filter((r) => {
        const time = Date.parse(r.keys?.[0] ?? "")
        return Number.isFinite(time) && time >= start && time <= end
      })
      .map((row) => ({ ...row, keys: [new Date(row.keys![0]).toISOString()] }))
      .sort((a, b) => Date.parse(a.keys![0]) - Date.parse(b.keys![0]))
  )
}
function rowsFromMatrix(matrix: Matrix): PerformanceRow[] {
  return [...matrix].map(([key, day]) => ({
    key,
    clicks: day.clicks?.value ?? 0,
    impressions: day.impressions?.value ?? 0,
    ctr: day.impressions?.value
      ? (day.clicks?.value ?? 0) / day.impressions.value
      : 0,
    position: day.position?.value ?? 0,
  }))
}

/** Read-only Search Console requests. Segmented values never overwrite stored facts. */
export async function collectPerformance(
  query: QueryPerformance,
  filters: PerformanceFilters,
  now = new Date()
): Promise<PerformanceReport> {
  const compare = filters.compare !== "none"
  let compareRange = filters.compareRange
  if (filters.hourly) {
    const pt = (date: Date) =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Los_Angeles",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(date)
    compareRange = {
      from: pt(new Date(now.getTime() - 48 * 3600_000)),
      to: pt(new Date(now.getTime() - 24 * 3600_000)),
    }
  }
  const timelineDimension = filters.hourly ? "hour" : "date"
  const queryDimension = filters.hourly ? "date" : filters.dimension
  const searchTypes =
    filters.compare === "dimension" && filters.compareDimension === "searchType"
      ? [filters.compareA, filters.compareB]
      : [filters.searchType]
  const unsupportedQueries =
    queryDimension === "query" &&
    searchTypes.some((type) => !dimensionAvailable("query", type))
  if (unsupportedQueries)
    return {
      ...empty(),
      error:
        "Discover and Google News do not provide query breakdowns. Choose Pages, Countries, Devices, Search appearance or Dates.",
    }
  if (
    searchTypes.some((type) => ["discover", "googleNews"].includes(type)) &&
    filters.filters.some((f) => f.dimension === "query")
  )
    return {
      ...empty(),
      error:
        "Query filters are unavailable for Discover and Google News. Clear the query filter or choose another search type.",
    }
  const [
    a,
    b,
    currentRows,
    previousRows,
    queryRows,
    priorQueryRows,
    pageRows,
    priorPageRows,
  ] = await Promise.all([
    query(performanceRequest(filters, filters.range, timelineDimension)),
    compare
      ? query(
          performanceRequest(filters, compareRange, timelineDimension, true)
        )
      : Promise.resolve({ rows: [] }),
    queryDimension !== "date"
      ? query(performanceRequest(filters, filters.range, queryDimension))
      : Promise.resolve({ rows: [] }),
    compare && queryDimension !== "date"
      ? query(performanceRequest(filters, compareRange, queryDimension, true))
      : Promise.resolve({ rows: [] }),
    queryDimension === "query" ||
    filters.hourly ||
    searchTypes.some((type) => !dimensionAvailable("query", type))
      ? Promise.resolve({ rows: [] })
      : query(performanceRequest(filters, filters.range, "query")),
    compare &&
    queryDimension !== "query" &&
    !filters.hourly &&
    searchTypes.every((type) => dimensionAvailable("query", type))
      ? query(performanceRequest(filters, compareRange, "query", true))
      : Promise.resolve({ rows: [] }),
    queryDimension === "page" || filters.hourly
      ? Promise.resolve({ rows: [] })
      : query(performanceRequest(filters, filters.range, "page")),
    compare && queryDimension !== "page" && !filters.hourly
      ? query(performanceRequest(filters, compareRange, "page", true))
      : Promise.resolve({ rows: [] }),
  ])
  const current = filters.hourly
    ? hourlyMatrix(a, false, now)
    : completeDailyMatrix(a, filters.range, filters.fresh, now)
  const previous = compare
    ? filters.hourly
      ? hourlyMatrix(b, true, now)
      : completeDailyMatrix(b, compareRange, filters.fresh, now)
    : new Map()
  // Hourly comparisons line up by the exact hour, including missing hours.
  const aRows =
    queryDimension === "date"
      ? rowsFromMatrix(current)
      : toPerformanceRows(currentRows.rows ?? [])
  const bRows =
    queryDimension === "date"
      ? rowsFromMatrix(previous)
      : toPerformanceRows(previousRows.rows ?? [])
  return {
    current,
    previous,
    rows: comparePerformanceRows(
      aRows,
      queryDimension === "date"
        ? alignDateRows(bRows, filters.range, compareRange, filters.hourly)
        : bRows,
      compare
    ),
    queries: comparePerformanceRows(
      toPerformanceRows(
        queryDimension === "query"
          ? (currentRows.rows ?? [])
          : (queryRows.rows ?? [])
      ),
      toPerformanceRows(
        queryDimension === "query"
          ? (previousRows.rows ?? [])
          : (priorQueryRows.rows ?? [])
      ),
      compare
    ),
    pages: comparePerformanceRows(
      toPerformanceRows(
        queryDimension === "page"
          ? (currentRows.rows ?? [])
          : (pageRows.rows ?? [])
      ),
      toPerformanceRows(
        queryDimension === "page"
          ? (previousRows.rows ?? [])
          : (priorPageRows.rows ?? [])
      ),
      compare
    ),
    appearances: [],
    live: true,
    hourEnd: filters.hourly
      ? Math.floor(now.getTime() / 3600_000) * 3600_000
      : undefined,
    truncated:
      (currentRows.rows?.length ?? 0) >= ROW_LIMIT ||
      (previousRows.rows?.length ?? 0) >= ROW_LIMIT,
    incomplete:
      a.metadata?.first_incomplete_date ??
      a.metadata?.first_incomplete_hour ??
      null,
  }
}

export async function loadPerformance(
  workspaceId: string,
  filters: PerformanceFilters,
  options: { detail?: boolean } = {}
): Promise<PerformanceReport> {
  // Without detail, the saved daily totals only: search terms and pages are
  // left for the browser to ask for (Organic Search's tables).
  const detail = options.detail ?? true
  const workspace = await performanceWorkspace(workspaceId)
  if (filters.errors.length)
    return { ...empty(), error: filters.errors.join(" ") }
  const needsLive = needsLiveGoogle(filters)
  const connected =
    needsLive &&
    workspace.gscProperty &&
    (await hasStoredGoogleCredential(workspaceId))
  if (filters.engine === "google" && connected && needsLive) {
    const earliest = earliestGscDate()
    if (
      filters.range.from < earliest ||
      (filters.compare !== "none" && filters.compareRange.from < earliest)
    ) {
      if (needsLive)
        return {
          ...empty(),
          error: `Search Console keeps 16 months of data. Choose dates on or after ${earliest}, or turn off comparison.`,
        }
      // Unfiltered historical data can still be explored from Athena's archive.
    } else {
      try {
        const { query } = await authorizedPerformanceQuery(
          workspaceId,
          workspace
        )
        const report = await collectPerformance(query, filters)
        return report
      } catch (error) {
        if (error instanceof RequestLimitError)
          return { ...empty(), error: error.message }
        return {
          ...empty(),
          error:
            "Search Console could not load this view. Check your filters, including regex syntax, and reconnect Google in Settings, Integrations if access has expired. Try again to reload this view.",
        }
      }
    }
  }
  if (needsLive)
    return {
      ...empty(),
      error:
        "Connect Google Search Console in Settings, Integrations to use country, device, query, page and search appearance filters.",
    }
  if (
    filters.engine !== "google" &&
    !["query", "page", "date"].includes(filters.dimension)
  )
    return {
      ...empty(),
      error:
        "Country, device and search appearance breakdowns require the Google view.",
    }
  const readSaved = cached(
    async (selection: PerformanceFilters, withDetail: boolean) => {
      const report = await loadSavedPerformance(workspaceId, selection, withDetail)
      return {
        ...report,
        current: [...report.current],
        previous: [...report.previous],
      }
    },
    ["saved-performance-v2", workspace.ownerEmail, workspaceId],
    {
      revalidate: 60,
      tags: [performanceCacheTag(workspace.ownerEmail, workspaceId)],
    }
  )
  const saved = await readSaved(filters, detail)
  return {
    ...saved,
    current: new Map(saved.current),
    previous: new Map(saved.previous),
  }
}
async function loadSavedPerformance(
  workspaceId: string,
  filters: PerformanceFilters,
  detail: boolean
): Promise<PerformanceReport> {
  const compare = filters.compare !== "none"
  // Search terms and pages come from Google and Bing, only when asked for.
  const wantsRows = detail && filters.dimension !== "date"
  const archivedDimension = filters.dimension === "page" ? "page" : "query"
  const google = filters.engine !== "bing",
    bing = filters.engine !== "google"
  const [gc, gp, bc, bp, gRows, bRows, gPreviousRows, bPreviousRows] =
    await Promise.all([
      google
        ? getMatrix(workspaceId, filters.range, "organic_search")
        : new Map(),
      google && compare
        ? getMatrix(workspaceId, filters.compareRange, "organic_search")
        : new Map(),
      bing ? getMatrix(workspaceId, filters.range, "bing_search") : new Map(),
      bing && compare
        ? getMatrix(workspaceId, filters.compareRange, "bing_search")
        : new Map(),
      google && wantsRows
        ? getDimensionWithChange(
            archivedDimension,
            workspaceId,
            filters.range,
            filters.compareRange,
            1000
          )
        : [],
      bing && wantsRows
        ? getBingDimensionWithChange(
            archivedDimension,
            workspaceId,
            filters.range,
            filters.compareRange,
            1000
          )
        : [],
      google && compare && wantsRows
        ? getDimensionWithChange(
            archivedDimension,
            workspaceId,
            filters.compareRange,
            filters.compareRange,
            1000
          )
        : [],
      bing && compare && wantsRows
        ? getBingDimensionWithChange(
            archivedDimension,
            workspaceId,
            filters.compareRange,
            filters.compareRange,
            1000
          )
        : [],
    ])
  const current =
    filters.engine === "all"
      ? combineEngines(gc, bc)
      : google
        ? gc
        : remapBing(bc)
  const previous =
    filters.engine === "all"
      ? combineEngines(gp, bp)
      : google
        ? gp
        : remapBing(bp)
  if (filters.engine === "all") {
    for (const [date, row] of current)
      if (gc.get(date)?.impressions)
        row.position_impressions = gc.get(date)!.impressions
    for (const [date, row] of previous)
      if (gp.get(date)?.impressions)
        row.position_impressions = gp.get(date)!.impressions
  }
  const dimensionRows =
    filters.engine === "all"
      ? mergeEngineRows(gRows, bRows)
      : google
        ? gRows
        : bRows
  const previousRows =
    filters.engine === "all"
      ? mergeEngineRows(gPreviousRows, bPreviousRows)
      : google
        ? gPreviousRows
        : bPreviousRows
  const otherDimension = archivedDimension === "query" ? "page" : "query"
  const [otherGoogle, otherBing] = await Promise.all([
    google && detail
      ? getDimensionWithChange(
          otherDimension,
          workspaceId,
          filters.range,
          filters.compareRange,
          300
        )
      : [],
    bing && detail
      ? getBingDimensionWithChange(
          otherDimension,
          workspaceId,
          filters.range,
          filters.compareRange,
          300
        )
      : [],
  ])
  const otherRows =
    filters.engine === "all"
      ? mergeEngineRows(otherGoogle, otherBing)
      : google
        ? otherGoogle
        : otherBing
  const originalRows = comparePerformanceRows(
    dimensionRows,
    previousRows,
    compare
  )
  const asPerformanceRows = otherRows.map((row) => ({
    ...row,
    ...(compare && row.clicksChange != null
      ? {
          previous: {
            clicks: Math.max(0, row.clicks - row.clicksChange),
            impressions: 0,
            ctr: 0,
            position: row.position - (row.positionChange ?? 0),
          },
        }
      : {}),
  }))
  const aRows =
    filters.dimension === "date" ? rowsFromMatrix(current) : dimensionRows
  const comparedRows =
    filters.dimension === "date"
      ? alignDateRows(
          rowsFromMatrix(previous),
          filters.range,
          filters.compareRange,
          false
        )
      : previousRows
  return {
    ...empty(),
    current,
    previous,
    sources: [
      ...new Set([
        ...sourcesFor(gc, "clicks").sources,
        ...sourcesFor(bc, "bing_clicks").sources,
      ]),
    ],
    queries: archivedDimension === "query" ? originalRows : asPerformanceRows,
    pages: archivedDimension === "page" ? originalRows : asPerformanceRows,
    rows: comparePerformanceRows(aRows, comparedRows, compare),
  }
}
function alignDateRows(
  rows: PerformanceRow[],
  range: DateRange,
  compareRange: DateRange,
  hourly: boolean
) {
  const shift = hourly
    ? 24 * 3600_000
    : Date.parse(range.from) - Date.parse(compareRange.from)
  return rows
    .map((row) => ({
      ...row,
      key: new Date(Date.parse(row.key) + shift)
        .toISOString()
        .slice(0, hourly ? 24 : 10),
    }))
    .filter((row) => hourly || (row.key >= range.from && row.key <= range.to))
}
function remapBing(matrix: Matrix): Matrix {
  return new Map(
    [...matrix].map(([date, row]) => [
      date,
      { clicks: row.bing_clicks, impressions: row.bing_impressions },
    ])
  )
}
export function performanceTotals(matrix: Matrix) {
  return {
    clicks: aggregate(matrix, "clicks"),
    impressions: aggregate(matrix, "impressions"),
    ctr: aggregate(matrix, "ctr"),
    position: aggregate(
      new Map(
        [...matrix].map(([date, row]) => [
          date,
          { ...row, impressions: row.position_impressions ?? row.impressions },
        ])
      ),
      "position"
    ),
  }
}

async function authorizedPerformanceQuery(
  workspaceId: string,
  workspace: Awaited<ReturnType<typeof requirePageAccess>>
) {
  const user = await requireUser()
  const stored = await getStoredGoogleCredential(workspaceId)
  if (!workspace.gscProperty || !stored?.tokens.refresh_token)
    throw new Error("Connect Google Search Console in Settings, Integrations.")
  const auth = createGoogleOAuthClient(stored.tokens)
  const originalToken = auth.credentials.access_token
  const client = searchconsole({ version: "v1", auth })
  let budget: Promise<void> | undefined
  let tokenSave: Promise<unknown> | undefined
  const query = cachedPerformanceQuery(
    performanceCacheScope({
      ownerEmail: workspace.ownerEmail,
      workspaceId,
      property: workspace.gscProperty,
      refreshToken: stored.tokens.refresh_token,
    }),
    performanceCacheTag(workspace.ownerEmail, workspaceId),
    async (request) => {
      budget ??= consumeRequestLimit(
        "performance",
        user.email,
        REQUEST_LIMITS.provider
      )
      await budget
      const response = await client.searchanalytics.query(
        { siteUrl: workspace.gscProperty!, requestBody: request },
        { timeout: 15_000, retry: false }
      )
      if (auth.credentials.access_token !== originalToken) {
        tokenSave ??= persistClientTokens(workspaceId, auth)
        await tokenSave
      }
      return {
        rows: response.data.rows,
        metadata: {
          first_incomplete_date: response.data.metadata?.firstIncompleteDate,
          first_incomplete_hour: response.data.metadata?.firstIncompleteHour,
        },
      }
    }
  )
  return { query }
}

/** Additional dimensions load independently of the saved graph and original tables. */
export async function loadPerformanceBreakdown(
  workspaceId: string,
  filters: PerformanceFilters
) {
  const workspace = await performanceWorkspace(workspaceId)
  if (filters.errors.length)
    return { rows: [], error: filters.errors.join(" ") }
  try {
    if (
      filters.range.from < earliestGscDate() ||
      (filters.compare !== "none" &&
        filters.compareRange.from < earliestGscDate())
    )
      return {
        rows: [],
        error:
          "This breakdown is available within Search Console's last 16 months. Change dates or turn off comparison.",
      }
    const { query } = await authorizedPerformanceQuery(workspaceId, workspace)
    const [a, b] = await Promise.all([
      query(performanceRequest(filters, filters.range, filters.dimension)),
      filters.compare !== "none"
        ? query(
            performanceRequest(
              filters,
              filters.compareRange,
              filters.dimension,
              true
            )
          )
        : { rows: [] },
    ])
    return {
      rows: comparePerformanceRows(
        toPerformanceRows(a.rows ?? []),
        toPerformanceRows(b.rows ?? []),
        filters.compare !== "none"
      ),
      error: undefined,
    }
  } catch {
    return {
      rows: [],
      error:
        "Connect Google Search Console in Settings, Integrations to load this breakdown, or try again if the connection is already set up.",
    }
  }
}
export async function loadPerformanceAppearances(
  workspaceId: string,
  filters: PerformanceFilters
) {
  const workspace = await performanceWorkspace(workspaceId)
  if (filters.errors.length) return []
  const { query } = await authorizedPerformanceQuery(workspaceId, workspace)
  const response = await query({
    ...performanceRequest(filters, filters.range, "searchAppearance"),
    dimensionFilterGroups: undefined,
    aggregationType: "auto",
  })
  return toPerformanceRows(response.rows ?? []).map((row) => ({
    value: row.key,
    label: dimensionLabel("searchAppearance", row.key),
  }))
}
