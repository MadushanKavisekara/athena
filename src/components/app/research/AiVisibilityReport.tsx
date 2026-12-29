import { EditOnly } from "@/components/app/Access"
import { useMemo, useState, useTransition } from "react"
import Link from "@/lib/router/link"
import { Checkbox } from "@/components/Checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "@/components/Table"
import { addResearchIdeas } from "@/actions/research"
import { trackQuestions } from "@/actions/aiSearch"
import type { ResearchRow } from "@/lib/dataforseo/types"
import { cx } from "@/lib/utils"
import { StatusMessage, type Status } from "../StatusMessage"
import { compact, shortDate, whole } from "./format"
import { dash, ExportButton, Pager, quietButton, ReportTitle, SaveViewButton, SegmentedButtons, SortHeader, Stat, TableSearch, useReportTable, type ReportProps } from "./shared"

const PLATFORM: Record<string, string> = { chat_gpt: "ChatGPT", google: "AI Overview" }
const platformName = (key: string | null | undefined) => (key && PLATFORM[key]) ?? key ?? "-"
const tick = "size-3.5"

type Show = "all" | "source" | "named"
const value = (row: ResearchRow, key: string) => key === "cited" ? (row.cited ? 1 : 0) : row[key as keyof ResearchRow] as string | number | null | undefined

/**
 * How often AI answers mention a website, and the real questions behind
 * those answers. Questions can go straight to the citation tracker or the
 * content board.
 */
export function AiVisibilityReport({ workspaceId, run, meta, refresh }: ReportProps) {
  const { input, result, savedView } = run
  const ai = result.ai
  const [search, setSearch] = useState(savedView?.search ?? "")
  const [show, setShow] = useState<Show>((savedView?.filters?.show as Show) ?? "all")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [status, setStatus] = useState<Status>(null)
  const [pending, startTransition] = useTransition()
  const rows = useMemo(() => result.rows.filter((row) =>
    (show === "all" || (show === "source" ? row.cited : !row.cited)) &&
    row.label.toLowerCase().includes(search.toLowerCase())), [result.rows, show, search])
  const table = useReportTable(rows, value, { sort: savedView?.sort ?? "volume", direction: savedView?.direction ?? "desc" })
  const asSource = result.rows.filter((row) => row.cited).length
  const maxPlatform = Math.max(1, ...(ai?.platforms ?? []).map((p) => p.mentions))
  const maxSource = Math.max(1, ...(ai?.sources ?? []).map((s) => s.mentions))
  const chosen = result.rows.filter((row) => selected.has(row.label))
  const allShown = table.shown.length > 0 && table.shown.every((row) => selected.has(row.label))
  const toggle = (label: string, on: boolean) => setSelected((previous) => {
    const next = new Set(previous)
    if (on) next.add(label)
    else next.delete(label)
    return next
  })
  const send = (where: "tracker" | "board") => startTransition(async () => {
    setStatus(where === "tracker"
      ? await trackQuestions(workspaceId, chosen.map((row) => row.label))
      : await addResearchIdeas(workspaceId, chosen.map((row) => ({ title: row.label }))))
    setSelected(new Set())
  })

  return <div className="space-y-3">
    <ReportTitle title={input.target} meta={meta}>
      <EditOnly><SaveViewButton workspaceId={workspaceId} id={run.id} savedName={run.savedName}
        view={{ search, sort: table.sort, direction: table.direction, pageUrl: "", filters: { show } }} /></EditOnly>
      <ExportButton filename={`ai-visibility-${input.target.replace(/[^a-z0-9]+/gi, "-")}.csv`} context={[`AI answers mentioning ${input.target}`, meta]}
        headers={["Question", "Where", "AI search volume", "Your site a source", "Other sources", "Last seen", "Answer"]}
        rows={() => table.sorted.map((r) => [r.label, platformName(r.platform), r.volume, r.cited ? "Yes" : "No", (r.sourceDomains ?? []).join(" "), r.observedAt, r.description])} />
      {refresh}
    </ReportTitle>

    <section className="card">
      <div className="flex flex-wrap items-end gap-x-9 gap-y-4 px-5 pt-4 pb-4">
        <Stat label="AI answers mentioning it" value={ai?.mentions != null ? whole(ai.mentions) : "-"} />
        <Stat label="AI search volume" value={ai?.aiSearchVolume != null ? compact(ai.aiSearchVolume) : "-"} />
        <Stat label="Questions found" value={whole(result.total ?? result.rows.length)} />
        <Stat label="Used as a source" value={result.rows.length ? `${Math.round((asSource / result.rows.length) * 100)}%` : "-"}>
          <p className="text-xs text-(--muted-2)">{asSource} of {result.rows.length} answers below</p>
        </Stat>
      </div>
      {ai && (ai.platforms.length > 0 || ai.sources.length > 0) && <div className="grid grid-cols-1 gap-6 border-t border-(--line) px-5 py-4 lg:grid-cols-2">
        <div>
          <p className="text-xs text-(--muted-2)">Where it comes up</p>
          <ul className="mt-2 space-y-2">
            {ai.platforms.map((p) => <li key={p.key} className="text-sm">
              <div className="flex items-baseline justify-between gap-3"><span className="text-(--fg-2)">{platformName(p.key)}</span>
                <span className="tabular-nums text-(--fg)">{whole(p.mentions)} <span className="text-xs text-(--muted-2)">mentions</span></span></div>
              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-(--ink)/[0.06]" aria-hidden>
                <span className="block h-full rounded-full bg-violet-500/70" style={{ width: `${(p.mentions / maxPlatform) * 100}%` }} /></span>
            </li>)}
          </ul>
        </div>
        <div>
          <p className="text-xs text-(--muted-2)">Websites these answers also draw on</p>
          <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {ai.sources.map((s) => <li key={s.key} className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-(--fg-2)">{s.key}</span>
              <span className="inline-block h-1 w-12 shrink-0 overflow-hidden rounded-full bg-(--ink)/[0.06]" aria-hidden>
                <span className="block h-full rounded-full bg-(--fg-3)/50" style={{ width: `${(s.mentions / maxSource) * 100}%` }} /></span>
              <span className="w-12 shrink-0 text-right text-xs tabular-nums text-(--muted-2)">{compact(s.mentions)}</span>
            </li>)}
          </ul>
        </div>
      </div>}
    </section>

    <section className="card">
      <div className="flex flex-wrap items-center gap-2 px-5 pt-4 pb-3">
        <SegmentedButtons label="Filter answers" value={show} onChange={(v) => { setShow(v); table.reset() }}
          options={[{ value: "all", label: "All" }, { value: "source", label: "You're a source" }, { value: "named", label: "Named, not a source" }]} />
        <TableSearch label="Search questions" value={search} onChange={(v) => { setSearch(v); table.reset() }} />
        <span className="ml-auto text-xs tabular-nums text-(--muted-2)">{whole(rows.length)} of {whole(result.rows.length)} questions</span>
      </div>
      <TableRoot className="relative">
        <Table>
          <caption className="sr-only">Questions whose AI answers mention {input.target}</caption>
          <TableHead>
            <TableRow>
              <EditOnly><TableHeaderCell className="w-9 pr-0">
                <Checkbox className={tick} aria-label="Select all questions on this page" checked={allShown}
                  onCheckedChange={(on) => table.shown.forEach((row) => toggle(row.label, on === true))} />
              </TableHeaderCell></EditOnly>
              <SortHeader table={table} column="label" label="Question and answer" first="asc" className="w-[46%] min-w-72" />
              <SortHeader table={table} column="platform" label="Where" first="asc" />
              <SortHeader table={table} column="volume" label="AI volume" className="text-right" />
              <SortHeader table={table} column="cited" label="Your site" />
              <TableHeaderCell>Also cited</TableHeaderCell>
              <SortHeader table={table} column="observedAt" label="Last seen" className="text-right" />
            </TableRow>
          </TableHead>
          <TableBody>
            {table.shown.map((row) => <TableRow key={`${row.platform}|${row.label}`}>
              <EditOnly><TableCell className="w-9 pr-0 align-top"><Checkbox className={tick} aria-label={`Select ${row.label}`} checked={selected.has(row.label)} onCheckedChange={(on) => toggle(row.label, on === true)} /></TableCell></EditOnly>
              <TableCell className="max-w-0 min-w-72 align-top">
                <p className="text-(--fg)">{row.label}</p>
                {row.description && <p className="mt-0.5 line-clamp-2 text-xs text-(--muted-2)" title={row.description}>{row.description}</p>}
              </TableCell>
              <TableCell className="align-top whitespace-nowrap text-(--fg-3)">{platformName(row.platform)}</TableCell>
              <TableCell className="align-top text-right tabular-nums">{row.volume != null ? compact(row.volume) : dash}</TableCell>
              <TableCell className="align-top whitespace-nowrap">
                {row.cited
                  ? <a href={row.url ?? undefined} target="_blank" rel="noreferrer" className="text-xs text-(--good-text) hover:underline">Source</a>
                  : <span className="text-xs text-(--fg-3)">Named only</span>}
              </TableCell>
              <TableCell className="max-w-56 align-top"><span className="block truncate text-xs text-(--fg-3)" title={(row.sourceDomains ?? []).join(", ")}>
                {(row.sourceDomains ?? []).slice(0, 3).join(", ") || dash}</span></TableCell>
              <TableCell className="align-top text-right whitespace-nowrap text-xs tabular-nums text-(--muted-2)">{shortDate(row.observedAt) ?? dash}</TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
      </TableRoot>
      {table.shown.length === 0 && <p className="px-5 py-10 text-center text-sm text-(--muted-2)">
        {result.rows.length ? "No questions match these filters." : "DataForSEO found no AI answers mentioning this website in this market yet."}
      </p>}
      <Pager table={table} total={rows.length}>
        {chosen.length > 0 ? <>
          <span className="tabular-nums text-(--fg-2)">{chosen.length} selected</span>
          <EditOnly pages={["/research", "/ai-search"]}><button type="button" disabled={pending} onClick={() => send("tracker")} className={cx(quietButton, "text-(--accent) hover:text-(--accent)")}>Track in citation tracker</button></EditOnly>
          <EditOnly pages={["/research", "/content"]}><button type="button" disabled={pending} onClick={() => send("board")} className={quietButton}>Add to content board</button></EditOnly>
          <button type="button" onClick={() => setSelected(new Set())} className={quietButton}>Clear</button>
        </> : status ? <StatusMessage state={status} className="text-xs" /> : <span>
          Tick questions to follow them in the <Link href="/ai-search" className="text-(--accent) hover:underline">citation tracker</Link> or plan content for them.
        </span>}
      </Pager>
    </section>
    <p className="text-xs text-(--muted-2)">
      Mentions are not visits. They show how often AI answers name the site; Google Analytics or PostHog show who clicked through.
    </p>
  </div>
}
