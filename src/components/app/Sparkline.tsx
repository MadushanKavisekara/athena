import { useId } from "react"
import { PALETTE, type PaletteKey } from "@/lib/chartTheme"
import { cx } from "@/lib/utils"

/**
 * Deliberately not a charting library. A KPI card sparkline is a handful of
 * points, and an inline SVG renders it on the server with no client JS.
 *
 * The line is a monotone curve: smooth, but it never overshoots a point, so a
 * flat week can't look like a dip. `endDot` marks the latest value.
 */
export function Sparkline({
  values,
  color = "blue",
  className,
  width = 160,
  height = 32,
  endDot = false,
  smooth,
}: {
  values: number[]
  color?: PaletteKey
  className?: string
  width?: number
  height?: number
  endDot?: boolean
  /**
   * Average over this many points. Daily search numbers rise and fall every
   * week; without it a month-long sparkline is a sawtooth and the trend is lost.
   */
  smooth?: number
}) {
  const id = useId()
  if (values.length < 2) return null
  // Averaged twice over the trailing `smooth` points: one pass removes the
  // weekly rhythm, the second rounds off what is left. A trailing average is
  // only whole once it has a full window behind it, so the first points are
  // dropped: callers pass that many earlier days in front (see `leadIn`).
  const data = smoothed(values, smooth)

  // Never stretch a small wobble to fill the box: the scale spans at least
  // 6% of the value, so day-to-day noise on a steady month stays low.
  const low = Math.min(...data)
  const high = Math.max(...data)
  const minSpan = Math.max(Math.abs(low), Math.abs(high)) * 0.06
  const pad = Math.max(0, (minSpan - (high - low)) / 2)
  const min = low - pad
  const max = high + pad
  const span = max - min || 1
  const step = width / (data.length - 1)
  // Room above and below, so the stroke and the end dot are never cut off.
  const top = endDot ? 6 : 2
  const bottom = endDot ? 8 : 2

  const points = data.map((v, i) => {
    const t = max === min ? 0.5 : (v - min) / span
    return [i * step, top + (1 - t) * (height - top - bottom)] as const
  })

  const line = monotonePath(points)
  const area = `${line} L${width},${height} L0,${height} Z`
  const last = points[points.length - 1]
  // The card's own colour: yellow for search, violet for AI, green for a
  // ranking that is climbing.
  const stroke = PALETTE[color] ?? PALETTE.blue

  return (
    <div className={cx("relative w-full", className)} style={{ height }} data-color={color}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block size-full"
        preserveAspectRatio="none"
        aria-hidden
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity={0.22} />
            <stop offset="100%" stopColor={stroke} stopOpacity={0} />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${id})`} />
        <path
          d={line}
          fill="none"
          stroke={stroke}
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {endDot && (
        // An HTML dot, because the stretched SVG would squash a circle.
        <span
          aria-hidden
          className="absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            left: "calc(100% - 6px)",
            top: `${(last[1] / height) * 100}%`,
            background: stroke,
            boxShadow: `0 0 0 1.5px var(--color-panel), 0 0 0 4px color-mix(in srgb, ${stroke} 20%, transparent)`,
          }}
        />
      )}
    </div>
  )
}

/** How many earlier points to put in front of a series smoothed by `smooth`. */
export function leadIn(smooth: number) {
  return 2 * (smooth - 1)
}

function smoothed(values: number[], smooth?: number) {
  if (!smooth || smooth < 2) return values
  if (values.length - leadIn(smooth) >= 2) return trailingMean(trailingMean(values, smooth), smooth)
  if (values.length - (smooth - 1) >= 2) return trailingMean(values, smooth)
  return values
}

/** A trailing average, keeping only the points with a full window behind them. */
function trailingMean(values: number[], window: number) {
  const out: number[] = []
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    sum += values[i]
    if (i >= window) sum -= values[i - window]
    if (i >= window - 1) out.push(sum / window)
  }
  return out
}

/** A Fritsch–Carlson monotone cubic through the points, as an SVG path. */
function monotonePath(points: ReadonlyArray<readonly [number, number]>) {
  const n = points.length
  const slopes: number[] = []
  for (let i = 0; i < n - 1; i++) {
    slopes.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]))
  }
  const tangents = [slopes[0]]
  for (let i = 1; i < n - 1; i++) {
    tangents.push(slopes[i - 1] * slopes[i] <= 0 ? 0 : (slopes[i - 1] + slopes[i]) / 2)
  }
  tangents.push(slopes[n - 2])

  const f = (v: number) => v.toFixed(1)
  let path = `M${f(points[0][0])},${f(points[0][1])}`
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i]
    const [x1, y1] = points[i + 1]
    const h = (x1 - x0) / 3
    path += ` C${f(x0 + h)},${f(y0 + tangents[i] * h)} ${f(x1 - h)},${f(y1 - tangents[i + 1] * h)} ${f(x1)},${f(y1)}`
  }
  return path
}
