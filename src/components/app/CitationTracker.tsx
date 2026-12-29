import { OwnerOnly, useCanEdit } from "@/components/app/Access"
import * as React from "react"
import Link from "@/lib/router/link"
import { RiCheckLine, RiCloseLine, RiDeleteBinLine, RiExternalLinkLine, RiRefreshLine } from "@remixicon/react"
import { Button } from "@/components/Button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/Dialog"
import { Label } from "@/components/Label"
import { Textarea } from "@/components/Textarea"
import { checkTrackedQuestion, setWeeklyAiCheck, stopTrackingQuestion, trackQuestions } from "@/actions/aiSearch"
import { AI_SOURCES } from "@/lib/constants"
import { AI_PLATFORMS, belongsTo, hostOf, money, type AiPlatformId } from "@/lib/dataforseo/types"
import { cx, focusRing } from "@/lib/utils"
import type { AiCitation } from "@/db/schema"
import { AddCitationDialog } from "./CitationBoard"
import { StatusMessage, type Status } from "./StatusMessage"
import { Toggle } from "./Toggle"

const NAME: Record<string, string> = Object.fromEntries([...AI_SOURCES, ...AI_PLATFORMS].map((s) => [s.id, s.name]))
const ASKABLE = AI_PLATFORMS.map((p) => p.id) as AiPlatformId[]

export type TrackerData = {
  workspaceId: string
  domain: string
  today: string
  questions: string[]
  citations: AiCitation[]
  schedule: { weekly: boolean; platforms: AiPlatformId[]; lastRunAt: string | null }
  /** The most one answer can cost, or null when DataForSEO isn't connected. */
  answerMicros: number | null
}

const day = (value: string) => {
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
}

/**
 * Which questions AI assistants answer with the website as a source. Athena
 * asks the assistants through DataForSEO (on a click, or every week) and keeps
 * each answer, so a cell opens to what the assistant actually said.
 */
export function CitationTracker({ data }: { data: TrackerData }) {
  const { workspaceId, domain, questions, citations, schedule, answerMicros } = data
  const connected = answerMicros !== null
  const canChange = useCanEdit()
  const [chosen, setChosen] = React.useState<AiPlatformId[]>(schedule.platforms)
  const [status, setStatus] = React.useState<Status>(null)
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null)
  const [approvedEach, setApprovedEach] = React.useState<number | null>(null)
  const stop = React.useRef(false)
  const [, startSave] = React.useTransition()

  const latest = React.useMemo(() => {
    const map = new Map<string, AiCitation>()
    for (const row of citations) {
      const key = `${row.prompt}|${row.platform}`
      const before = map.get(key)
      if (!before || row.checkedAt > before.checkedAt) map.set(key, row)
    }
    return map
  }, [citations])
  const columns = React.useMemo(() => {
    const extra = [...new Set(citations.map((c) => c.platform))].filter((p) => !ASKABLE.includes(p as AiPlatformId))
    return [...ASKABLE, ...extra]
  }, [citations])

  const cells = [...latest.values()].filter((c) => questions.includes(c.prompt))
  const cited = cells.filter((c) => c.wasCited).length
  const rivals = new Map<string, number>()
  for (const cell of cells) {
    for (const name of (cell.competitorsCited ?? "").split(",").map((v) => v.trim()).filter(Boolean)) {
      const host = hostOf(name) ?? name
      if (!belongsTo(host, domain)) rivals.set(host, (rivals.get(host) ?? 0) + 1)
    }
  }
  const topRivals = [...rivals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)

  const perQuestion = connected ? answerMicros * chosen.length : null
  const priceEach = approvedEach ?? perQuestion
  const running = progress !== null

  const savePlatforms = (next: AiPlatformId[]) => {
    if (next.length === 0) return
    setChosen(next)
    setApprovedEach(null)
    startSave(async () => { await setWeeklyAiCheck(workspaceId, schedule.weekly, next) })
  }

  async function checkAll(list: string[]) {
    if (!priceEach || list.length === 0) return
    stop.current = false
    setStatus(null)
    setProgress({ done: 0, total: list.length })
    let done = 0, citedNow = 0, problem: string | null = null
    const queue = [...list]
    const worker = async () => {
      while (queue.length && !stop.current && !problem) {
        const question = queue.shift()!
        const result = await checkTrackedQuestion(workspaceId, question, chosen, priceEach)
        if (!result.ok) {
          problem = result.error
          if (result.priceMicros) setApprovedEach(result.priceMicros)
          stop.current = true
          return
        }
        if (result.message.startsWith("Cited")) citedNow++
        done++
        setProgress({ done, total: list.length })
      }
    }
    await Promise.all([worker(), worker(), worker()])
    setProgress(null)
    setStatus(problem
      ? { ok: false, error: done ? `Checked ${done} of ${list.length}, then stopped: ${problem}` : problem }
      : { ok: true, message: list.length === 1 ? `Checked. ${citedNow ? "You were cited." : "You weren't cited this time."}` : `Checked ${done} questions. Cited in ${citedNow} of them by at least one assistant.` })
  }

  return (
    <section className="shell mt-4 flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-2 px-3 pt-2.5 pb-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold leading-[17px] text-(--fg)">Citation tracker</h2>
          <p className="mt-1 text-xs text-(--muted-2)">
            The questions you want AI assistants to answer with {domain} as a source.
          </p>
        </div>
        {canChange && <div className="flex flex-wrap items-center gap-2">
          <AddQuestionsDialog workspaceId={workspaceId} />
          <AddCitationDialog workspaceId={workspaceId} defaultDate={data.today} />
          {connected && questions.length > 0 && (running ? (
            <Button variant="secondary" onClick={() => { stop.current = true }}>
              Stop ({progress.done} of {progress.total})
            </Button>
          ) : (
            <Button onClick={() => checkAll(questions)} title="The most this can cost. DataForSEO bills your account only for answers that come back.">
              <RiRefreshLine className="mr-1 size-4" aria-hidden />
              Check all · up to {money((priceEach ?? 0) * questions.length)}
            </Button>
          ))}
        </div>}
      </div>

      <div className="card px-4 py-4">
        {questions.length === 0 ? (
          <EmptyTracker connected={connected} />
        ) : (
          <>
            <div className="mb-4 grid grid-cols-1 gap-4 border-b border-(--line) pb-4 sm:grid-cols-[auto_1fr_auto]">
              <div>
                <p className="text-xs text-(--muted-2)">Cited in the latest answers</p>
                <p className="mt-0.5 text-xl font-medium tabular-nums text-(--fg)">
                  {cells.length ? `${Math.round((cited / cells.length) * 100)}%` : "-"}
                  <span className="ml-2 text-xs font-normal text-(--muted-2)">{cited} of {cells.length}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 sm:justify-center">
                {ASKABLE.map((platform) => {
                  const own = cells.filter((c) => c.platform === platform)
                  return (
                    <div key={platform}>
                      <p className="text-xs text-(--muted-2)">{NAME[platform]}</p>
                      <p className="mt-0.5 text-sm tabular-nums text-(--fg-2)">
                        {own.length ? `${own.filter((c) => c.wasCited).length} of ${own.length}` : "-"}
                      </p>
                    </div>
                  )
                })}
              </div>
              {topRivals.length > 0 && (
                <div className="min-w-0 sm:max-w-64">
                  <p className="text-xs text-(--muted-2)">Cited instead most often</p>
                  <p className="mt-0.5 truncate text-sm text-(--fg-2)" title={topRivals.map(([h, n]) => `${h} (${n})`).join(", ")}>
                    {topRivals.map(([host, count]) => `${host} ${count}`).join(" · ")}
                  </p>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead>
                  <tr className="border-b border-(--line)">
                    <th className="py-2 pr-3 text-left text-xs font-medium text-(--muted-2)">Question</th>
                    {columns.map((p) => (
                      <th key={p} className="w-20 px-1 py-2 text-center text-xs font-medium text-(--muted-2)">{NAME[p] ?? p}</th>
                    ))}
                    {canChange && <th className="w-36 py-2 pl-2 text-right text-xs font-medium text-(--muted-2)">
                      <span className="sr-only">Actions</span>
                    </th>}
                  </tr>
                </thead>
                <tbody>
                  {questions.map((question) => (
                    <tr key={question} className="group border-b border-(--line) last:border-0">
                      <td className="py-2 pr-3 text-(--fg)">{question}</td>
                      {columns.map((platform) => (
                        <td key={platform} className="px-1 py-2 text-center">
                          <Cell cell={latest.get(`${question}|${platform}`)} platform={platform} domain={domain} />
                        </td>
                      ))}
                      {canChange && <td className="py-2 pl-2 text-right whitespace-nowrap">
                        {connected && (
                          <button
                            type="button"
                            disabled={running}
                            onClick={() => checkAll([question])}
                            className={cx("rounded px-1.5 py-1 text-xs text-(--accent) hover:underline disabled:opacity-40", focusRing)}
                            title="Ask the chosen assistants this question now"
                          >
                            Check · {money(priceEach ?? 0)}
                          </button>
                        )}
                        <StopTracking workspaceId={workspaceId} question={question} disabled={running} />
                      </td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <StatusMessage state={status} className="mt-3" />
        {running && (
          <p role="status" className="mt-3 text-sm text-(--fg-3)">
            Asking the assistants: {progress.done} of {progress.total} questions done. Each one takes about half a minute.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2.5 text-xs text-(--muted-2)">
        {!canChange ? (
          <span>{schedule.weekly ? "Checked every week." : "Checked by hand."}{schedule.lastRunAt ? ` Last weekly check ${day(schedule.lastRunAt)}.` : ""}</span>
        ) : connected ? (
          <>
            <span className="flex flex-wrap items-center gap-1.5">
              Ask
              {ASKABLE.map((platform) => {
                const on = chosen.includes(platform)
                return (
                  <button
                    key={platform}
                    type="button"
                    aria-pressed={on}
                    disabled={running || (on && chosen.length === 1)}
                    onClick={() => savePlatforms(on ? chosen.filter((p) => p !== platform) : [...chosen, platform])}
                    className={cx("rounded-full px-2 py-0.5", on ? "bg-(--raised) text-(--fg)" : "text-(--dim) line-through", focusRing)}
                  >
                    {NAME[platform]}
                  </button>
                )
              })}
            </span>
            <WeeklySwitch
              workspaceId={workspaceId}
              weekly={schedule.weekly}
              platforms={chosen}
              weeklyMicros={(perQuestion ?? 0) * questions.length}
            />
            {schedule.lastRunAt && <span>Last weekly check {day(schedule.lastRunAt)}</span>}
          </>
        ) : (
          <OwnerOnly><span>
            <Link href="/settings/integrations?source=dataforseo" className="text-(--accent) hover:underline">Connect DataForSEO</Link>{" "}
            and Athena asks ChatGPT, Claude, Gemini and Perplexity for you, every week if you like. You can still log checks by hand.
          </span></OwnerOnly>
        )}
      </div>
    </section>
  )
}

function EmptyTracker({ connected }: { connected: boolean }) {
  return (
    <div className="py-6 text-center">
      <p className="text-sm font-medium text-(--fg)">Add the questions your customers ask AI</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-(--muted-2)">
        For example "What is the best tool for tracking SEO and AI traffic?".{" "}
        {connected ? "Athena asks each assistant and shows whether it used your site as a source." : "Then log what each assistant answered."}{" "}
        <Link href="/research/ai-visibility" className="text-(--accent) hover:underline">AI Visibility</Link> shows real questions people ask about your site.
      </p>
    </div>
  )
}

function Cell({ cell, platform, domain }: { cell: AiCitation | undefined; platform: string; domain: string }) {
  if (!cell) return <span className="text-(--dim)">-</span>
  const label = cell.wasCited ? `Cited${cell.position ? ` as source #${cell.position}` : ""}` : "Not cited"
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={`${NAME[platform] ?? platform}: ${label}, checked ${day(cell.checkedAt)}. Open the answer.`}
          title={`${label}, ${day(cell.checkedAt)}`}
          className={cx(
            "inline-flex h-6 min-w-6 items-center justify-center gap-0.5 rounded px-1 text-xs tabular-nums",
            cell.wasCited ? "bg-(--good)/10 text-(--good-text)" : "bg-(--raised) text-(--fg-3)",
            focusRing,
          )}
        >
          {cell.wasCited ? <RiCheckLine className="size-4" aria-hidden /> : <RiCloseLine className="size-4" aria-hidden />}
          {cell.wasCited && cell.position ? `#${cell.position}` : null}
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto border-(--line-strong) bg-(--sunken) p-5 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-medium">{cell.prompt}</DialogTitle>
          <DialogDescription className="text-xs text-(--muted-2)">
            {NAME[platform] ?? platform}{cell.model ? ` (${cell.model})` : ""} · {day(cell.checkedAt)} ·{" "}
            {cell.source === "dataforseo" ? "Asked by Athena" : "Logged by hand"}
          </DialogDescription>
        </DialogHeader>
        <p className={cx("mt-4 text-sm font-medium", cell.wasCited ? "text-(--good-text)" : "text-(--fg-2)")}>
          {cell.wasCited ? `${label}.` : `${domain} was not among the sources.`}
        </p>
        {cell.answer && (
          <div className="mt-3 rounded-lg bg-surface p-3 text-[13px] leading-relaxed whitespace-pre-line text-(--fg-2)">
            {cell.answer}
          </div>
        )}
        {cell.sources && cell.sources.length > 0 && (
          <div className="mt-4">
            <p className="text-xs text-(--muted-2)">Sources the answer cited</p>
            <ol className="mt-1.5 space-y-1">
              {cell.sources.map((source, index) => (
                <li key={source.url} className="flex items-baseline gap-2 text-sm">
                  <span className="w-5 shrink-0 text-right text-xs tabular-nums text-(--dim)">{index + 1}</span>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className={cx("min-w-0 truncate hover:underline", belongsTo(source.url, domain) ? "font-medium text-(--good-text)" : "text-(--fg-2)")}
                  >
                    {source.title ?? hostOf(source.url) ?? source.url}
                    <span className="ml-1.5 text-xs text-(--muted-2)">{hostOf(source.url)}</span>
                  </a>
                  <RiExternalLinkLine className="size-3 shrink-0 text-(--dim)" aria-hidden />
                </li>
              ))}
            </ol>
          </div>
        )}
        {!cell.sources?.length && cell.competitorsCited && (
          <p className="mt-3 text-sm text-(--fg-3)">Cited instead: {cell.competitorsCited}</p>
        )}
        {cell.notes && <p className="mt-3 text-sm text-(--fg-3)">{cell.notes}</p>}
      </DialogContent>
    </Dialog>
  )
}

function AddQuestionsDialog({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = React.useState(false)
  const [text, setText] = React.useState("")
  const [status, setStatus] = React.useState<Status>(null)
  const [pending, start] = React.useTransition()
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setStatus(null) }}>
      <DialogTrigger asChild>
        <Button variant="secondary">Add questions</Button>
      </DialogTrigger>
      <DialogContent className="border-(--line-strong) bg-(--sunken) p-5 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Add questions to track</DialogTitle>
          <DialogDescription className="text-xs text-(--muted-2)">
            One per line, written the way a customer would ask an AI assistant. Adding them costs nothing.
          </DialogDescription>
        </DialogHeader>
        <form
          className="mt-4 space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            start(async () => {
              const result = await trackQuestions(workspaceId, text)
              setStatus(result)
              if (result.ok) { setText(""); setOpen(false) }
            })
          }}
        >
          <Label htmlFor="track-questions" className="sr-only">Questions</Label>
          <Textarea
            id="track-questions"
            rows={6}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={"What is the best SEO dashboard for a small business?\nHow do I see traffic from ChatGPT in Google Analytics?"}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" isLoading={pending} disabled={!text.trim()}>Track questions</Button>
            <StatusMessage state={status} />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function StopTracking({ workspaceId, question, disabled }: { workspaceId: string; question: string; disabled: boolean }) {
  const [pending, start] = React.useTransition()
  return (
    <button
      type="button"
      disabled={disabled || pending}
      onClick={() => {
        if (!window.confirm(`Stop tracking "${question}"? Its past checks are removed too.`)) return
        start(async () => { await stopTrackingQuestion(workspaceId, question) })
      }}
      className={cx("ml-1 inline-flex rounded p-1 align-middle text-(--dim) opacity-0 group-hover:opacity-100 hover:text-(--fg) focus-visible:opacity-100 disabled:opacity-40", focusRing)}
      title="Stop tracking this question"
      aria-label={`Stop tracking ${question}`}
    >
      <RiDeleteBinLine className="size-3.5" aria-hidden />
    </button>
  )
}

function WeeklySwitch({ workspaceId, weekly, platforms, weeklyMicros }: { workspaceId: string; weekly: boolean; platforms: AiPlatformId[]; weeklyMicros: number }) {
  const [on, setOn] = React.useState(weekly)
  const [pending, start] = React.useTransition()
  return (
    <span className="inline-flex items-center gap-2">
      <Toggle
        label="Check every week"
        on={on}
        disabled={pending}
        onChange={(next) => {
          setOn(next)
          start(async () => {
            const result = await setWeeklyAiCheck(workspaceId, next, platforms)
            if (!result.ok) setOn(!next)
          })
        }}
      />
      Check every week{weeklyMicros > 0 ? `, up to ${money(weeklyMicros)} a week` : ""}
    </span>
  )
}
