
import { useMemo, useState } from "react"
import Link from "@/lib/router/link"
import { RiBookmarkFill } from "@remixicon/react"
import { Table, TableBody, TableCell, TableHead, TableRoot, TableRow } from "@/components/Table"
import { MARKETS, money, RESEARCH_KINDS, type ExplorerKind, type ResearchInput } from "@/lib/dataforseo/types"
import { cx, focusRing } from "@/lib/utils"
import { researchPath } from "@/lib/researchNavigation"
import { EmptyState } from "../Panel"
import { whole } from "./format"
import { dash, Pager, SegmentedButtons, SortHeader, TableSearch, useReportTable } from "./shared"

export type SavedRun = {
  id: string; input: ResearchInput; status: string; savedName: string | null
  createdAt: string; costMicros: number | null; reservedMicros: number; rowCount: number | null
}

const TOOLS: Record<ExplorerKind, string> = { keywords: "Keywords", competitors: "Competitors", backlinks: "Backlinks", serp: "SERP", ai_visibility: "AI visibility" }
const STATUS: Record<string, string> = { running: "In progress", unknown: "Charge unknown", error: "Failed" }

const market = (input: ResearchInput) => input.kind === "backlinks" ? "Global"
  : `${MARKETS.find((m) => m.code === input.locationCode)?.name ?? input.locationCode}${input.kind === "serp" ? ` · ${input.device === "mobile" ? "Mobile" : "Desktop"}` : ""}`

function value(run: SavedRun, key: string) {
  switch (key) {
    case "name": return (run.savedName ?? run.input.target).toLowerCase()
    case "tool": return TOOLS[run.input.kind as ExplorerKind]
    case "market": return market(run.input)
    case "rows": return run.rowCount
    case "cost": return run.costMicros ?? run.reservedMicros
    default: return run.createdAt
  }
}

export function SavedResearch({ runs }: { runs: SavedRun[] }) {
  const [tool, setTool] = useState<"all" | ResearchInput["kind"]>("all")
  const [search, setSearch] = useState("")
  const rows = useMemo(() => runs.filter((run) => (tool === "all" || run.input.kind === tool) &&
    `${run.savedName ?? ""} ${run.input.target}`.toLowerCase().includes(search.toLowerCase())), [runs, tool, search])
  const table = useReportTable(rows, value, { sort: "date", direction: "desc" })
  if (!runs.length) return <section className="card"><EmptyState title="Nothing saved yet"
    description="Every search you run in a research tool is saved here. Opening one again costs nothing."
    action={<Link href="/research/keywords" className={cx("text-xs text-(--accent) hover:underline", focusRing)}>Open Keyword Explorer</Link>} /></section>

  return <section className="card">
    <div className="flex flex-wrap items-center gap-2 px-5 pt-4 pb-3">
      <SegmentedButtons label="Filter by tool" value={tool} onChange={(v) => { setTool(v); table.reset() }}
        options={[{ value: "all", label: "All" }, ...Object.entries(TOOLS).map(([value, label]) => ({ value: value as ResearchInput["kind"], label }))]} />
      <TableSearch label="Search saved research" value={search} onChange={(v) => { setSearch(v); table.reset() }} />
      <span className="ml-auto text-xs tabular-nums text-(--muted-2)">{whole(runs.length)} saved</span>
    </div>
    <TableRoot className="relative">
      <Table>
        <caption className="sr-only">Saved research collections</caption>
        <TableHead>
          <TableRow>
            <SortHeader table={table} column="name" label="Name" first="asc" className="w-[36%] min-w-56" />
            <SortHeader table={table} column="tool" label="Tool" first="asc" />
            <SortHeader table={table} column="market" label="Market" first="asc" />
            <SortHeader table={table} column="rows" label="Rows" className="text-right" />
            <SortHeader table={table} column="date" label="Date" className="text-right" />
            <SortHeader table={table} column="cost" label="Cost" className="text-right" />
          </TableRow>
        </TableHead>
        <TableBody>
          {table.shown.map((run) => <TableRow key={run.id}>
            <TableCell className="max-w-0 min-w-56">
              <Link href={`${researchPath(run.input.kind)}?run=${run.id}`} className={cx("flex min-w-0 items-center gap-2 text-(--fg) hover:underline", focusRing)}>
                <span className="truncate">{run.savedName ?? run.input.target}</span>
                {run.savedName && <RiBookmarkFill className="size-3.5 shrink-0 text-(--accent)" aria-label="Saved view" />}
              </Link>
              {run.savedName && <p className="truncate text-xs text-(--muted-2)">{run.input.target}</p>}
            </TableCell>
            <TableCell className="text-(--fg-3)">{TOOLS[run.input.kind as ExplorerKind]}</TableCell>
            <TableCell className="text-(--fg-3)">{market(run.input)}</TableCell>
            <TableCell className="text-right tabular-nums text-(--fg-3)">{STATUS[run.status] ? <span className="text-(--warn-text)">{STATUS[run.status]}</span> : run.rowCount != null ? whole(run.rowCount) : dash}</TableCell>
            <TableCell className="whitespace-nowrap text-right tabular-nums text-(--fg-3)">{new Date(run.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</TableCell>
            <TableCell className="whitespace-nowrap text-right tabular-nums text-(--fg-3)" title={RESEARCH_KINDS[run.input.kind]}>
              {run.costMicros === null ? `${money(run.reservedMicros)} held` : money(run.costMicros)}
            </TableCell>
          </TableRow>)}
        </TableBody>
      </Table>
    </TableRoot>
    {table.shown.length === 0 && <p className="px-5 py-10 text-center text-sm text-(--muted-2)">No saved research matches.</p>}
    <Pager table={table} total={rows.length} />
  </section>
}
