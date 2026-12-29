
import { EditOnly } from "@/components/app/Access"
import { useCallback, useMemo, useState } from "react"
import Link from "@/lib/router/link"
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRoot, TableRow } from "@/components/Table"
import type { ResearchRow } from "@/lib/dataforseo/types"
import { cx } from "@/lib/utils"
import { CompetitorMap } from "./charts"
import { compact, exploreHref, whole } from "./format"
import { dash, ExportButton, Pager, quietButton, ReportTitle, SaveViewButton, SortHeader, TableSearch, useReportTable, type ReportProps } from "./shared"

const value = (row: ResearchRow, key: string) => row[key as keyof ResearchRow] as string | number | null | undefined
const bare = (domain: string) => domain.toLowerCase().replace(/^www\./, "")

export function SiteIcon({ domain, you }: { domain: string; you?: boolean }) {
  return <span aria-hidden className={cx("mr-2 inline-flex size-[18px] shrink-0 items-center justify-center rounded text-[10px] font-semibold",
    you ? "bg-blue-500 text-(--on-accent)" : "bg-(--raised) text-(--fg-2)")}>{bare(domain)[0]?.toUpperCase()}</span>
}

export function CompetitorReport({ workspaceId, run, meta, refresh }: ReportProps) {
  const { input, result, savedView } = run
  const [search, setSearch] = useState(savedView?.search ?? "")
  const isYou = useCallback((row: ResearchRow) => bare(row.label) === bare(input.target), [input.target])
  const me = result.rows.find(isYou)
  // Your own row shares every keyword with itself, so it sits above the table instead of in it.
  const rows = useMemo(() => result.rows.filter((row) => !isYou(row) && row.label.toLowerCase().includes(search.toLowerCase())), [result.rows, search, isYou])
  const table = useReportTable(rows, value, { sort: savedView?.sort ?? "intersections", direction: savedView?.direction ?? "desc" })
  const rivals = result.rows.filter((row) => !isYou(row))
  const maxShared = Math.max(1, ...rivals.map((r) => r.intersections ?? 0))
  const hasDetail = result.rows.some((r) => r.keywords != null)

  return <div className="space-y-3">
    <ReportTitle title={input.target} meta={meta}>
      <EditOnly><SaveViewButton workspaceId={workspaceId} id={run.id} savedName={run.savedName} view={{ search, sort: table.sort, direction: table.direction, pageUrl: "" }} /></EditOnly>
      <ExportButton filename={`competitors-${input.target.replace(/[^a-z0-9]+/gi, "-")}.csv`} context={[`Competitors of ${input.target}`, meta]}
        headers={["Domain", "Shared keywords", "Their keywords", "Avg. position", "Top 10", "Est. traffic"]}
        rows={() => table.sorted.map((r) => [r.label, r.intersections, r.keywords, r.avgPosition, r.top10, r.estimatedTraffic])} />
      {refresh}
    </ReportTitle>

    <section className="card">
      {rivals.length > 1 && <div className="px-5 pt-4 pb-2">
        <CompetitorMap points={rivals.map((r) => ({ label: r.label, x: r.intersections ?? 0, y: r.estimatedTraffic ?? null, size: r.keywords ?? r.intersections ?? null }))}
          you={me ? { label: me.label, traffic: me.estimatedTraffic ?? null } : undefined} />
      </div>}
      <div className="flex flex-wrap items-center gap-2 px-5 py-3">
        <TableSearch label="Search domains" value={search} onChange={(v) => { setSearch(v); table.reset() }} />
        <span className="ml-auto text-xs tabular-nums text-(--muted-2)">{whole(rows.length)} of {whole(rivals.length)} competitors</span>
      </div>
      <TableRoot className="relative">
        <Table>
          <caption className="sr-only">Sites competing with {input.target}</caption>
          <TableHead>
            <TableRow>
              <SortHeader table={table} column="label" label="Domain" first="asc" className="w-[28%] min-w-48" />
              <SortHeader table={table} column="intersections" label="Shared keywords" className="text-right" />
              {hasDetail && <SortHeader table={table} column="keywords" label="Their keywords" className="text-right" />}
              {hasDetail && <SortHeader table={table} column="avgPosition" label="Avg. position" first="asc" className="text-right" />}
              {hasDetail && <SortHeader table={table} column="top10" label="Top 10" className="text-right" />}
              <SortHeader table={table} column="estimatedTraffic" label="Est. traffic" className="text-right" />
              <TableHeaderCell><span className="sr-only">Actions</span></TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {[...(me && table.page === 0 ? [me] : []), ...table.shown].map((row) => {
              const you = row === me
              return <TableRow key={row.label} className={cx(you && "bg-blue-500/[0.05]")}>
                <TableCell className="max-w-0 min-w-48"><div className="flex min-w-0 items-center">
                  <SiteIcon domain={row.label} you={you} />
                  <a href={row.url ?? undefined} target="_blank" rel="noreferrer" className="truncate text-(--fg) hover:underline">{row.label}</a>
                  {you && <span className="ml-2 text-[11px] text-(--accent)">You</span>}
                </div></TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums">
                  {you ? dash : row.intersections != null ? <span className="inline-flex items-center gap-2">{whole(row.intersections)}
                    <span className="inline-block h-1 w-16 overflow-hidden rounded-full bg-(--ink)/[0.06]" aria-hidden>
                      <span className="block h-full rounded-full bg-blue-500/70" style={{ width: `${(row.intersections / maxShared) * 100}%` }} />
                    </span>
                  </span> : dash}
                </TableCell>
                {hasDetail && <TableCell className="text-right tabular-nums text-(--fg-3)">{row.keywords != null ? whole(row.keywords) : dash}</TableCell>}
                {hasDetail && <TableCell className="text-right tabular-nums text-(--fg-3)">{row.avgPosition != null ? row.avgPosition.toFixed(1) : dash}</TableCell>}
                {hasDetail && <TableCell className="text-right tabular-nums text-(--fg-3)">{row.top10 != null ? whole(row.top10) : dash}</TableCell>}
                <TableCell className="text-right tabular-nums">{row.estimatedTraffic != null ? compact(row.estimatedTraffic) : dash}</TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  <Link href={exploreHref(input, "keywords", row.label)} className={quietButton}>Keywords</Link>
                  <Link href={exploreHref(input, "backlinks", row.label)} className={quietButton}>Backlinks</Link>
                </TableCell>
              </TableRow>
            })}
          </TableBody>
        </Table>
      </TableRoot>
      {table.shown.length === 0 && <p className="px-5 py-10 text-center text-sm text-(--muted-2)">
        {result.rows.length ? "No domains match your search." : "No competing domains were found for this target and market."}
      </p>}
      <Pager table={table} total={rows.length} />
    </section>
  </div>
}
