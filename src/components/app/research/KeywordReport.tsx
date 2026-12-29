
import { EditOnly } from "@/components/app/Access"
import { useMemo, useState, useTransition } from "react"
import Link from "@/lib/router/link"
import { RiCloseLine } from "@remixicon/react"
import { Checkbox } from "@/components/Checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "@/components/Table"
import { addResearchIdeas, addResearchKeywords } from "@/actions/research"
import type { ResearchRow, SearchIntent } from "@/lib/dataforseo/types"
import { cx, focusRing } from "@/lib/utils"
import { PerformanceMenu } from "../PerformanceMenu"
import { Sparkline } from "../Sparkline"
import { StatusMessage, type Status } from "../StatusMessage"
import { PositionBar } from "./charts"
import { compact, exploreHref, INTENT_LABELS, pathOf, whole } from "./format"
import { dash, ExportButton, Pager, quietButton, ReportTitle, SaveViewButton, SortHeader, Stat, TableSearch, useReportTable, type ReportProps } from "./shared"

const INTENT_STYLE: Record<SearchIntent, string> = {
  informational: "bg-(--accent)/15 text-(--accent)",
  commercial: "bg-(--chart-2)/15 text-(--chart-2-text)",
  transactional: "bg-(--good)/15 text-(--good-text)",
  navigational: "bg-(--warn)/15 text-(--warn-text)",
}

export function IntentBadge({ intent }: { intent: SearchIntent | null | undefined }) {
  if (!intent) return null
  return <span title={INTENT_LABELS[intent]} className={cx("ml-1.5 inline-flex size-4 shrink-0 items-center justify-center rounded text-[10px] font-semibold", INTENT_STYLE[intent])}>
    {intent[0].toUpperCase()}<span className="sr-only"> {INTENT_LABELS[intent]}</span>
  </span>
}

/** Ahrefs-style difficulty: the score with a dot from green (easy) to red. */
export function Difficulty({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return dash
  const [tone, word] = value < 30 ? ["bg-(--good)", "Easy"] : value < 50 ? ["bg-(--warn)", "Medium"] : value < 70 ? ["bg-(--chart-6)", "Hard"] : ["bg-(--bad)", "Very hard"]
  return <span className="inline-flex items-center gap-1.5 tabular-nums" title={word}>{value}<span className={cx("size-2 rounded-full", tone)} aria-hidden /><span className="sr-only">{word}</span></span>
}

const POSITIONS = [
  { value: "all", label: "Any", test: () => true },
  { value: "top3", label: "Top 3", test: (p: number) => p <= 3 },
  { value: "top10", label: "Top 10", test: (p: number) => p <= 10 },
  { value: "11-20", label: "11–20", test: (p: number) => p > 10 && p <= 20 },
  { value: "21-100", label: "21–100", test: (p: number) => p > 20 },
]
const DIFFICULTY = [
  { value: "all", label: "Any", test: () => true },
  { value: "easy", label: "Easy (0–29)", test: (d: number) => d < 30 },
  { value: "medium", label: "Medium (30–49)", test: (d: number) => d >= 30 && d < 50 },
  { value: "hard", label: "Hard (50–69)", test: (d: number) => d >= 50 && d < 70 },
  { value: "very-hard", label: "Very hard (70+)", test: (d: number) => d >= 70 },
]

function Change({ row }: { row: ResearchRow }) {
  if (row.isNew) return <span className="ml-1.5 text-[10px] text-(--accent)">new</span>
  const change = row.positionChange
  if (!change) return null
  return <span className={cx("ml-1.5 text-[11px]", change > 0 ? "text-(--good-text)" : "text-(--bad-text)")} title={change > 0 ? `Up ${change} places` : `Down ${-change} places`}>
    {change > 0 ? "▲" : "▼"}{Math.abs(change)}
  </span>
}

// The default ring nearly vanishes on a card, so table tick boxes get a lighter one.
const tick = "dark:ring-(--dim)"

const value = (row: ResearchRow, key: string) => row[key as keyof ResearchRow] as string | number | null | undefined

export function KeywordReport({ workspaceId, run, meta, refresh }: ReportProps) {
  const { input, result, savedView } = run
  const [search, setSearch] = useState(savedView?.search ?? "")
  const [position, setPosition] = useState(savedView?.filters?.position ?? "all")
  const [intent, setIntent] = useState(savedView?.filters?.intent ?? "all")
  const [difficulty, setDifficulty] = useState(savedView?.filters?.difficulty ?? "all")
  const [pageUrl, setPageUrl] = useState(savedView?.pageUrl ?? "")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [status, setStatus] = useState<Status>(null)
  const [pending, startTransition] = useTransition()

  const rows = useMemo(() => result.rows.filter((row) => {
    const p = POSITIONS.find((o) => o.value === position)!, d = DIFFICULTY.find((o) => o.value === difficulty)!
    return (!pageUrl || row.url === pageUrl) &&
      (position === "all" || (row.position != null && p.test(row.position))) &&
      (difficulty === "all" || (row.difficulty != null && d.test(row.difficulty))) &&
      (intent === "all" || row.intent === intent) &&
      `${row.label} ${row.url ?? ""}`.toLowerCase().includes(search.toLowerCase())
  }), [result.rows, pageUrl, position, difficulty, intent, search])
  const table = useReportTable(rows, value, { sort: savedView?.sort ?? "estimatedTraffic", direction: savedView?.direction ?? "desc" })
  const hasTraffic = result.rows.some((r) => r.estimatedTraffic != null)
  const hasTrend = result.rows.some((r) => r.trend?.length)
  const summary = result.keywords
  const top3 = summary?.buckets ? summary.buckets.p1 + summary.buckets.p2_3 : result.rows.filter((r) => r.position != null && r.position <= 3).length
  const chosen = result.rows.filter((r) => selected.has(r.label))
  const allShown = table.shown.length > 0 && table.shown.every((r) => selected.has(r.label))

  const toggle = (label: string, on: boolean) => setSelected((previous) => {
    const next = new Set(previous)
    if (on) next.add(label)
    else next.delete(label)
    return next
  })
  const send = (kind: "keywords" | "board") => startTransition(async () => {
    setStatus(kind === "keywords"
      ? await addResearchKeywords(workspaceId, chosen.map((r) => ({ keyword: r.label, volume: r.volume, difficulty: r.difficulty, intent: r.intent, url: r.url })))
      : await addResearchIdeas(workspaceId, chosen.map((r) => ({ title: r.label, keyword: r.label, url: r.url }))))
    setSelected(new Set())
  })
  const filtersChanged = (fn: () => void) => { fn(); table.reset() }

  return <div className="space-y-3">
    <ReportTitle title={input.target} meta={meta}>
      <EditOnly><SaveViewButton workspaceId={workspaceId} id={run.id} savedName={run.savedName}
        view={{ search, sort: table.sort, direction: table.direction, pageUrl, filters: { position, intent, difficulty } }} /></EditOnly>
      <ExportButton filename={`keywords-${input.target.replace(/[^a-z0-9]+/gi, "-")}.csv`} context={[`Keywords for ${input.target}`, meta]}
        headers={["Keyword", "Intent", "Position", "Change", "Est. traffic", "Volume", "Difficulty", "CPC (USD)", "Page"]}
        rows={() => table.sorted.map((r) => [r.label, r.intent, r.position, r.positionChange, r.estimatedTraffic, r.volume, r.difficulty, r.cpc, r.url])} />
      {refresh}
    </ReportTitle>

    <section className="card">
      <div className="flex flex-wrap items-end gap-x-9 gap-y-4 px-5 pt-4 pb-4">
        <Stat label="Keywords" value={summary?.keywords != null || result.total != null ? whole(summary?.keywords ?? result.total!) : "-"}>
          {(summary?.up || summary?.down) ? <p className="mt-0.5 text-[11px] tabular-nums text-(--muted-2)">
            <span className="text-(--good-text)">▲{whole(summary.up ?? 0)}</span> <span className="text-(--bad-text)">▼{whole(summary.down ?? 0)}</span> moved
          </p> : null}
        </Stat>
        {summary?.traffic != null && <Stat label="Est. traffic" value={compact(summary.traffic)} />}
        <Stat label="Top 3" value={whole(top3)} />
        {summary?.buckets && <div className="min-w-0 flex-[1_1_280px] sm:max-w-md"><p className="mb-2 text-xs text-(--muted-2)">Positions</p><PositionBar buckets={summary.buckets} /></div>}
      </div>

      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <TableSearch label="Search keywords" value={search} onChange={(v) => filtersChanged(() => setSearch(v))} />
        <PerformanceMenu label="Position" value={position} options={POSITIONS} onChange={(v) => filtersChanged(() => setPosition(v))} />
        <PerformanceMenu label="Difficulty" value={difficulty} options={DIFFICULTY} onChange={(v) => filtersChanged(() => setDifficulty(v))} />
        <PerformanceMenu label="Intent" value={intent} options={[{ value: "all", label: "Any" }, ...Object.entries(INTENT_LABELS).map(([v, l]) => ({ value: v, label: l }))]}
          onChange={(v) => filtersChanged(() => setIntent(v))} />
        {pageUrl && <button type="button" onClick={() => filtersChanged(() => setPageUrl(""))} aria-label="Remove page filter"
          className={cx("flex h-6 max-w-64 items-center gap-1.5 rounded border border-(--ink)/[0.08] px-2 text-[11px] text-(--fg-3)", focusRing)}>
          <span className="truncate">Page: {pathOf(pageUrl)}</span><RiCloseLine className="size-3" aria-hidden />
        </button>}
        <span className="ml-auto text-xs tabular-nums text-(--muted-2)">{whole(rows.length)} of {whole(result.rows.length)}</span>
      </div>

      <TableRoot className="relative">
        <Table>
          <caption className="sr-only">Keywords {input.target} ranks for</caption>
          <TableHead>
            <TableRow>
              <EditOnly><TableHeaderCell className="w-9 pr-0">
                <Checkbox className={tick} aria-label="Select all keywords on this page" checked={allShown}
                  onCheckedChange={(on) => table.shown.forEach((r) => toggle(r.label, on === true))} />
              </TableHeaderCell></EditOnly>
              <SortHeader table={table} column="label" label="Keyword" first="asc" className="w-[32%] min-w-56" />
              <SortHeader table={table} column="position" label="Position" first="asc" className="text-right" />
              {hasTraffic && <SortHeader table={table} column="estimatedTraffic" label="Traffic" className="text-right" />}
              <SortHeader table={table} column="volume" label="Volume" className="text-right" />
              <SortHeader table={table} column="difficulty" label="KD" />
              <SortHeader table={table} column="cpc" label="CPC" className="text-right" />
              {hasTrend && <TableHeaderCell>Trend</TableHeaderCell>}
              <SortHeader table={table} column="url" label="Page" first="asc" />
              <TableHeaderCell><span className="sr-only">Actions</span></TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {table.shown.map((row) => <TableRow key={`${row.label}-${row.url}`}>
              <EditOnly><TableCell className="w-9 pr-0"><Checkbox className={tick} aria-label={`Select ${row.label}`} checked={selected.has(row.label)} onCheckedChange={(on) => toggle(row.label, on === true)} /></TableCell></EditOnly>
              <TableCell className="max-w-0 min-w-56"><div className="flex min-w-0 items-center"><span className="truncate text-(--fg)" title={row.label}>{row.label}</span><IntentBadge intent={row.intent} /></div></TableCell>
              <TableCell className="whitespace-nowrap text-right tabular-nums">{row.position ?? dash}<Change row={row} /></TableCell>
              {hasTraffic && <TableCell className="text-right tabular-nums">{row.estimatedTraffic != null ? whole(row.estimatedTraffic) : dash}</TableCell>}
              <TableCell className="text-right tabular-nums text-(--fg-3)">{row.volume != null ? whole(row.volume) : dash}</TableCell>
              <TableCell><Difficulty value={row.difficulty} /></TableCell>
              <TableCell className="text-right tabular-nums text-(--fg-3)">{row.cpc != null ? `$${row.cpc.toFixed(2)}` : dash}</TableCell>
              {hasTrend && <TableCell className="w-20">{row.trend && row.trend.length > 1 ? <Sparkline values={row.trend} width={64} height={20} className="!w-16" /> : dash}</TableCell>}
              <TableCell className="max-w-0 min-w-36">
                {row.url ? <button type="button" title={`Show only keywords for ${row.url}`} onClick={() => filtersChanged(() => setPageUrl(row.url!))}
                  className={cx("block max-w-full truncate text-left text-xs text-(--muted-2) hover:text-(--fg)", focusRing)}>{pathOf(row.url)}</button> : dash}
              </TableCell>
              <TableCell className="text-right"><Link href={exploreHref(input, "serp", row.label)} className={quietButton} title="Open SERP Explorer for this keyword">SERP</Link></TableCell>
            </TableRow>)}
          </TableBody>
        </Table>
      </TableRoot>
      {table.shown.length === 0 && <p className="px-5 py-10 text-center text-sm text-(--muted-2)">
        {result.rows.length ? "No keywords match these filters." : "No ranking keywords were found for this target and market."}
      </p>}
      <Pager table={table} total={rows.length}>
        {chosen.length > 0 ? <>
          <span className="tabular-nums text-(--fg-2)">{chosen.length} selected</span>
          <EditOnly pages={["/research", "/keywords"]}><button type="button" disabled={pending} onClick={() => send("keywords")} className={cx(quietButton, "text-(--accent) hover:text-(--accent)")}>Add to Keywords</button></EditOnly>
          <EditOnly pages={["/research", "/content"]}><button type="button" disabled={pending} onClick={() => send("board")} className={quietButton}>Add to content board</button></EditOnly>
          <button type="button" onClick={() => setSelected(new Set())} className={quietButton}>Clear</button>
        </> : status ? <StatusMessage state={status} className="text-xs" /> : <span>Tick keywords to add them to Keywords or the content board.</span>}
      </Pager>
    </section>
    {!hasTraffic && result.rows.length > 0 && <p className="text-xs text-(--muted-2)">This collection was saved before traffic, intent and trends were kept. Refresh it to see them.</p>}
  </div>
}

