import { EditOnly } from "@/components/app/Access"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "@/components/Table"
import { Panel, EmptyState } from "./Panel"
import { KpiCard, StatCard } from "./KpiCard"
import { TimeSeriesChart } from "./TimeSeriesChart"
import {
  BingAiImportDialog,
  BingAiImportPicker,
  DeleteBingAiImportButton,
} from "./BingAiControls"
import { displayPath, formatters } from "@/lib/format"
import type { BingAiView } from "@/db/bingAi"
import { ShareBar } from "./ShareBar"

const MODE_LABEL: Record<string, string> = {
  page: "pages view",
  query: "grounding queries view",
  daily: "over time view",
}

const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })

const periodLabel = (p: { periodFrom: string; periodTo: string }) =>
  `${shortDate(p.periodFrom)} to ${shortDate(p.periodTo)}`

export function BingAiPanel({
  workspaceId,
  view,
  defaultFrom,
  defaultTo,
}: {
  workspaceId: string
  view: BingAiView | null
  defaultFrom: string
  defaultTo: string
}) {
  const upload = (
    <EditOnly><BingAiImportDialog workspaceId={workspaceId} defaultFrom={defaultFrom} defaultTo={defaultTo} /></EditOnly>
  )

  if (!view) {
    return (
      <Panel
        className="mt-4"
        title="Copilot and Bing AI citations"
        actions={upload}
      >
        <EmptyState
          title="Upload your first Bing file"
          description="In Bing Webmaster Tools, open AI Performance, pick a date range, then Export as CSV and upload it here."
        />
      </Panel>
    )
  }

  const { selected, previous } = view
  const maxPage = Math.max(1, ...view.pages.map((p) => p.citations))
  const maxQuery = Math.max(1, ...view.queries.map((q) => q.citations))

  return (
    <Panel
      className="mt-4"
      title="Copilot and Bing AI citations"
      description={`${periodLabel(selected)} · from the ${MODE_LABEL[selected.mode] ?? "export"}`}
      actions={
        <>
          {view.imports.length > 1 && (
            <BingAiImportPicker
              active={selected.id}
              options={view.imports.map((i) => ({
                id: i.id,
                label: `${periodLabel(i)} (${i.mode === "query" ? "queries" : i.mode === "page" ? "pages" : "over time"})`,
              }))}
            />
          )}
          {upload}
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {previous ? (
          <KpiCard
            label="Citations"
            value={formatters.number(view.total)}
            current={view.total}
            previous={previous.total}
            note={`Compared with ${periodLabel(previous.period)}`}
            color="violet"
          />
        ) : (
          <StatCard label="Citations" value={formatters.number(view.total)} help="Upload next month's file to see the change." />
        )}
        <StatCard label="Pages cited" value={formatters.number(view.pages.length)} />
        <StatCard label="Grounding queries" value={formatters.number(view.queries.length)} help="The searches Copilot ran to find sources, not what people typed." />
      </div>

      {view.daily.length > 1 && (
        <div className="mt-4">
          <TimeSeriesChart
            data={view.daily}
            series={[{ key: "citations", label: "Citations", color: "violet" }]}
            format="compact"
            height={220}
          />
        </div>
      )}

      {(view.pages.length > 0 || view.queries.length > 0) && (
        <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
          {view.pages.length > 0 && (
            <CitationTable
              label="Most cited pages"
              rows={view.pages.slice(0, 15).map((p) => ({ key: p.key, shown: displayPath(p.key), citations: p.citations }))}
              max={maxPage}
            />
          )}
          {view.queries.length > 0 && (
            <CitationTable
              label="Top grounding queries"
              rows={view.queries.slice(0, 15).map((q) => ({ key: q.key, shown: q.key, citations: q.citations, extra: q.intent }))}
              max={maxQuery}
            />
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-(--muted-2)">
        <span>
          Bing shows a sample of citation activity, so totals can differ between its views.
          File: {selected.filename}
        </span>
        <EditOnly><DeleteBingAiImportButton workspaceId={workspaceId} importId={selected.id} /></EditOnly>
      </div>
    </Panel>
  )
}

function CitationTable({
  label,
  rows,
  max,
}: {
  label: string
  rows: { key: string; shown: string; citations: number; extra?: string | null }[]
  max: number
}) {
  return (
    <TableRoot>
      <Table>
        <TableHead>
          <TableRow>
            <TableHeaderCell className="w-[75%]">{label}</TableHeaderCell>
            <TableHeaderCell className="text-right">Citations</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key}>
              <TableCell className="max-w-0">
                <span className="block truncate leading-5 text-(--fg)" title={r.key}>
                  {r.shown}
                  {r.extra && <span className="ml-2 text-xs text-(--muted-2)">{r.extra}</span>}
                </span>
                <ShareBar value={r.citations} max={max} tone="ai" className="mt-1" />
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatters.number(r.citations)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableRoot>
  )
}
