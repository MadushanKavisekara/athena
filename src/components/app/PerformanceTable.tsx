
import { useState, useTransition } from "react"
import { usePathname, useRouter, useSearchParams } from "@/lib/router/navigation"
import {
  RiSearchLine,
  RiDownloadLine,
  RiArrowLeftSLine,
  RiArrowRightSLine,
} from "@remixicon/react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "@/components/Table"
import type { PerformanceDimension } from "@/lib/performanceFilters"
import type { PerformanceRow } from "@/lib/performanceData"
import { formatMetric, displayPath } from "@/lib/format"
import { focusRing, cx } from "@/lib/utils"
import { ShareBar } from "./ShareBar"

export function downloadCsv(
  filename: string,
  context: string[],
  headers: string[],
  rows: unknown[][]
) {
  const cell = (value: unknown) => {
    let text = value == null ? "" : String(value)
    if (typeof value === "string" && /^[\s]*[=+@\-]/.test(text))
      text = `'${text}`
    return `"${text.replaceAll('"', '""')}"`
  }
  const csv = [...context.map((c) => [c]), [], headers, ...rows]
    .map((row) => row.map(cell).join(","))
    .join("\r\n")
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" })
  )
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

type Column =
  "key" | "clicks" | "impressions" | "ctr" | "position" | "difference"
export function PerformanceTable({
  rows,
  dimension,
  compare,
  labels,
  google,
  hourly,
  context,
  comparisonLabel,
  positionAvailable,
}: {
  rows: PerformanceRow[]
  dimension: PerformanceDimension
  compare: boolean
  labels: Record<string, string>
  google: boolean
  hourly: boolean
  context: string
  comparisonLabel: string
  positionAvailable: boolean
}) {
  const router = useRouter(),
    pathname = usePathname(),
    params = useSearchParams()
  const [pending, startTransition] = useTransition()
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState<Column>("clicks"),
    [ascending, setAscending] = useState(false)
  const [page, setPage] = useState(0)
  const size = 25
  const filtered = rows
    .filter((row) =>
      (labels[row.key] ?? row.key).toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) => {
      const value = (row: PerformanceRow) =>
        sort === "key"
          ? (labels[row.key] ?? row.key)
          : sort === "difference"
            ? row.clicks - (row.previous?.clicks ?? row.clicks)
            : row[sort]
      const av = value(a),
        bv = value(b)
      const result =
        typeof av === "string" && typeof bv === "string"
          ? av.localeCompare(bv)
          : Number(av) - Number(bv)
      return ascending ? result : -result
    })
  const pages = Math.max(1, Math.ceil(filtered.length / size)),
    currentPage = Math.min(page, pages - 1)
  const shown = filtered.slice(currentPage * size, (currentPage + 1) * size)
  const maxClicks = Math.max(1, ...shown.map((row) => row.clicks))
  const metrics: ("clicks" | "impressions" | "ctr" | "position")[] = [
    "clicks",
    "impressions",
    "ctr",
    ...(positionAvailable ? ["position" as const] : []),
  ]
  const compareAvailable = compare && rows.some((row) => row.previous)
  const columns: [Column, string][] = [
    [
      "key",
      hourly
        ? "Hour (PT)"
        : dimension === "query"
          ? "Query"
          : dimension === "page"
            ? "Page"
            : dimension === "country"
              ? "Country"
              : dimension === "device"
                ? "Device"
                : dimension === "searchAppearance"
                  ? "Appearance"
                  : "Date",
    ],
    ["clicks", "Clicks"],
    ...(compareAvailable ? [["difference", "Change"] as [Column, string]] : []),
    ["impressions", "Impr."],
    ["ctr", "CTR"],
    ...(positionAvailable ? [["position", "Pos."] as [Column, string]] : []),
  ]
  return (
    <div aria-busy={pending}>
      <div className="flex h-11 items-center justify-between gap-3 border-b border-(--ink)/[0.05] px-4">
        <label className="flex min-w-0 items-center gap-2 text-(--muted-2)">
          <RiSearchLine className="size-3.5 shrink-0" aria-hidden />
          <input
            aria-label={`Search ${dimension} rows`}
            placeholder="Search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(0)
            }}
            className="h-[30px] w-48 min-w-0 rounded bg-transparent text-xs text-(--fg-2) outline-none placeholder:text-(--muted-2) focus-visible:ring-1 focus-visible:ring-(--ink)/20"
          />
        </label>
        <button
          type="button"
          onClick={() =>
            downloadCsv(
              `performance-${dimension}.csv`,
              [context, ...(compare ? [`Comparison: ${comparisonLabel}`] : [])],
              [
                columns[0][1],
                ...metrics,
                ...(compareAvailable ? ["Click change"] : []),
              ],
              filtered.map((row) => [
                labels[row.key] ?? row.key,
                ...metrics.map((key) =>
                  row.currentReturned === false ? null : row[key]
                ),
                ...(compareAvailable
                  ? [
                      row.previous && row.currentReturned !== false
                        ? row.clicks - row.previous.clicks
                        : null,
                    ]
                  : []),
              ])
            )
          }
          className={cx(
            "inline-flex h-[30px] items-center gap-1.5 rounded px-2 text-xs text-(--muted-2) hover:bg-(--ink)/[0.04] hover:text-(--fg-2)",
            focusRing
          )}
        >
          <RiDownloadLine className="size-3.5" aria-hidden />
          Export
        </button>
      </div>
      <TableRoot>
        <Table>
          <TableHead>
            <TableRow>
              {columns.map(([key, label]) => (
                <TableHeaderCell
                  key={key}
                  className={key === "key" ? "w-[45%] min-w-40" : "text-right"}
                  aria-sort={
                    sort === key
                      ? ascending
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    className={cx("rounded text-xs", focusRing)}
                    onClick={() => {
                      setSort(key)
                      setAscending(sort === key ? !ascending : key === "key")
                      setPage(0)
                    }}
                  >
                    {label}
                    {sort === key ? (ascending ? " ↑" : " ↓") : ""}
                  </button>
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {shown.map((row) => {
              const known = row.currentReturned !== false
              const change =
                row.previous && known ? row.clicks - row.previous.clicks : null
              const positionChange =
                row.previous &&
                known &&
                row.impressions > 0 &&
                row.previous.position > 0
                  ? row.position - row.previous.position
                  : null
              return (
                <TableRow key={row.key}>
                  <TableCell className="max-w-0 min-w-40">
                    <div title={row.key} className="truncate text-(--fg-2)">
                      {google && dimension !== "date" && !hourly ? (
                        <button
                          type="button"
                          className={cx(
                            "block max-w-full truncate text-left hover:text-(--fg)",
                            focusRing
                          )}
                          onClick={() => {
                            const sp = new URLSearchParams(params.toString())
                            const key =
                              dimension === "searchAppearance"
                                ? "appearance"
                                : dimension
                            sp.set("engine", "google")
                            sp.set(key, row.key)
                            if (["query", "page"].includes(dimension))
                              sp.set(`${key}Op`, "equals")
                            if (params.get("compareDimension") === dimension)
                              sp.set("compare", "none")
                            startTransition(() =>
                              router.push(`${pathname}?${sp}`, {
                                scroll: false,
                              })
                            )
                          }}
                        >
                          {dimension === "page"
                            ? displayPath(row.key)
                            : (labels[row.key] ?? row.key)}
                        </button>
                      ) : (
                        (labels[row.key] ?? row.key)
                      )}
                    </div>
                    <ShareBar
                      value={row.clicks}
                      max={maxClicks}
                      className="mt-1"
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {known ? formatMetric("clicks", row.clicks) : "-"}
                  </TableCell>
                  {compareAvailable && (
                    <TableCell className="text-right tabular-nums">
                      <span
                        title={
                          row.previous
                            ? `Comparison: ${formatMetric("clicks", row.previous.clicks)} clicks`
                            : "Not returned in the comparison"
                        }
                        className={
                          change != null && change !== 0
                            ? change > 0
                              ? "text-(--good-text)"
                              : "text-(--bad-text)"
                            : "text-(--muted-2)"
                        }
                      >
                        {change == null || change === 0
                          ? "-"
                          : `${change > 0 ? "+" : ""}${formatMetric("clicks", change)}`}
                      </span>
                    </TableCell>
                  )}
                  <TableCell className="text-right tabular-nums text-(--muted-2)">
                    {known ? formatMetric("impressions", row.impressions) : "-"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-(--muted-2)">
                    {known ? formatMetric("ctr", row.ctr) : "-"}
                  </TableCell>
                  {positionAvailable && (
                    <TableCell className="whitespace-nowrap text-right tabular-nums text-(--muted-2)">
                      {known && row.impressions > 0
                        ? formatMetric("position", row.position)
                        : "-"}
                      {positionChange != null &&
                        Math.abs(positionChange) >= 0.1 && (
                          <span
                            className={cx(
                              "ml-1 text-[11px]",
                              positionChange < 0
                                ? "text-(--good-text)"
                                : "text-(--bad-text)"
                            )}
                            title={
                              positionChange < 0
                                ? `Up ${Math.abs(positionChange).toFixed(1)} places`
                                : `Down ${positionChange.toFixed(1)} places`
                            }
                          >
                            {positionChange < 0 ? "▲" : "▼"}
                            {Math.abs(positionChange).toFixed(1)}
                          </span>
                        )}
                    </TableCell>
                  )}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </TableRoot>
      {!filtered.length && (
        <p className="p-6 text-center text-xs text-(--muted-2)">
          No rows match this view.
        </p>
      )}
      {filtered.length > size && (
        <div className="flex h-10 items-center justify-between px-4 text-[11px] text-(--muted-2)">
          <span>
            {currentPage * size + 1}–
            {Math.min((currentPage + 1) * size, filtered.length)} of{" "}
            {filtered.length.toLocaleString()}
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              aria-label="Previous rows"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
              className={cx(
                "flex size-7 items-center justify-center rounded hover:bg-(--ink)/[0.04] disabled:opacity-30",
                focusRing
              )}
            >
              <RiArrowLeftSLine className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Next rows"
              disabled={currentPage === pages - 1}
              onClick={() => setPage(currentPage + 1)}
              className={cx(
                "flex size-7 items-center justify-center rounded hover:bg-(--ink)/[0.04] disabled:opacity-30",
                focusRing
              )}
            >
              <RiArrowRightSLine className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
