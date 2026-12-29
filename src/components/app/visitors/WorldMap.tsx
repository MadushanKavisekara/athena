import * as React from "react"
import { RiAddLine, RiRefreshLine, RiSubtractLine } from "@remixicon/react"
import Link from "@/lib/router/link"
import { Panel } from "@/components/app/Panel"
import { ShareBar } from "@/components/app/ShareBar"
import { CardTabs, share } from "@/components/app/visitors/shared"
import { formatters } from "@/lib/format"
import { cx, focusRing } from "@/lib/utils"
import { flag, type PeopleRow } from "@/lib/visitors/types"
import worldMap from "@/lib/visitors/worldMap.json"

type Metric = "visitors" | "clickers"
type Size = { width: number; height: number }
/** The part of the map in view: zoom (1 is the whole world) and its top left corner, in dots. */
type View = { zoom: number; x: number; y: number }
type Pin = { row: PeopleRow; code: string; value: number; x: number; y: number; radius: number }

const { width: COLUMNS, height: ROWS } = worldMap
const CENTRES = worldMap.centres as unknown as Record<string, [number, number] | undefined>
const LAND = Object.entries({ ...worldMap.land, "": worldMap.rest }).map(([code, runs]) => ({ code, path: dots(runs) }))
const WORLD: View = { zoom: 1, x: 0, y: 0 }
const MAX_ZOOM = 8
/** Dots on land with nobody from there. */
const QUIET = "color-mix(in srgb, var(--ink) 15%, var(--panel))"
const CHIP = "bg-(--popover) shadow-[0_0_0_1px_color-mix(in_srgb,var(--ink)_9%,transparent),0_2px_6px_rgba(0,0,0,0.12)] dark:bg-[color-mix(in_srgb,var(--ink)_5%,var(--panel))]"

/** One path of round dots from runs of x, y and how many. */
function dots(runs: number[]) {
  let path = ""
  for (let i = 0; i < runs.length; i += 3) {
    for (let n = 0; n < runs[i + 2]; n++) path += `M${runs[i] + n + 0.5} ${runs[i + 1] + 0.5}h0`
  }
  return path
}

/** Keeps the view on the map, so nobody drags off into empty space. */
function clamp({ zoom, x, y }: View): View {
  return {
    zoom,
    x: Math.min(COLUMNS - COLUMNS / zoom, Math.max(0, x)),
    y: Math.min(ROWS - ROWS / zoom, Math.max(0, y)),
  }
}

/** Zooms while the spot under (left, top), in pixels, stays where it is. */
function zoomAt(view: View, zoom: number, left: number, top: number, unit: number): View {
  const next = Math.min(MAX_ZOOM, Math.max(1, zoom))
  return clamp({
    zoom: next,
    x: view.x + left / (unit * view.zoom) - left / (unit * next),
    y: view.y + top / (unit * view.zoom) - top / (unit * next),
  })
}

/** Where visitors are from: a map of dots with the ranked list next to it. */
export function CountriesPanel({ rows, action, search, className }: {
  rows: PeopleRow[]
  /** What the website's button is called, when one is counted. */
  action?: string
  /** The date range, carried over to the recordings a country opens. */
  search: string
  className?: string
}) {
  const [chosen, setChosen] = React.useState<Metric>("visitors")
  const [hover, setHover] = React.useState<string | null>(null)
  const [all, setAll] = React.useState(false)
  const [size, setSize] = React.useState<Size>({ width: 0, height: 0 })
  const [beside, setBeside] = React.useState(false)
  const body = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!body.current) return
    // The same width as the two-column layout below.
    const watch = new ResizeObserver(([entry]) => setBeside(entry.contentRect.width >= 980))
    watch.observe(body.current)
    return () => watch.disconnect()
  }, [])

  const metric = action ? chosen : "visitors"
  const ranked = rows.filter((row) => row[metric] > 0).sort((a, b) => b[metric] - a[metric])
  const total = ranked.reduce((sum, row) => sum + row[metric], 0)
  const max = ranked[0]?.[metric] ?? 1
  const countries = ranked.filter((row) => row.code).length
  // Beside the map, as many rows as the map is tall. Below it, eight.
  const fits = beside ? Math.max(6, Math.floor((size.height + 6) / 42)) : 8
  const shown = all ? ranked : ranked.slice(0, fits)
  // A short list keeps its normal spacing rather than stretching to fill.
  const stretch = beside && !all && ranked.length >= fits

  return (
    <Panel
      className={className}
      title="Countries"
      actions={action && <CardTabs label="Count" value={metric} onChange={setChosen} options={[{ id: "visitors", label: "Visitors" }, { id: "clickers", label: "Clicked" }]} />}
      footer={ranked.length > 0 && (
        <>
          <span>
            {metric === "visitors" ? "Visitors from " : "People who clicked, from "}
            <span className="font-medium text-(--fg)">{countries}</span> {countries === 1 ? "country" : "countries"}
          </span>
          {ranked.length > fits && (
            <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className={cx("ml-auto rounded font-medium text-(--accent) hover:underline", focusRing)}>
              {all ? "Show fewer" : "Show all"}
            </button>
          )}
        </>
      )}
    >
      <div ref={body} className="@container">
        <div className="grid grid-cols-1 items-start gap-x-7 gap-y-5 @min-[980px]:grid-cols-[minmax(0,1fr)_300px]">
          <WorldMap rows={ranked} metric={metric} action={action} hover={hover} onHover={setHover} size={size} onResize={setSize} />
          {ranked.length === 0 ? (
            <p className="py-2 text-sm text-(--muted-2)">{metric === "visitors" ? "No visitors in this range." : "Nobody clicked in this range."}</p>
          ) : (
            <ul
              className={cx("grid grid-cols-1 gap-x-8 @min-[560px]:grid-cols-2 @min-[980px]:grid-cols-1", stretch ? "content-between" : "gap-y-1")}
              style={stretch ? { height: size.height } : undefined}
            >
              {shown.map((row) => (
                <li key={row.label} className="-mx-2 min-w-0" onMouseEnter={() => setHover(row.code ?? null)} onMouseLeave={() => setHover(null)}>
                  <CountryRow row={row} value={row[metric]} total={total} max={max} search={search} active={hover !== null && hover === row.code} onFocus={setHover} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Panel>
  )
}

function CountryRow({ row, value, total, max, search, active, onFocus }: {
  row: PeopleRow
  value: number
  total: number
  max: number
  search: string
  active: boolean
  onFocus: (code: string | null) => void
}) {
  const content = (
    <>
      <span className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate text-(--fg-2)">{flag(row.code)} {row.label}</span>
        <span className="flex shrink-0 items-baseline gap-2">
          <span className="font-medium tabular-nums text-(--fg)">{formatters.number(value)}</span>
          <span className="w-11 text-right text-xs tabular-nums text-(--muted-2)">{share(value, total)}</span>
        </span>
      </span>
      <ShareBar value={value} max={max} className="mt-1.5 h-1" />
    </>
  )
  // Visits PostHog couldn't place have no country to search recordings for.
  if (!row.code) return <div className="px-2 py-[5px]">{content}</div>
  return (
    <Link
      href={`/recordings?${search}&q=${encodeURIComponent(row.label)}`}
      title={`Recordings from ${row.label}`}
      onFocus={() => onFocus(row.code ?? null)}
      onBlur={() => onFocus(null)}
      className={cx("block rounded-lg px-2 py-[5px] transition-colors", active && "bg-(--ink)/[0.04]", focusRing)}
    >
      {content}
    </Link>
  )
}

function WorldMap({ rows, metric, action, hover, onHover, size, onResize }: {
  /** Countries with at least one, most first. */
  rows: PeopleRow[]
  metric: Metric
  action?: string
  hover: string | null
  onHover: (code: string | null) => void
  size: Size
  onResize: (size: Size) => void
}) {
  const box = React.useRef<HTMLDivElement>(null)
  const drag = React.useRef<{ id: number; left: number; top: number; view: View } | null>(null)
  const glide = React.useRef(0)
  const [view, setView] = React.useState<View>(WORLD)
  const [dragging, setDragging] = React.useState(false)
  const [hint, setHint] = React.useState<string | null>(null)
  const { width, height } = size
  const unit = width / COLUMNS
  const scale = unit * view.zoom
  const zoomed = view.zoom > 1.001

  React.useEffect(() => {
    if (!box.current) return
    const watch = new ResizeObserver(([entry]) => {
      const next = entry.contentRect.width
      onResize({ width: next, height: (next * ROWS) / COLUMNS })
    })
    watch.observe(box.current)
    return () => {
      watch.disconnect()
      cancelAnimationFrame(glide.current)
    }
  }, [onResize])

  // Zooming needs ⌘ or Ctrl held (a trackpad pinch counts as Ctrl), so a plain
  // scroll still moves the page. Bound by hand because React's onWheel can't
  // stop the browser from zooming the whole page.
  React.useEffect(() => {
    const el = box.current
    if (!el || !unit) return
    let hide: ReturnType<typeof setTimeout> | undefined
    const onWheel = (event: WheelEvent) => {
      clearTimeout(hide)
      if (!event.ctrlKey && !event.metaKey) {
        setHint(/Mac|iPhone|iPad/.test(navigator.platform) ? "Hold ⌘ and scroll, or pinch, to zoom" : "Hold Ctrl and scroll to zoom")
        hide = setTimeout(() => setHint(null), 1100)
        return
      }
      event.preventDefault()
      setHint(null)
      cancelAnimationFrame(glide.current)
      const at = el.getBoundingClientRect()
      const step = Math.max(-50, Math.min(50, event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY))
      setView((v) => zoomAt(v, v.zoom * Math.exp(-step * 0.01), event.clientX - at.left, event.clientY - at.top, unit))
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => {
      el.removeEventListener("wheel", onWheel)
      clearTimeout(hide)
    }
  }, [unit])

  const glideTo = (to: View) => {
    cancelAnimationFrame(glide.current)
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setView(to)
    const from = view
    let start: number | undefined
    const step = (now: number) => {
      start ??= now
      const done = Math.min(1, (now - start) / 260), eased = 1 - (1 - done) ** 3
      setView(done === 1 ? to : clamp({
        zoom: from.zoom * (to.zoom / from.zoom) ** eased,
        x: from.x + (to.x - from.x) * eased,
        y: from.y + (to.y - from.y) * eased,
      }))
      if (done < 1) glide.current = requestAnimationFrame(step)
    }
    glide.current = requestAnimationFrame(step)
  }
  const zoomBy = (factor: number) => glideTo(zoomAt(view, view.zoom * factor, width / 2, height / 2, unit))

  const max = rows[0]?.[metric] ?? 1
  const values = new Map(rows.map((row) => [row.code, row[metric]]))
  // Circles shrink on a small map and grow gently when zoomed in.
  const fit = Math.min(1, (width / 760) ** 0.75)
  const pins: Pin[] = rows.flatMap((row) => {
    const at = row.code && CENTRES[row.code]
    if (!row.code || !at) return []
    return [{
      row, code: row.code, value: row[metric],
      x: (at[0] + 0.5 - view.x) * scale,
      y: (at[1] + 0.5 - view.y) * scale,
      radius: (4.5 + 13 * Math.sqrt(row[metric] / max)) * view.zoom ** 0.35 * fit,
    }]
  })
  const inView = pins.filter((pin) => pin.x >= 0 && pin.x <= width && pin.y >= 0 && pin.y <= height)
  const active = dragging ? null : hover
  const pointed = inView.find((pin) => pin.code === active)

  const colour = (code: string) => {
    if (code && code === active) return "var(--accent)"
    const value = values.get(code)
    return value && !pointed ? `color-mix(in srgb, var(--accent) ${Math.round(22 + 38 * Math.sqrt(value / max))}%, ${QUIET})` : QUIET
  }

  const endDrag = (event: React.PointerEvent) => {
    if (drag.current?.id !== event.pointerId) return
    drag.current = null
    setDragging(false)
  }

  return (
    <div
      ref={box}
      className={cx("relative w-full touch-pan-y overflow-hidden rounded-lg select-none", zoomed && (dragging ? "cursor-grabbing" : "cursor-grab"))}
      style={{ aspectRatio: `${COLUMNS} / ${ROWS}` }}
      onPointerDown={(event) => {
        if (!zoomed || event.button !== 0 || (event.target as HTMLElement).closest("button")) return
        cancelAnimationFrame(glide.current)
        drag.current = { id: event.pointerId, left: event.clientX, top: event.clientY, view }
      }}
      onPointerMove={(event) => {
        const from = drag.current
        if (from?.id !== event.pointerId) return
        const dx = event.clientX - from.left, dy = event.clientY - from.top
        if (!dragging) {
          if (Math.hypot(dx, dy) < 3) return
          setDragging(true)
          event.currentTarget.setPointerCapture(event.pointerId)
        }
        setView(clamp({ zoom: view.zoom, x: from.view.x - dx / scale, y: from.view.y - dy / scale }))
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest("button")) return
        const at = event.currentTarget.getBoundingClientRect()
        glideTo(zoomAt(view, view.zoom * 2, event.clientX - at.left, event.clientY - at.top, unit))
      }}
    >
      {width > 0 && (
        <>
          <svg width={width} height={height} className="block" role="img" aria-label={`World map of ${metric === "visitors" ? "visitors" : "people who clicked"} by country`}>
            <g transform={`scale(${scale}) translate(${-view.x} ${-view.y})`} fill="none" strokeWidth={0.62} strokeLinecap="round">
              {LAND.map(({ code, path }) => (
                <path key={code} d={path} className="transition-[stroke] duration-200 motion-reduce:transition-none" style={{ stroke: colour(code) }} />
              ))}
            </g>
            {/* Biggest first, so a small country is never hidden behind a big one. */}
            {pins.map(({ code, x, y, radius }) => (
              <g
                key={code}
                transform={`translate(${x} ${y})`}
                className={cx("transition-opacity duration-200 motion-reduce:transition-none", pointed && code !== active && "opacity-35")}
                onMouseEnter={() => onHover(code)}
                onMouseLeave={() => onHover(null)}
              >
                <circle r={radius} fill="var(--accent)" fillOpacity={0.2} stroke="var(--accent)" strokeOpacity={0.55} />
                <circle r={Math.max(1.9, 3.4 * fit)} fill="var(--accent)" stroke="var(--panel)" strokeWidth={1.5} />
                <circle r={Math.max(radius, 11)} fill="transparent" />
              </g>
            ))}
          </svg>

          {!pointed && labelSpots(inView, size).map(({ pin, left, top }) => (
            <div key={pin.code} className={cx("pointer-events-none absolute flex h-[22px] items-center gap-[5px] rounded-[7px] px-[7px] text-[11.5px] font-medium whitespace-nowrap tabular-nums text-(--fg)", CHIP)} style={{ left, top }}>
              <span>{flag(pin.code)}</span>{formatters.number(pin.value)}
            </div>
          ))}
          {pointed && <CountryTip pin={pointed} action={action} size={size} />}

          {/* Bottom left is open sea, so the buttons cover no land. */}
          <div className={cx("absolute bottom-px left-px flex flex-col divide-y divide-(--ink)/[0.07] overflow-hidden rounded-[9px]", CHIP)}>
            <MapButton label="Zoom in" onClick={() => zoomBy(1.7)} disabled={view.zoom >= MAX_ZOOM}><RiAddLine /></MapButton>
            <MapButton label="Zoom out" onClick={() => zoomBy(1 / 1.7)} disabled={!zoomed}><RiSubtractLine /></MapButton>
            {zoomed && <MapButton label="Show the whole world" onClick={() => glideTo(WORLD)}><RiRefreshLine /></MapButton>}
          </div>

          <div className={cx("pointer-events-none absolute inset-0 grid place-items-center bg-(--panel)/55 transition-opacity duration-200", hint ? "opacity-100" : "opacity-0")} aria-hidden>
            {hint && <span className={cx("rounded-[9px] px-3 py-1.5 text-[13px] font-medium text-(--fg)", CHIP)}>{hint}</span>}
          </div>
        </>
      )}
    </div>
  )
}

/** Places a number by the biggest countries in view, leaving out any with no free spot. */
function labelSpots(pins: Pin[], { width, height }: Size) {
  const placed: { pin: Pin; left: number; top: number; wide: number }[] = []
  for (const pin of pins.slice(0, width < 480 ? 1 : 8)) {
    const wide = 32 + formatters.number(pin.value).length * 7
    const gap = pin.radius + 4, near = gap * 0.7
    const spots = [
      [pin.x - wide / 2, pin.y - 22 - gap], [pin.x - wide / 2, pin.y + gap],
      [pin.x + gap, pin.y - 11], [pin.x - wide - gap, pin.y - 11],
      [pin.x + near, pin.y - 20 - near], [pin.x - wide - near, pin.y - 20 - near],
      [pin.x + near, pin.y + near], [pin.x - wide - near, pin.y + near],
    ].map(([left, top]) => ({ pin, wide, left: Math.max(1, Math.min(width - wide - 1, left)), top: Math.max(1, Math.min(height - 23, top)) }))
    const free = spots.find(({ left, top }) =>
      !(left < 34 && top > height - 118) &&
      !placed.some((other) => left < other.left + other.wide + 4 && left + wide + 4 > other.left && top < other.top + 25 && top + 25 > other.top) &&
      !pins.some((other) => other !== pin && other.x > left - 8 && other.x < left + wide + 8 && other.y > top - 8 && other.y < top + 30))
    if (free) placed.push(free)
  }
  return placed
}

function CountryTip({ pin, action, size }: { pin: Pin; action?: string; size: Size }) {
  const { row, x, y, radius } = pin
  const tall = action ? 104 : 66
  const wide = Math.min(210, size.width)
  const right = x + radius + 10 + wide <= size.width
  return (
    <div
      className="pointer-events-none absolute z-10 rounded-[10px] bg-(--popover) px-3 py-2.5 text-[12.5px] shadow-[0_0_0_1px_color-mix(in_srgb,var(--ink)_9%,transparent),0_12px_28px_rgba(0,0,0,0.12)] dark:bg-(--raised) dark:shadow-[0_0_0_1px_color-mix(in_srgb,var(--ink)_9%,transparent),0_12px_28px_rgba(0,0,0,0.45)]"
      style={{
        width: wide,
        left: Math.max(0, right ? x + radius + 10 : x - radius - 10 - wide),
        top: Math.max(0, Math.min(size.height - tall, y - tall / 2)),
      }}
    >
      <p className="mb-1 truncate font-medium text-(--fg)">{flag(row.code)} {row.label}</p>
      <dl className="leading-[19px]">
        <TipLine label="Visitors" value={formatters.number(row.visitors)} />
        {action && <TipLine label={`Clicked ${action}`} value={formatters.number(row.clickers)} />}
        {action && <TipLine label="Click rate" value={share(row.clickers, row.visitors)} />}
      </dl>
    </div>
  )
}

function TipLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="truncate text-(--fg-2)">{label}</dt>
      <dd className="font-medium tabular-nums text-(--fg)">{value}</dd>
    </div>
  )
}

function MapButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-7 place-items-center text-(--muted) outline-(--accent) -outline-offset-2 hover:bg-(--ink)/[0.05] hover:text-(--fg) focus-visible:outline-2 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-[15px]"
    >
      {children}
    </button>
  )
}
