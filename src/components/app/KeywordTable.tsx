import { Sparkline } from "./Sparkline"
import { SourceBadge } from "./SourceBadge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "@/components/Table"
import { cx } from "@/lib/utils"
import { useGrowingList } from "@/lib/useGrowingList"
import { formatters } from "@/lib/format"
import type { SourceId } from "@/lib/constants"

export type KeywordRow = {
  id: string
  keyword: string
  targetUrl: string | null
  volume: number | null
  difficulty: number | null
  intent: string | null
  history: { date: string; position: number }[]
  current: number | null
  change: number | null
  best: number | null
  source: SourceId
}

export function KeywordTable({ rows }: { rows: KeywordRow[] }) {
  const { rows: drawn, more, left } = useGrowingList(rows)
  return (
    <TableRoot>
      <Table>
        <TableHead>
          <TableRow>
            <TableHeaderCell className="w-[30%]">Keyword</TableHeaderCell>
            <TableHeaderCell className="text-right" title="Latest tracked position">
              Position
            </TableHeaderCell>
            <TableHeaderCell
              className="text-right"
              title="Places moved across the selected range. Up is better."
            >
              Change
            </TableHeaderCell>
            <TableHeaderCell className="text-right" title="Best position reached in range">
              Best
            </TableHeaderCell>
            <TableHeaderCell className="w-32" title="Position over time. The line rises as the ranking improves.">
              Trend <span className="font-normal text-(--fg-3)">(up = better)</span>
            </TableHeaderCell>
            <TableHeaderCell className="text-right">Volume</TableHeaderCell>
            <TableHeaderCell className="text-right">KD</TableHeaderCell>
            <TableHeaderCell>Source</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {drawn.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="max-w-0">
                <span
                  className="block truncate text-(--fg) dark:text-(--fg)"
                  title={r.keyword}
                >
                  {r.keyword}
                </span>
                {r.targetUrl && (
                  <span className="block truncate text-xs text-(--muted-2)">
                    {safePath(r.targetUrl)}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">
                {r.current == null ? "-" : r.current.toFixed(1)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                <PositionChange change={r.change} />
              </TableCell>
              <TableCell className="text-right tabular-nums text-(--muted-2)">
                {r.best == null ? "-" : r.best.toFixed(1)}
              </TableCell>
              <TableCell>
                {r.history.length > 1 && (
                  // Invert: a falling position number is an improving trend,
                  // so the sparkline should rise.
                  <Sparkline
                    values={r.history.map((h) => -h.position)}
                    color={
                      r.change != null && r.change < 0 ? "emerald" : "gray"
                    }
                    height={24}
                    width={110}
                  />
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums text-(--muted-2)">
                {r.volume == null ? "-" : formatters.compact(r.volume)}
              </TableCell>
              <TableCell className="text-right tabular-nums text-(--muted-2)">
                {r.difficulty ?? "-"}
              </TableCell>
              <TableCell>
                <SourceBadge sources={[r.source]} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {left && <div ref={more} className="h-24" aria-hidden />}
    </TableRoot>
  )
}

function PositionChange({ change }: { change: number | null }) {
  if (change == null || Math.abs(change) < 0.1) {
    return <span className="text-(--fg-3) dark:text-(--fg-3)">-</span>
  }
  // Position falling means climbing the results page.
  const improved = change < 0
  return (
    <span
      className={cx(
        "font-medium",
        improved
          ? "text-(--good-text) dark:text-(--good-text)"
          : "text-(--bad-text) dark:text-(--bad-text)",
      )}
    >
      {improved ? "▲" : "▼"} {Math.abs(change).toFixed(1)}
    </span>
  )
}

function safePath(url: string) {
  try {
    return new URL(url).pathname
  } catch {
    return url
  }
}
