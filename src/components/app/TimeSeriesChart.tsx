
import * as React from "react"
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import {
  ANNOTATION_COLORS,
  graphSeriesColor,
  type PaletteKey,
} from "@/lib/chartTheme"
import { ANNOTATION_TYPES, type AnnotationType } from "@/lib/constants"
import { cx } from "@/lib/utils"
import { formatDateLabel } from "@/lib/dates"
import { formatters } from "@/lib/format"

export type Series = {
  key: string
  label: string
  color: PaletteKey
  type?: "area" | "line"
  /**
   * Two series with very different magnitudes on one axis flattens the smaller
   * one into the baseline. A second axis keeps its shape readable; the legend
   * says which axis each series belongs to so the scales aren't mistaken for
   * comparable.
   */
  axis?: "left" | "right"
}

export type ChartAnnotation = {
  id: string
  date: string
  title: string
  type: string
}

type Props = {
  data: Array<Record<string, number | string | null>>
  series: Series[]
  annotations?: ChartAnnotation[]
  /**
   * A name, not a function: this is a client component and functions can't
   * cross the server/client boundary.
   */
  format?: ValueFormat
  /** Renders `${key}__prev` as a dashed line behind the current series. */
  showComparison?: boolean
  comparisonLabel?: string
  stacked?: boolean
  height?: number
  className?: string
  /** Average position reads better inverted, so rank 1 sits at the top. */
  reverseY?: boolean
  /**
   * Window, in points, for a rolling mean drawn over the raw line. Search
   * traffic has a hard weekly rhythm; at daily resolution that sawtooth is all
   * you see, and the trend underneath is invisible.
   */
  smooth?: number
  /**
   * Where the series key goes. "none" when the card's header shows it instead
   * (see ChartKey), as on the Overview.
   */
  legend?: "bottom" | "none"
  /**
   * How many rows at the start of `data` are only there to feed the average:
   * the days just before the range, so the smoothed line starts on the first
   * day with a full week behind it. They are not drawn.
   */
  leadIn?: number
  /** For counts of people or things: the scale never goes below steps of one. */
  wholeNumbers?: boolean
}

export type ValueFormat = "compact" | "number" | "percent" | "position"

/**
 * A scale fitted to the values, on round steps (1, 2, 2.5 or 5 times a power
 * of ten), never below zero. Always five ticks, so a left and a right scale
 * share the same grid lines and fill the same height.
 */
const TICK_COUNT = 5
function niceScale(values: number[], whole = false): { domain: [number, number]; ticks: number[] } | undefined {
  if (values.length === 0) return undefined
  const low = Math.min(...values)
  const high = Math.max(...values)
  const pad = (high - low || Math.abs(high) || 1) * 0.12
  const intervals = TICK_COUNT - 1
  let power = 10 ** Math.floor(Math.log10((high - low + 2 * pad) / intervals || 1))
  for (let attempt = 0; attempt < 8; attempt++) {
    for (const m of [1, 2, 2.5, 5]) {
      const step = m * power
      // People and bookings come in ones: a scale of 0.25 would repeat labels.
      if (whole && !Number.isInteger(step)) continue
      const from = Math.max(0, Math.floor((low - pad) / step) * step)
      const to = from + intervals * step
      if (to >= high + pad / 2) {
        const ticks = Array.from({ length: TICK_COUNT }, (_, i) => Number((from + i * step).toPrecision(12)))
        return { domain: [from, to], ticks }
      }
    }
    power *= 10
  }
  return undefined
}

const FORMATTERS: Record<ValueFormat, (v: number) => string> = {
  compact: formatters.compact,
  number: formatters.number,
  percent: (v) => formatters.percent(v, 1),
  position: formatters.position,
}

export function TimeSeriesChart({
  data,
  series,
  annotations = [],
  format = "compact",
  showComparison = false,
  comparisonLabel = "Previous period",
  stacked = false,
  height = 288,
  className,
  reverseY = false,
  smooth,
  legend = "bottom",
  leadIn = 0,
  wholeNumbers = false,
}: Props) {
  const valueFormatter = FORMATTERS[format]
  // Scale labels: whole numbers under 10,000 ("1,050"), so a round step never
  // reads as a rounded one ("1.1K").
  const axisFormatter = format === "compact"
    ? (v: number) => (Math.abs(v) < 10_000 ? formatters.number(v) : formatters.compact(v))
    : valueFormatter
  const span = data.length - leadIn

  // From four windows up (28 days for a 7-day average), so the default
  // 28-day view shows the trend rather than the weekend dips.
  const useSmoothing = Boolean(smooth && smooth > 1 && span >= smooth * 4)

  const plotted = React.useMemo(() => {
    if (!useSmoothing || !smooth) return data.slice(leadIn)
    return data.map((point, i) => {
      const out = { ...point }
      // The week up to and including each day, so the latest point is always
      // a full week. The first few days average what there is, and the very
      // first three are left out rather than drawn from one or two days.
      const mean = (key: string) => {
        let sum = 0
        let n = 0
        for (let j = Math.max(0, i - smooth + 1); j <= i; j++) {
          const v = data[j]?.[key]
          if (typeof v === "number") {
            sum += v
            n++
          }
        }
        return n > smooth / 2 ? sum / n : undefined
      }

      for (const s of series) {
        out[`${s.key}__avg`] = mean(s.key) as never
        // The comparison line gets the same treatment, or it stays a jagged
        // trace next to a smooth one and reads as the noisier period.
        out[`${s.key}__prev__avg`] = mean(`${s.key}__prev`) as never
      }
      return out
    }).slice(leadIn)
  }, [data, series, smooth, useSmoothing, leadIn])

  const hasRightAxis = series.some((s) => s.axis === "right")
  // A smoothed trend reads best with the scale fitted to the lines, as on the
  // mockup; starting at zero squeezes a steady month into a flat band.
  const tight = useSmoothing && !stacked
  const axisScale = (axis: "left" | "right") => {
    if (!tight) return undefined
    const keys = series.filter((s) => (s.axis ?? "left") === axis).map((s) => `${s.key}__avg`)
    const values = plotted.flatMap((point) => keys.map((k) => point[k]).filter((v): v is number => typeof v === "number"))
    return niceScale(values, wholeNumbers)
  }
  const leftScale = axisScale("left")
  const rightScale = axisScale("right")

  // Annotations carry exact dates, but the x-axis may be bucketed to weeks or
  // months. Snap each one to the bucket it falls inside; anything outside the
  // rendered window is dropped rather than clamped to the axis edge, which
  // would put the marker on a date where nothing happened.
  const visible = React.useMemo(() => {
    const dates = data.slice(leadIn).map((d) => String(d.date))
    if (dates.length === 0) return []
    return annotations
      .map((a) => {
        let x: string | null = null
        for (const d of dates) {
          if (d <= a.date) x = d
          else break
        }
        return x && a.date <= dates[dates.length - 1] ? { ...a, x } : null
      })
      .filter((a): a is ChartAnnotation & { x: string } => a !== null)
  }, [annotations, data, leadIn])

  return (
    <div className={cx("w-full", className)}>
      {/* The plot gets the fixed height; legends flow beneath it, or they
          overlap the axis when several are shown at once. */}
      <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={plotted}
          margin={{ top: 8, right: 0, bottom: 0, left: 0 }}
        >
          <defs>
            {series.map((s, index) => (
              <linearGradient
                key={s.key}
                id={`grad-${s.key}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop
                  offset="0%"
                  stopColor={graphSeriesColor(index)}
                  stopOpacity={0.22}
                />
                <stop
                  offset="100%"
                  stopColor={graphSeriesColor(index)}
                  stopOpacity={0}
                />
              </linearGradient>
            ))}
          </defs>

          <CartesianGrid vertical={false} stroke="color-mix(in_srgb,var(--ink)_6%,transparent)" />

          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            minTickGap={40}
            tick={{ fontSize: 11.5, fill: "var(--dim)" }}
            tickMargin={8}
            tickFormatter={(v: string) => formatDateLabel(v, span)}
          />
          <YAxis
            yAxisId="left"
            width={40}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11.5, fill: "var(--dim)" }}
            tickFormatter={axisFormatter}
            allowDecimals={!wholeNumbers}
            reversed={reverseY}
            domain={reverseY ? [1, "auto"] : leftScale?.domain}
            ticks={reverseY ? undefined : leftScale?.ticks}
            // The hidden daily values swing wider than the smoothed line; the
            // scale follows the line, so let those run off the chart.
            allowDataOverflow={Boolean(leftScale)}
          />
          {hasRightAxis && (
            <YAxis
              yAxisId="right"
              orientation="right"
              width={40}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11.5, fill: "var(--dim)" }}
              tickFormatter={axisFormatter}
              allowDecimals={!wholeNumbers}
              domain={rightScale?.domain}
              ticks={rightScale?.ticks}
              allowDataOverflow={Boolean(rightScale)}
            />
          )}

          <Tooltip
            cursor={{ stroke: "color-mix(in_srgb,var(--ink)_18%,transparent)", strokeWidth: 1, strokeDasharray: "3 3" }}
            content={
              <ChartTooltip
                series={series}
                annotations={visible}
                valueFormatter={valueFormatter}
                showComparison={showComparison}
                comparisonLabel={comparisonLabel}
              />
            }
          />

          {visible.map((a) => (
            <ReferenceLine
              key={a.id}
              yAxisId="left"
              x={a.x}
              stroke={ANNOTATION_COLORS[a.type] ?? ANNOTATION_COLORS.other}
              strokeDasharray="4 3"
              strokeWidth={1.5}
              label={{
                value: "",
                position: "top",
              }}
            />
          ))}

          {showComparison &&
            series.map((s, index) => (
              <Line
                key={`${s.key}__prev`}
                yAxisId={s.axis ?? "left"}
                type="monotone"
                dataKey={useSmoothing ? `${s.key}__prev__avg` : `${s.key}__prev`}
                stroke={graphSeriesColor(index)}
                strokeWidth={1.5}
                strokeDasharray="4 4"
                strokeOpacity={0.42}
                dot={false}
                activeDot={false}
                isAnimationActive={false}
                connectNulls={false}
              />
            ))}

          {series.flatMap((s, index) => {
            const axis = s.axis ?? "left"
            const color = graphSeriesColor(index)

            // Smoothed: the rolling mean is the line you read, filled like the
            // mockup's area chart. The raw values stay as invisible lines so
            // the tooltip can still show each day's real number.
            if (useSmoothing && !stacked) {
              // Recharts reads its direct children, so these are listed side
              // by side rather than wrapped in a fragment.
              return [
                  <Line
                    key={`${s.key}__raw`}
                    yAxisId={axis}
                    dataKey={s.key}
                    stroke="transparent"
                    dot={false}
                    activeDot={false}
                    isAnimationActive={false}
                    legendType="none"
                  />,
                  <Area
                    key={`${s.key}__avg`}
                    yAxisId={axis}
                    type="monotone"
                    dataKey={`${s.key}__avg`}
                    stroke={color}
                    strokeWidth={2}
                    fill={`url(#grad-${s.key})`}
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 2, stroke: color, fill: "var(--panel)" }}
                    isAnimationActive={false}
                    connectNulls={false}
                  />,
              ]
            }

            return [(s.type ?? "area") === "area" ? (
              <Area
                key={s.key}
                yAxisId={axis}
                type="monotone"
                dataKey={s.key}
                stackId={stacked ? "a" : undefined}
                stroke={color}
                strokeWidth={2}
                fill={stacked ? color : `url(#grad-${s.key})`}
                fillOpacity={stacked ? 0.7 : 1}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: color, fill: "var(--panel)" }}
                isAnimationActive={false}
                connectNulls={false}
              />
            ) : (
              <Line
                key={s.key}
                yAxisId={axis}
                type="monotone"
                dataKey={s.key}
                stroke={color}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: color, fill: "var(--panel)" }}
                isAnimationActive={false}
                connectNulls={false}
              />
            )]
          })}

          {useSmoothing && stacked &&
            series.map((s, index) => (
              <Line
                key={`${s.key}__avg`}
                yAxisId={s.axis ?? "left"}
                type="monotone"
                dataKey={`${s.key}__avg`}
                stroke={graphSeriesColor(index)}
                strokeWidth={2.5}
                dot={false}
                activeDot={false}
                isAnimationActive={false}
                connectNulls={false}
              />
            ))}
        </ComposedChart>
      </ResponsiveContainer>
      </div>

      {legend === "bottom" && (series.length > 1 || visible.length > 0 || useSmoothing) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {series.length > 1 && <ChartKey series={series} axes={hasRightAxis} />}
          {useSmoothing && (
            <span className="text-[12.5px] text-(--dim)">{smooth}-day average</span>
          )}
          {visible.length > 0 && <AnnotationLegend annotations={visible} />}
        </div>
      )}
      {legend === "none" && visible.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <AnnotationLegend annotations={visible} />
        </div>
      )}
    </div>
  )
}

function ChartTooltip({
  active,
  payload,
  label,
  series,
  annotations,
  valueFormatter,
  showComparison,
  comparisonLabel,
}: {
  active?: boolean
  payload?: Array<{ dataKey?: string | number; value?: number }>
  label?: string
  series: Series[]
  annotations: Array<ChartAnnotation & { x: string }>
  valueFormatter: (v: number) => string
  showComparison: boolean
  comparisonLabel: string
}) {
  if (!active || !payload?.length) return null

  const byKey = new Map(payload.map((p) => [String(p.dataKey), p.value]))
  const dayAnnotations = annotations.filter((a) => a.x === label)
  const hasAverages = series.some(
    (s) => byKey.get(`${s.key}__avg`) !== undefined,
  )

  return (
    <div className="min-w-[190px] rounded-[10px] bg-(--raised) text-[12.5px] shadow-[0_0_0_1px_color-mix(in_srgb,var(--ink)_9%,transparent),0_12px_28px_rgba(0,0,0,0.45)]">
      <div className="px-3 pt-2.5 pb-1 text-(--muted)">
        {tooltipDate(String(label))}
      </div>
      <div className="space-y-1 px-3 pb-2.5">
        {series.map((s, index) => {
          const value = byKey.get(s.key)
          if (value === undefined) return null
          return (
            <div key={s.key} className="flex items-center gap-3">
              <span
                className="size-2 shrink-0 rounded-sm"
                style={{
                  backgroundColor: graphSeriesColor(index),
                }}
              />
              <span className="flex-1 text-(--fg-2)">{s.label}</span>
              <span className="font-medium tabular-nums text-(--fg)">
                {valueFormatter(value)}
              </span>
            </div>
          )
        })}
        {hasAverages && (
          <div className="border-t border-(--ink)/[0.06] pt-1.5">
            {series.map((s, index) => {
              const avg = byKey.get(`${s.key}__avg`)
              if (avg === undefined) return null
              return (
                <div key={s.key} className="flex items-center gap-3">
                  <span
                    className="h-0.5 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: graphSeriesColor(index),
                    }}
                  />
                  <span className="flex-1 text-(--muted)">
                    {series.length > 1 ? `${s.label} average` : "7-day average"}
                  </span>
                  <span className="tabular-nums text-(--muted)">
                    {valueFormatter(avg)}
                  </span>
                </div>
              )
            })}
          </div>
        )}
        {showComparison &&
          series.some(
            (s) =>
              byKey.get(`${s.key}__prev`) !== undefined ||
              byKey.get(`${s.key}__prev__avg`) !== undefined,
          ) && (
            <div className="border-t border-(--ink)/[0.06] pt-1.5">
              {series.map((s, index) => {
                const prev =
                  byKey.get(`${s.key}__prev__avg`) ?? byKey.get(`${s.key}__prev`)
                if (prev === undefined) return null
                return (
                  <div key={s.key} className="flex items-center gap-3">
                    <span
                      className="size-2 shrink-0 rounded-sm opacity-40"
                      style={{
                        backgroundColor: graphSeriesColor(index),
                      }}
                    />
                    <span className="flex-1 text-(--muted)">
                      {comparisonLabel}
                    </span>
                    <span className="tabular-nums text-(--muted)">
                      {valueFormatter(prev)}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
      </div>
      {dayAnnotations.length > 0 && (
        <div className="space-y-1 border-t border-(--ink)/[0.06] px-3 py-2">
          {dayAnnotations.map((a) => (
            <div key={a.id} className="flex items-start gap-2">
              <span
                className="mt-1 size-2 shrink-0 rounded-full"
                style={{
                  backgroundColor:
                    ANNOTATION_COLORS[a.type] ?? ANNOTATION_COLORS.other,
                }}
              />
              <span className="text-(--fg-2)">
                {a.title}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function AnnotationLegend({
  annotations,
}: {
  annotations: ChartAnnotation[]
}) {
  const types = [...new Set(annotations.map((a) => a.type))]
  return (
    <>
      {types.map((t) => (
        <span key={t} className="flex items-center gap-1.5">
          <span
            className="h-3 w-px"
            style={{
              backgroundColor: ANNOTATION_COLORS[t] ?? ANNOTATION_COLORS.other,
            }}
          />
          <span className="text-[12.5px] text-(--muted)">
            {ANNOTATION_TYPES[t as AnnotationType]?.label ?? t}
          </span>
        </span>
      ))}
    </>
  )
}

/**
 * The series key: a coloured square and a name per series. Rendered under the
 * chart, or in a card's header when the chart is given legend="none".
 */
export function ChartKey({ series, axes = false }: { series: Pick<Series, "key" | "label" | "axis">[]; axes?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
      {series.map((s, index) => (
        <span key={s.key} className="flex items-center gap-1.5 text-[12.5px] text-(--muted)">
          <span className="size-2 rounded-[2px]" style={{ backgroundColor: graphSeriesColor(index) }} aria-hidden />
          {s.label}
          {axes && <span className="text-(--dim)">({s.axis === "right" ? "right" : "left"} scale)</span>}
        </span>
      ))}
    </span>
  )
}

/** "Fri 27 Nov 2026" for a day; hourly points keep their Pacific time. */
function tooltipDate(label: string) {
  if (label.includes("T")) {
    return `${new Date(label).toLocaleString("en-GB", { timeZone: "America/Los_Angeles" })} PT`
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(label)) {
    return new Date(`${label}T00:00:00Z`).toLocaleDateString("en-GB", {
      weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
    }).replace(",", "")
  }
  return label
}
