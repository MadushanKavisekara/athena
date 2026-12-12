
import { useSearchParams } from "@/lib/router/navigation"
import { useState } from "react"
import { TimeSeriesChart } from "./TimeSeriesChart"
import { PerformanceMenu } from "./PerformanceMenu"
import { describeChange, formatMetric } from "@/lib/format"
import { DeltaPill } from "./DeltaPill"
import { bucketSeries, chooseBucket, type Bucket } from "@/lib/series"
import type { SeriesPoint } from "@/db/queries"
import { cx, focusRing } from "@/lib/utils"
import { selectedSurface } from "./selected"
import { downloadCsv } from "./PerformanceTable"
import { RiDownloadLine } from "@remixicon/react"

const METRICS = {
  clicks: "Clicks",
  impressions: "Impressions",
  ctr: "CTR",
  position: "Avg. position",
} as const
type Metric = keyof typeof METRICS
const keys = Object.keys(METRICS) as Metric[]
export function PerformanceChart({
  data,
  totals,
  previousTotals,
  comparisonLabel,
  compare,
  hourly,
  span,
  granularity,
  positionAvailable,
  context,
  available,
  previousAvailable,
  annotations,
  smooth,
}: {
  data: SeriesPoint[]
  totals: Record<Metric, number>
  previousTotals: Record<Metric, number>
  comparisonLabel: string
  currentLabel: string
  compare: boolean
  hourly: boolean
  span: number
  granularity: string
  positionAvailable: boolean
  context: string
  available: boolean
  previousAvailable: boolean
  annotations: { id: string; date: string; title: string }[]
  smooth?: number
}) {
  const params = useSearchParams()
  const activeKeys = keys.filter(
    (key) => key !== "position" || positionAvailable
  )
  const raw =
    params.get("metric") ?? params.get("metrics")?.split(",")[0] ?? "clicks"
  const [metric, setMetric] = useState<Metric>(
    activeKeys.includes(raw as Metric) ? (raw as Metric) : "clicks"
  )
  const [bucket, setBucket] = useState(granularity)
  const resolution = hourly
    ? "day"
    : bucket === "auto"
      ? chooseBucket(span)
      : (bucket as Bucket)
  const points = hourly
    ? data
    : bucketSeries(
        data,
        [
          ...keys,
          ...keys.map((key) => `${key}__prev`),
          "position_impressions",
          "position_impressions__prev",
        ],
        resolution,
        true
      )
  const update = (key: string, value: string) => {
    const sp = new URLSearchParams(params.toString())
    sp.set(key, value)
    if (key === "metric") sp.delete("metrics")
    window.history.replaceState(null, "", `?${sp}`)
  }
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div
          className="mb-4 grid w-full grid-cols-2 gap-1 rounded-xl bg-(--ink)/[0.025] p-1 sm:flex sm:w-fit"
          aria-label="Chart metrics"
        >
          {activeKeys.map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={metric === key}
              onClick={() => {
                setMetric(key)
                update("metric", key)
              }}
              className={cx(
                "min-w-28 rounded-lg px-3.5 py-2.5 text-left transition-colors",
                metric === key
                  ? selectedSurface
                  : "text-(--muted-2) hover:bg-(--ink)/[0.04]",
                focusRing
              )}
            >
              <span className="block text-xs">{METRICS[key]}</span>
              <span
                className={cx(
                  "mt-1 block text-base font-medium tabular-nums",
                  metric === key ? "text-(--fg)" : "text-(--fg-3)"
                )}
              >
                {available && !(key === "position" && !totals.impressions)
                  ? formatMetric(key, totals[key])
                  : "-"}
              </span>
              <TotalChange
                metric={key}
                current={totals[key]}
                previous={previousTotals[key]}
                show={
                  compare &&
                  !hourly &&
                  available &&
                  previousAvailable &&
                  !(
                    key === "position" &&
                    (!totals.impressions || !previousTotals.impressions)
                  )
                }
              />
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 pt-1">
          {!hourly && (
            <PerformanceMenu
              label="Interval"
              value={bucket}
              options={[
                { value: "auto", label: "Auto" },
                { value: "day", label: "Daily" },
                { value: "week", label: "Weekly" },
                { value: "month", label: "Monthly" },
              ]}
              onChange={(value) => {
                setBucket(value)
                update("granularity", value)
              }}
            />
          )}
          <button
            type="button"
            aria-label="Export performance chart"
            disabled={!available}
            onClick={() =>
              downloadCsv(
                "performance-chart.csv",
                [
                  context,
                  ...(compare ? [`Comparison: ${comparisonLabel}`] : []),
                ],
                [
                  "Date",
                  ...activeKeys,
                  ...(compare
                    ? [
                        "Comparison dates",
                        ...activeKeys.map((key) => `${key} comparison`),
                      ]
                    : []),
                ],
                points.map((point) => [
                  point.date,
                  ...activeKeys.map((key) => point[key]),
                  ...(compare
                    ? [
                        point.comparisonDate,
                        ...activeKeys.map((key) => point[`${key}__prev`]),
                      ]
                    : []),
                ])
              )
            }
            className={cx(
              "flex size-[30px] items-center justify-center rounded-md border border-(--ink)/[0.08] text-(--muted-2) hover:bg-(--ink)/[0.04] hover:text-(--fg-2) disabled:opacity-50",
              focusRing
            )}
          >
            <RiDownloadLine className="size-3.5" aria-hidden />
          </button>
        </div>
      </div>
      <TimeSeriesChart
        data={points}
        series={[
          {
            key: metric,
            label: METRICS[metric],
            color: "blue",
            type: metric === "position" ? "line" : "area",
          },
        ]}
        format={
          metric === "ctr"
            ? "percent"
            : metric === "position"
              ? "position"
              : "compact"
        }
        annotations={
          hourly
            ? []
            : annotations.map((annotation) => ({
                ...annotation,
                type: "other",
              }))
        }
        height={320}
        showComparison={compare}
        comparisonLabel={
          comparisonLabel.charAt(0).toUpperCase() + comparisonLabel.slice(1)
        }
        reverseY={metric === "position"}
        smooth={
          !hourly &&
          resolution === "day" &&
          ["clicks", "impressions"].includes(metric)
            ? smooth
            : undefined
        }
      />
    </>
  )
}

/** The change beside each total, worded the same way as the Overview cards. */
function TotalChange({
  metric,
  current,
  previous,
  show,
}: {
  metric: Metric
  current: number
  previous: number
  show: boolean
}) {
  if (!show || (current === 0 && previous === 0))
    return <span className="block h-[22px]" aria-hidden />
  const change = describeChange(
    current,
    previous,
    metric === "position"
      ? {
          lowerIsBetter: true,
          mode: "absolute",
          format: (n) => `${n.toFixed(1)} places`,
        }
      : {}
  )
  return <DeltaPill change={change} className="mt-0.5 flex" />
}
