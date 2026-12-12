import Papa from "papaparse"
import { unzipSync } from "fflate"

const FILES = {
  "Chart.csv": "date",
  "Queries.csv": "query",
  "Pages.csv": "page",
  "Countries.csv": "country",
  "Devices.csv": "device",
  "Search appearance.csv": "appearance",
  "Filters.csv": "filter",
} as const

export type GscExportDimension = "query" | "page" | "country" | "device" | "appearance"
export type GscExportDay = {
  date: string
  clicks: number
  impressions: number
  position: number
}
export type GscExportRow = {
  dimension: GscExportDimension
  key: string
  clicks: number
  impressions: number
  position: number
}
export type ParsedGscExport = {
  days: GscExportDay[]
  rows: GscExportRow[]
  dateFrom: string
  dateTo: string
  searchType: string
  dateFilter: string | null
  pageHosts: string[]
}

const MAX_ARCHIVE = 20 * 1024 * 1024
const MAX_UNCOMPRESSED = 50 * 1024 * 1024
const MAX_ROWS_PER_FILE = 100_000
const isoDate = /^\d{4}-\d{2}-\d{2}$/
const EXPECTED_HEADERS: Record<string, string[]> = {
  "Chart.csv": ["Date", "Clicks", "Impressions", "Position"],
  "Queries.csv": ["Top queries", "Clicks", "Impressions", "Position"],
  "Pages.csv": ["Top pages", "Clicks", "Impressions", "Position"],
  "Countries.csv": ["Country", "Clicks", "Impressions", "Position"],
  "Devices.csv": ["Device", "Clicks", "Impressions", "Position"],
  "Search appearance.csv": ["Search Appearance", "Clicks", "Impressions", "Position"],
  "Filters.csv": ["Filter", "Value"],
}

function parseCsv(bytes: Uint8Array, filename: string): Record<string, string>[] {
  const csv = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  const parsed = Papa.parse<Record<string, string>>(csv, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (header) => header.replace(/^\uFEFF/, "").trim(),
  })
  if (parsed.errors.length) {
    throw new Error(`${filename}: ${parsed.errors[0].message}`)
  }
  if (EXPECTED_HEADERS[filename].some((header) => !parsed.meta.fields?.includes(header))) {
    throw new Error(`${filename} has unexpected columns.`)
  }
  if (parsed.data.length > MAX_ROWS_PER_FILE) {
    throw new Error(`${filename} has too many rows.`)
  }
  return parsed.data
}

function requireHeaders(rows: Record<string, string>[], headers: string[], filename: string) {
  if (!rows.length || headers.some((key) => !(key in rows[0]))) {
    throw new Error(`${filename} is empty or has unexpected columns.`)
  }
}

function count(value: string, filename: string, row: number, label: string) {
  if (value?.trim() === "") throw new Error(`${filename}, row ${row}: missing ${label}.`)
  const parsed = Number(value?.replace(/,/g, ""))
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`${filename}, row ${row}: invalid ${label}.`)
  }
  return parsed
}

function position(value: string, filename: string, row: number) {
  if (value?.trim() === "") throw new Error(`${filename}, row ${row}: missing position.`)
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${filename}, row ${row}: invalid position.`)
  }
  return parsed
}

export function parseGscExportZip(bytes: Uint8Array): ParsedGscExport {
  if (!bytes.length || bytes.length > MAX_ARCHIVE) {
    throw new Error("Choose a Search Console ZIP under 20 MB.")
  }

  let totalSize = 0
  let entries = 0
  const seenFiles = new Set<string>()
  const files = unzipSync(bytes, {
    filter(info) {
      entries++
      totalSize += info.originalSize
      if (entries > 20 || totalSize > MAX_UNCOMPRESSED) {
        throw new Error("The archive is too large to import safely.")
      }
      if (seenFiles.has(info.name)) throw new Error(`Duplicate file in ZIP: ${info.name}.`)
      seenFiles.add(info.name)
      return Object.hasOwn(FILES, info.name)
    },
  })
  const expandedSize = Object.values(files).reduce((size, file) => size + file.byteLength, 0)
  if (expandedSize > MAX_UNCOMPRESSED) {
    throw new Error("The archive is too large to import safely.")
  }
  const missing = Object.keys(FILES).filter((name) => !files[name])
  if (missing.length) {
    throw new Error(`Not a complete Search Console export. Missing: ${missing.join(", ")}.`)
  }

  const chart = parseCsv(files["Chart.csv"], "Chart.csv")
  requireHeaders(chart, ["Date", "Clicks", "Impressions", "Position"], "Chart.csv")
  const seenDates = new Set<string>()
  const days = chart.map((row, index) => {
    const date = row.Date?.trim()
    const parsedDate = new Date(`${date}T00:00:00Z`)
    if (!isoDate.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || seenDates.has(date)) {
      throw new Error(`Chart.csv, row ${index + 2}: invalid or duplicate date.`)
    }
    seenDates.add(date)
    return {
      date,
      clicks: count(row.Clicks, "Chart.csv", index + 2, "clicks"),
      impressions: count(row.Impressions, "Chart.csv", index + 2, "impressions"),
      position: position(row.Position, "Chart.csv", index + 2),
    }
  })
  days.sort((a, b) => a.date.localeCompare(b.date))

  const filters = parseCsv(files["Filters.csv"], "Filters.csv")
  requireHeaders(filters, ["Filter", "Value"], "Filters.csv")
  const filterMap = new Map(filters.map((row) => [row.Filter?.trim(), row.Value?.trim()]))
  const searchType = filterMap.get("Search type")
  if (searchType?.toLowerCase() !== "web") {
    throw new Error("Only Web search exports can be added to Organic Search.")
  }
  const extraFilters = filters.filter((row) => !["Search type", "Date"].includes(row.Filter?.trim()))
  if (extraFilters.length) {
    throw new Error("This export has additional filters. Export unfiltered Web performance to avoid partial workspace totals.")
  }

  const dimensions = [
    ["Queries.csv", "Top queries", "query"],
    ["Pages.csv", "Top pages", "page"],
    ["Countries.csv", "Country", "country"],
    ["Devices.csv", "Device", "device"],
    ["Search appearance.csv", "Search Appearance", "appearance"],
  ] as const
  const rows: GscExportRow[] = []
  const pageHosts = new Set<string>()
  for (const [filename, keyColumn, dimension] of dimensions) {
    const parsed = parseCsv(files[filename], filename)
    if (parsed.length) requireHeaders(parsed, [keyColumn, "Clicks", "Impressions", "Position"], filename)
    for (const [index, row] of parsed.entries()) {
      const key = row[keyColumn]?.trim()
      if (!key) throw new Error(`${filename}, row ${index + 2}: missing ${keyColumn}.`)
      if (dimension === "page") {
        try {
          pageHosts.add(new URL(key).hostname.toLowerCase().replace(/^www\./, ""))
        } catch {
          throw new Error(`${filename}, row ${index + 2}: invalid page URL.`)
        }
      }
      rows.push({
        dimension,
        key,
        clicks: count(row.Clicks, filename, index + 2, "clicks"),
        impressions: count(row.Impressions, filename, index + 2, "impressions"),
        position: position(row.Position, filename, index + 2),
      })
    }
  }

  return {
    days,
    rows,
    dateFrom: days[0].date,
    dateTo: days[days.length - 1].date,
    searchType: "Web",
    dateFilter: filterMap.get("Date") || null,
    pageHosts: [...pageHosts],
  }
}
