import type { PositionBuckets } from "@/lib/dataforseo/types"
import { compact, whole } from "./format"

/**
 * Small hand-drawn SVG charts for the research reports. They are a handful of
 * marks each, so a charting library would add weight without adding anything.
 */

const BUCKETS: { key: keyof PositionBuckets; label: string; color: string }[] = [
  { key: "p1", label: "1", color: "var(--accent)" },
  { key: "p2_3", label: "2–3", color: "var(--chart-3)" },
  { key: "p4_10", label: "4–10", color: "var(--chart-2)" },
  { key: "p11_20", label: "11–20", color: "var(--muted-2)" },
  { key: "p21_100", label: "21–100", color: "var(--line-strong)" },
]

export function PositionBar({ buckets }: { buckets: PositionBuckets }) {
  const total = BUCKETS.reduce((sum, b) => sum + buckets[b.key], 0)
  if (!total) return null
  return <div>
    <div className="flex h-2 gap-0.5 overflow-hidden rounded" role="img"
      aria-label={BUCKETS.map((b) => `${b.label}: ${buckets[b.key]}`).join(", ")}>
      {BUCKETS.map((b) => buckets[b.key] > 0 && <span key={b.key} style={{ width: `${buckets[b.key] / total * 100}%`, background: b.color }} />)}
    </div>
    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-(--muted-2)">
      {BUCKETS.map((b) => <span key={b.key} className="inline-flex items-center gap-1 tabular-nums">
        <span className="size-[7px] rounded-[2px]" style={{ background: b.color }} />{b.label}: {whole(buckets[b.key])}
      </span>)}
    </div>
  </div>
}

/** Server and browser can disagree in the last digit of a logarithm, so round every coordinate. */
const r1 = (v: number) => Math.round(v * 10) / 10

function niceMax(value: number) {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((m) => m >= value) ?? 10 * power
}

export type MapPoint = { label: string; x: number; y: number | null; size: number | null }

/**
 * Competitors by shared keywords (across) and estimated traffic (up, log
 * scale). Your own site shares every keyword with itself, so it is drawn as a
 * line at your traffic rather than a point.
 */
export function CompetitorMap({ points, you }: { points: MapPoint[]; you?: { label: string; traffic: number | null } }) {
  const W = 900, H = 240, L = 56, R = 24, T = 16, B = 36
  const plotted = points.filter((p) => p.y !== null && p.y > 0)
  if (plotted.length < 2) return null
  const xMax = niceMax(Math.max(...points.map((p) => p.x)))
  const ys = [...plotted.map((p) => p.y!), ...(you?.traffic ? [you.traffic] : [])]
  const lo = Math.floor(Math.log10(Math.min(...ys))), hi = Math.max(lo + 1, Math.ceil(Math.log10(Math.max(...ys))))
  const sizeMax = Math.max(1, ...points.map((p) => p.size ?? 0))
  const x = (v: number) => r1(L + v / xMax * (W - L - R))
  const y = (v: number) => r1(H - B - (Math.log10(v) - lo) / (hi - lo) * (H - T - B))
  const radius = (p: MapPoint) => r1(4 + 12 * Math.sqrt((p.size ?? 0) / sizeMax))
  // Name the sites sharing the most keywords, skipping any label that would overlap one already placed.
  const placed: { x: number; y: number; w: number }[] = []
  const labels = new Map<string, { x: number; y: number; anchor: "start" | "end" }>()
  for (const p of [...plotted].sort((a, b) => b.x - a.x)) {
    if (labels.size >= 8) break
    const cx = x(p.x), cy = y(p.y!), r = radius(p), w = p.label.length * 6.2
    const right = cx > W - R - 140
    const left = right ? cx - r - 4 - w : cx + r + 4
    if (placed.some((q) => Math.abs(q.y - cy) < 14 && left < q.x + q.w && left + w > q.x)) continue
    placed.push({ x: left, y: cy, w })
    labels.set(p.label, { x: r1(right ? cx - r - 4 : cx + r + 4), y: r1(cy + 4), anchor: right ? "end" : "start" })
  }
  const yTicks = Array.from({ length: hi - lo + 1 }, (_, i) => 10 ** (lo + i))
  const xTicks = [0, xMax / 2, xMax]
  return <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="Competitors by shared keywords and estimated monthly traffic">
    {yTicks.map((t) => <g key={t}>
      <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--raised)" strokeDasharray={t === yTicks[0] ? undefined : "3 4"} />
      <text x={L - 8} y={y(t) + 3} textAnchor="end" className="fill-(--dim) text-[11px]">{compact(t)}</text>
    </g>)}
    {xTicks.map((t) => <text key={t} x={x(t)} y={H - B + 18} textAnchor={t === 0 ? "start" : t === xMax ? "end" : "middle"} className="fill-(--dim) text-[11px]">{whole(t)}</text>)}
    <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" className="fill-(--muted-2) text-[11px]">Shared keywords</text>
    <text x={12} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 12 ${(T + H - B) / 2})`} className="fill-(--muted-2) text-[11px]">Est. traffic</text>
    {you?.traffic ? <g>
      <line x1={L} x2={W - R} y1={y(you.traffic)} y2={y(you.traffic)} stroke="var(--accent)" strokeOpacity={0.7} strokeDasharray="5 4" />
      <text x={L + 6} y={y(you.traffic) - 5} className="fill-(--accent) text-[11px]">{you.label} (you): {compact(you.traffic)}</text>
    </g> : null}
    {plotted.map((p) => {
      const cx = x(p.x), cy = y(p.y!), label = labels.get(p.label)
      return <g key={p.label}>
        <circle cx={cx} cy={cy} r={radius(p)} fill="var(--fg-2)" fillOpacity={0.14} stroke="var(--fg-3)" strokeOpacity={0.6}>
          <title>{`${p.label}: ${whole(p.x)} shared keywords, ${compact(p.y!)} est. traffic`}</title>
        </circle>
        {label && <text x={label.x} y={label.y} textAnchor={label.anchor} className="fill-(--fg-2) text-[11px]">{p.label}</text>}
      </g>
    })}
  </svg>
}

/** One bar per month, the latest highlighted. */
export function MonthBars({ months }: { months: { label: string; title: string; value: number }[] }) {
  const W = 300, H = 120, L = 22, bottom = 16
  const max = niceMax(Math.max(1, ...months.map((m) => m.value)))
  const step = r1((W - L) / months.length)
  const bar = r1(Math.min(16, step * 0.6))
  return <svg viewBox={`0 0 ${W} ${H + bottom}`} className="block h-auto w-full" role="img"
    aria-label={months.map((m) => `${m.title}: ${m.value}`).join(", ")}>
    {[0, max / 2, max].map((t) => <g key={t}>
      <line x1={L} x2={W} y1={H - t / max * (H - 8)} y2={H - t / max * (H - 8)} stroke="var(--raised)" strokeDasharray={t ? "2 4" : undefined} />
      <text x={L - 6} y={H - t / max * (H - 8) + 3} textAnchor="end" className="fill-(--dim) text-[10px]">{whole(t)}</text>
    </g>)}
    {months.map((m, i) => {
      const h = r1(m.value / max * (H - 8))
      const last = i === months.length - 1
      return <g key={m.title}>
        <rect x={r1(L + i * step + (step - bar) / 2)} y={H - h} width={bar} height={Math.max(h, 0)} rx={2} fill={last ? "var(--accent)" : "var(--muted-2)"} fillOpacity={last ? 1 : 0.55}>
          <title>{`${m.title}: ${m.value}`}</title>
        </rect>
        <text x={r1(L + i * step + step / 2)} y={H + 13} textAnchor="middle" className="fill-(--dim) text-[10px]">{m.label}</text>
      </g>
    })}
  </svg>
}

/** Labels over bars sized to the largest row, with the count on the right. */
export function BarList({ rows, empty }: { rows: { label: string; value: number }[]; empty: string }) {
  if (!rows.length) return <p className="py-6 text-center text-xs text-(--muted-2)">{empty}</p>
  const top = Math.max(...rows.map((r) => r.value))
  return <ul className="grid gap-1.5">
    {rows.map((row) => <li key={row.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-[13px]">
      <div className="relative flex h-7 min-w-0 items-center rounded px-2">
        <span className="absolute inset-y-0 left-0 rounded bg-blue-500/[0.14]" style={{ width: `${row.value / top * 100}%` }} />
        <span className="relative truncate text-(--fg-2)" title={row.label}>{row.label}</span>
      </div>
      <span className="text-xs tabular-nums text-(--fg-3)">{whole(row.value)}</span>
    </li>)}
  </ul>
}
