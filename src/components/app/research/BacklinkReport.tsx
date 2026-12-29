
import { EditOnly } from "@/components/app/Access"
import { useCallback, useMemo, useState } from "react"
import { Table, TableBody, TableCell, TableHead, TableRoot, TableRow } from "@/components/Table"
import type { ResearchRow } from "@/lib/dataforseo/types"
import { cx } from "@/lib/utils"
import { BarList, MonthBars } from "./charts"
import { SiteIcon } from "./CompetitorReport"
import { pathOf, shortDate, whole } from "./format"
import { dash, ExportButton, ExternalLink, Pager, ReportTitle, SaveViewButton, SegmentedButtons, SortHeader, TableSearch, useReportTable, type ReportProps } from "./shared"

/** DataForSEO ranks sites 0 to 1000. Shown out of 100, labelled as its own score. */
const strength = (row: ResearchRow) => row.domainRank != null ? Math.round(row.domainRank / 10) : null
const DAY = 86_400_000
const parse = (value: string | null | undefined) => {
  if (!value) return null
  const time = Date.parse(value.replace(" ", "T").replace(" +00:00", "Z"))
  return Number.isNaN(time) ? null : time
}

const SHOW = [
  { value: "all", label: "All" },
  { value: "new", label: "New" },
  { value: "follow", label: "Follow" },
  { value: "nofollow", label: "Nofollow" },
] as const
type Show = (typeof SHOW)[number]["value"]

function value(row: ResearchRow, key: string) {
  if (key === "strength") return strength(row)
  if (key === "firstSeen") return parse(row.firstSeen)
  return row[key as keyof ResearchRow] as string | number | null | undefined
}

function anchorLabel(row: ResearchRow) {
  if (row.linkType === "image") return "Image link"
  return row.anchor?.trim() || "No anchor text"
}

function Anchor({ row }: { row: ResearchRow }) {
  const anchor = row.linkType === "image" ? `${row.anchor?.trim() || "Image"} (image)` : row.anchor?.trim()
  if (!anchor && !row.textBefore && !row.textAfter) return dash
  return <p className="line-clamp-2 max-w-80 whitespace-normal text-[13px] leading-5 text-(--muted-2)">
    {row.textBefore && <>{row.textBefore.slice(-60)} </>}<span className="text-(--fg)">{anchor || "No anchor text"}</span>{row.textAfter && <> {row.textAfter.slice(0, 60)}</>}
  </p>
}

function Pill({ tone, children }: { tone?: "good" | "accent"; children: React.ReactNode }) {
  return <span className={cx("inline-flex h-5 items-center whitespace-nowrap rounded-full border px-2 text-[11px]",
    tone === "good" ? "border-(--good)/30 bg-(--good)/[0.06] text-(--good-text)" : tone === "accent" ? "border-blue-500/30 bg-blue-500/[0.06] text-(--accent)" : "border-(--ink)/[0.08] text-(--fg-3)")}>{children}</span>
}

function count<T>(rows: T[], key: (row: T) => string | null) {
  const map = new Map<string, number>()
  for (const row of rows) {
    const k = key(row)
    if (k) map.set(k, (map.get(k) ?? 0) + 1)
  }
  return [...map].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 5)
}

export function BacklinkReport({ workspaceId, run, meta, refresh, collectedAt }: ReportProps & { collectedAt: string }) {
  const { input, result, savedView } = run
  const perSite = input.mode === "one_per_domain"
  const [search, setSearch] = useState(savedView?.search ?? "")
  const [show, setShow] = useState<Show>((SHOW.find((s) => s.value === savedView?.filters?.show)?.value) ?? "all")
  const collected = Date.parse(collectedAt)
  const isNew = useCallback((row: ResearchRow) => {
    const first = parse(row.firstSeen)
    return first !== null ? collected - first <= 30 * DAY : row.isNew === true
  }, [collected])

  const rows = useMemo(() => result.rows.filter((row) =>
    (show === "all" || (show === "new" ? isNew(row) : show === "follow" ? row.dofollow === true : row.dofollow === false)) &&
    `${row.label} ${row.title ?? ""} ${row.anchor ?? ""} ${row.sourceUrl ?? ""} ${row.url ?? ""}`.toLowerCase().includes(search.toLowerCase())
  ), [result.rows, show, search, isNew])
  const table = useReportTable(rows, value, { sort: savedView?.sort ?? "strength", direction: savedView?.direction ?? "desc" })

  const all = result.rows
  const follow = all.filter((r) => r.dofollow === true).length
  const nofollow = all.filter((r) => r.dofollow === false).length
  const fresh = all.filter(isNew).length
  const ranks = all.map(strength).filter((v): v is number => v !== null)
  const sites = new Set(all.map((r) => r.label)).size
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(collected)
    d.setUTCDate(1)
    d.setUTCMonth(d.getUTCMonth() - 11 + i)
    return { key: `${d.getUTCFullYear()}-${d.getUTCMonth()}`, label: d.toLocaleDateString("en-GB", { month: "narrow", timeZone: "UTC" }),
      title: d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) }
  })
  const firstSeen = all.map((r) => parse(r.firstSeen)).filter((v): v is number => v !== null)
  const byMonth = months.map((m) => ({ ...m, value: firstSeen.filter((t) => { const d = new Date(t); return `${d.getUTCFullYear()}-${d.getUTCMonth()}` === m.key }).length }))
  const linkWord = perSite ? "sites" : "links"

  return <div className="space-y-3">
    <ReportTitle title={input.target} meta={meta}>
      <EditOnly><SaveViewButton workspaceId={workspaceId} id={run.id} savedName={run.savedName} view={{ search, sort: table.sort, direction: table.direction, pageUrl: "", filters: { show } }} /></EditOnly>
      <ExportButton filename={`backlinks-${input.target.replace(/[^a-z0-9]+/gi, "-")}.csv`} context={[`Backlinks to ${input.target}`, meta]}
        headers={["Linking site", "Strength (DataForSEO, of 100)", "Linking page title", "Linking page", "Anchor", "Points to", "Follow", "Link type", "First seen", "Last seen"]}
        rows={() => table.sorted.map((r) => [r.label, strength(r), r.title, r.sourceUrl, r.anchor, r.url, r.dofollow, r.linkType, r.firstSeen, r.observedAt])} />
      {refresh}
    </ReportTitle>

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div className="card px-4 py-3.5"><p className="text-[13px] text-(--muted)">{perSite ? "Linking sites" : "Backlinks"}</p>
        <p className="mt-1 text-2xl font-medium tabular-nums tracking-[-0.01em]">{result.total != null ? whole(result.total) : whole(all.length)}</p>
        <p className="mt-1 text-[11px] text-(--muted-2)">{whole(perSite ? all.length : sites)} {perSite ? "collected" : "sites collected"}</p></div>
      <div className="card px-4 py-3.5"><p className="text-[13px] text-(--muted)">Follow links</p>
        <p className="mt-1 text-2xl font-medium tabular-nums tracking-[-0.01em]">{follow + nofollow ? `${Math.round(follow / (follow + nofollow) * 100)}%` : "-"}</p>
        {follow + nofollow > 0 && <div className="mt-2 flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
          <span className="bg-(--good)" style={{ width: `${follow / (follow + nofollow) * 100}%` }} /><span className="flex-1 bg-(--line-strong)" />
        </div>}
        <p className="mt-1 flex justify-between text-[11px] tabular-nums text-(--muted-2)"><span>Follow {whole(follow)}</span><span>Nofollow {whole(nofollow)}</span></p></div>
      <div className="card px-4 py-3.5"><p className="text-[13px] text-(--muted)">New in 30 days</p>
        <p className="mt-1 text-2xl font-medium tabular-nums tracking-[-0.01em]">{whole(fresh)}</p>
        <p className="mt-1 text-[11px] text-(--muted-2)">first seen in the 30 days before this search</p></div>
      <div className="card px-4 py-3.5"><p className="text-[13px] text-(--muted)" title="DataForSEO's rank of each linking site, shown out of 100">Avg. strength</p>
        <p className="mt-1 text-2xl font-medium tabular-nums tracking-[-0.01em]">{ranks.length ? Math.round(ranks.reduce((a, b) => a + b, 0) / ranks.length) : "-"}</p>
        <p className="mt-1 text-[11px] text-(--muted-2)">DataForSEO score, out of 100</p></div>
    </div>

    <div className="grid gap-3 lg:grid-cols-3">
      <section className="shell flex flex-col"><h2 className="flex justify-between gap-2 px-3 pt-2.5 pb-3 text-sm font-medium">New {linkWord}<span className="text-xs font-normal text-(--muted-2)">by month first seen</span></h2>
        <div className="panel flex-1 p-4">
        {firstSeen.length ? <MonthBars months={byMonth} /> : <p className="py-6 text-center text-xs text-(--muted-2)">Refresh to see when links were first seen.</p>}</div></section>
      <section className="shell flex flex-col"><h2 className="flex justify-between gap-2 px-3 pt-2.5 pb-3 text-sm font-medium">Top anchors<span className="text-xs font-normal text-(--muted-2)">{linkWord}</span></h2>
        <div className="panel flex-1 p-4">
        <BarList rows={count(all, anchorLabel)} empty="No anchors in this collection." /></div></section>
      <section className="shell flex flex-col"><h2 className="flex justify-between gap-2 px-3 pt-2.5 pb-3 text-sm font-medium">Most linked pages<span className="text-xs font-normal text-(--muted-2)">{linkWord}</span></h2>
        <div className="panel flex-1 p-4">
        <BarList rows={count(all, (r) => r.url ? pathOf(r.url) : null)} empty="No linked pages in this collection." /></div></section>
    </div>

    <section className="card">
      <div className="flex flex-wrap items-center gap-2 px-5 pt-4 pb-3">
        <h2 className="mr-auto text-sm font-medium">{perSite ? "Linking sites" : "Backlinks"}</h2>
        <SegmentedButtons label="Show links" options={[...SHOW]} value={show} onChange={(v) => { setShow(v); table.reset() }} />
        <TableSearch label="Search links" value={search} onChange={(v) => { setSearch(v); table.reset() }} />
      </div>
      <TableRoot className="relative">
        <Table>
          <caption className="sr-only">Links pointing to {input.target}</caption>
          <TableHead>
            <TableRow>
              <SortHeader table={table} column="label" label="Site" first="asc" className="min-w-44" />
              <SortHeader table={table} column="strength" label="Strength" />
              <SortHeader table={table} column="title" label="Linking page" first="asc" className="min-w-56" />
              <SortHeader table={table} column="anchor" label="Anchor" first="asc" className="min-w-56" />
              <SortHeader table={table} column="url" label="Points to" first="asc" />
              <SortHeader table={table} column="dofollow" label="Link" />
              <SortHeader table={table} column="firstSeen" label="First seen" className="text-right" />
            </TableRow>
          </TableHead>
          <TableBody>
            {table.shown.map((row, i) => {
              const score = strength(row)
              return <TableRow key={`${row.sourceUrl}-${row.url}-${i}`}>
                <TableCell><div className="flex items-center"><SiteIcon domain={row.label} /><span className="max-w-48 truncate text-(--fg)" title={row.label}>{row.label}</span></div></TableCell>
                <TableCell className="tabular-nums">{score !== null ? <span className="inline-flex items-center gap-2">{score}
                  <span className="inline-block h-1 w-11 overflow-hidden rounded-full bg-(--ink)/[0.06]" aria-hidden><span className="block h-full rounded-full bg-blue-500/70" style={{ width: `${score}%` }} /></span>
                </span> : dash}</TableCell>
                <TableCell className="max-w-0 min-w-56">
                  {row.title && <p className="truncate text-(--fg)" title={row.title}>{row.title}</p>}
                  <ExternalLink href={row.sourceUrl} className="text-xs">{row.sourceUrl ? pathOf(row.sourceUrl) : undefined}</ExternalLink>
                </TableCell>
                <TableCell className="min-w-56"><Anchor row={row} /></TableCell>
                <TableCell className="max-w-0 min-w-32"><ExternalLink href={row.url} className="text-xs">{row.url ? pathOf(row.url) : undefined}</ExternalLink></TableCell>
                <TableCell><div className="flex flex-wrap gap-1">
                  {row.dofollow != null && <Pill tone={row.dofollow ? "good" : undefined}>{row.dofollow ? "Follow" : "Nofollow"}</Pill>}
                  {isNew(row) && <Pill tone="accent">New</Pill>}
                  {row.linkType && !["anchor", "image"].includes(row.linkType) && <Pill>{row.linkType[0].toUpperCase() + row.linkType.slice(1)}</Pill>}
                </div></TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums text-(--fg-3)">{shortDate(row.firstSeen) ?? dash}</TableCell>
              </TableRow>
            })}
          </TableBody>
        </Table>
      </TableRoot>
      {table.shown.length === 0 && <p className="px-5 py-10 text-center text-sm text-(--muted-2)">
        {result.rows.length ? "No links match these filters." : "No live links were found for this target."}
      </p>}
      <Pager table={table} total={rows.length} />
    </section>
  </div>
}
