import * as React from "react"
import "@posthog/rrweb-replay/dist/style.css"
import { RiPauseFill, RiPlayFill } from "@remixicon/react"
import { loadRecording } from "@/actions/visitors"
import { Button } from "@/components/Button"
import { Toggle } from "@/components/app/Toggle"
import { cx, focusRing } from "@/lib/utils"

/** The parts of the rrweb player used here. */
type Player = {
  play: (at?: number) => void
  pause: (at?: number) => void
  getCurrentTime: () => number
  getMetaData: () => { totalTime: number }
  setConfig: (config: Record<string, unknown>) => void
  on: (event: string, handler: (payload: unknown) => void) => void
  destroy?: () => void
}
type Recorded = { type: number; timestamp: number; data: unknown }
type Size = { width: number; height: number }

const SPEEDS = [1, 2, 4, 8]
/** rrweb's "page opened" event, which carries the address and window size. */
const META = 4

const clock = (ms: number) => {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

/** Recordings already fetched while this page is open, so going back is instant. */
const fetched = new Map<string, Promise<Recorded[]>>()
function fetchRecording(workspaceId: string, sessionId: string) {
  const key = `${workspaceId}:${sessionId}`
  let hit = fetched.get(key)
  if (!hit) {
    hit = loadRecording(workspaceId, sessionId).then((result) => {
      if (!result.ok) throw new Error(result.error)
      return JSON.parse(result.events) as Recorded[]
    })
    hit.catch(() => fetched.delete(key))
    fetched.set(key, hit)
    if (fetched.size > 8) fetched.delete(fetched.keys().next().value!)
  }
  return hit
}

export function ReplayPlayer({ workspaceId, sessionId, sample }: { workspaceId: string; sessionId: string; sample: boolean }) {
  const stage = React.useRef<HTMLDivElement>(null)
  const root = React.useRef<HTMLDivElement>(null)
  const player = React.useRef<Player | null>(null)
  const [events, setEvents] = React.useState<Recorded[] | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [playing, setPlaying] = React.useState(false)
  const [now, setNow] = React.useState(0)
  const [total, setTotal] = React.useState(0)
  const [speed, setSpeed] = React.useState(1)
  const [skipIdle, setSkipIdle] = React.useState(true)
  const [page, setPage] = React.useState<Size | null>(null)
  const [room, setRoom] = React.useState<Size>({ width: 0, height: 0 })

  React.useEffect(() => {
    if (sample) return
    let gone = false
    fetchRecording(workspaceId, sessionId).then(
      (loaded) => { if (!gone) setEvents(loaded) },
      (reason) => { if (!gone) setError(reason instanceof Error ? reason.message : "This recording couldn't be opened.") },
    )
    return () => { gone = true }
  }, [workspaceId, sessionId, sample])

  React.useEffect(() => {
    const box = root.current
    if (!events || !box) return
    let gone = false, frame = 0
    void import("@posthog/rrweb-replay").then(({ Replayer }) => {
      if (gone) return
      const made = new Replayer(events as never, {
        root: box, skipInactive: true, showWarning: false, triggerFocus: false,
        mouseTail: { strokeStyle: "#4d7cff", lineWidth: 2, duration: 600 },
      }) as unknown as Player
      player.current = made
      setTotal(made.getMetaData().totalTime)
      const first = events.find((event) => event.type === META)?.data as Partial<Size> | undefined
      if (first?.width && first.height) setPage({ width: first.width, height: first.height })
      made.on("resize", (size) => setPage(size as Size))
      made.on("finish", () => setPlaying(false))
      made.play(0)
      setPlaying(true)
      const tick = () => { setNow(made.getCurrentTime()); frame = requestAnimationFrame(tick) }
      frame = requestAnimationFrame(tick)
    }).catch(() => { if (!gone) setError("The player couldn't start. Reload the page to try again.") })
    return () => {
      gone = true
      cancelAnimationFrame(frame)
      player.current?.pause()
      player.current?.destroy?.()
      player.current = null
      box.replaceChildren()
    }
  }, [events])

  React.useEffect(() => {
    if (!stage.current) return
    const watch = new ResizeObserver(([entry]) => setRoom({ width: entry.contentRect.width, height: entry.contentRect.height }))
    watch.observe(stage.current)
    return () => watch.disconnect()
  }, [])

  React.useEffect(() => { player.current?.setConfig({ speed, skipInactive: skipIdle }) }, [speed, skipIdle, total])

  const toggle = () => {
    if (!player.current) return
    if (playing) player.current.pause()
    else player.current.play(now >= total - 50 ? 0 : now)
    setPlaying(!playing)
  }
  const seek = (at: number) => {
    if (playing) player.current?.play(at)
    else player.current?.pause(at)
    setNow(at)
  }

  const scale = page && room.width ? Math.min(room.width / page.width, room.height / page.height) : 1
  const message = sample ? "Sample websites have no real visits to play. Connect PostHog on your own website to watch them here." : error

  return (
    <div>
      <div ref={stage} className="relative aspect-[16/10] w-full overflow-hidden bg-(--sunken)">
        <div
          ref={root}
          className="absolute top-0 left-0 origin-top-left"
          style={{
            width: page?.width, height: page?.height,
            transform: page ? `translate(${(room.width - page.width * scale) / 2}px, ${(room.height - page.height * scale) / 2}px) scale(${scale})` : undefined,
          }}
        />
        {(message || !events) && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-(--fg-3)" role="status">
            <p className="max-w-[46ch]">{message ?? "Loading the recording. The first time takes a few seconds."}</p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-(--line) px-4 py-3">
        <Button className="size-8 p-0" onClick={toggle} disabled={!total} aria-label={playing ? "Pause" : "Play"}>
          {playing ? <RiPauseFill className="size-4" aria-hidden /> : <RiPlayFill className="size-4" aria-hidden />}
        </Button>
        <span className="w-20 shrink-0 text-xs tabular-nums text-(--muted)">{clock(now)} / {clock(total)}</span>
        <input
          type="range" min={0} max={total || 1} step={100} value={Math.min(now, total)} disabled={!total}
          onChange={(event) => seek(Number(event.target.value))}
          aria-label="Move through the recording" aria-valuetext={clock(now)}
          className={cx("h-1.5 min-w-32 flex-1 cursor-pointer accent-(--accent)", focusRing)}
        />
        <Button variant="secondary" className="h-8 w-12 px-0 tabular-nums" onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])} aria-label={`Speed: ${speed} times. Change speed`}>{speed}×</Button>
        <span className="flex items-center gap-2 text-xs text-(--fg-3)"><Toggle label="Skip quiet moments" on={skipIdle} onChange={setSkipIdle} />Skip quiet moments</span>
      </div>
    </div>
  )
}
