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
import { ShareBar } from "./ShareBar"
import { displayPath, formatters } from "@/lib/format"

export type DimensionTableRow = {
  key: string
  clicks: number
  impressions: number
  ctr: number
  position: number
  clicksChange?: number
  positionChange?: number | null
}

export function DimensionTable({
  rows,
  label,
  showChange = true,
  linkify = false,
  limit = 25,
}: {
  rows: DimensionTableRow[]
  label: string
  showChange?: boolean
  /** Pages are URLs; render the path and link out to the live page. */
  linkify?: boolean
  limit?: number
}) {
  const shown = rows.slice(0, limit)
  const maxClicks = Math.max(1, ...shown.map((r) => r.clicks))

  return (
    <TableRoot>
      <Table>
        <TableHead>
          <TableRow>
            <TableHeaderCell className="w-[45%]">{label}</TableHeaderCell>
            <TableHeaderCell className="text-right">Clicks</TableHeaderCell>
            {showChange && (
              <TableHeaderCell className="text-right">Change</TableHeaderCell>
            )}
            <TableHeaderCell className="text-right">Impr.</TableHeaderCell>
            <TableHeaderCell className="text-right">CTR</TableHeaderCell>
            <TableHeaderCell className="text-right">Pos.</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {shown.map((r) => (
            <TableRow key={r.key}>
              <TableCell className="max-w-0">
                <span
                  className="block truncate leading-5 text-(--fg) dark:text-(--fg)"
                  title={r.key}
                >
                  {linkify ? displayPath(r.key) : r.key}
                </span>
                <ShareBar value={r.clicks} max={maxClicks} className="mt-1" />
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatters.number(r.clicks)}
              </TableCell>
              {showChange && (
                <TableCell className="text-right tabular-nums">
                  <ChangeCell value={r.clicksChange} />
                </TableCell>
              )}
              <TableCell className="text-right tabular-nums text-(--muted-2)">
                {formatters.compact(r.impressions)}
              </TableCell>
              <TableCell className="text-right tabular-nums text-(--muted-2)">
                {formatters.percent(r.ctr, 1)}
              </TableCell>
              <TableCell className="text-right tabular-nums text-(--muted-2)">
                {formatters.position(r.position)}
                {r.positionChange != null && Math.abs(r.positionChange) >= 0.1 && (
                  <span
                    className={cx(
                      "ml-1 text-xs",
                      // Position falling means moving up the page.
                      r.positionChange < 0
                        ? "text-(--good-text) dark:text-(--good-text)"
                        : "text-(--bad-text) dark:text-(--bad-text)",
                    )}
                  >
                    {r.positionChange < 0 ? "▲" : "▼"}
                    {Math.abs(r.positionChange).toFixed(1)}
                  </span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableRoot>
  )
}

function ChangeCell({ value }: { value?: number }) {
  if (value === undefined || value === 0) {
    return <span className="text-(--fg-3) dark:text-(--fg-3)">-</span>
  }
  return (
    <span
      className={cx(
        "font-medium",
        value > 0
          ? "text-(--good-text) dark:text-(--good-text)"
          : "text-(--bad-text) dark:text-(--bad-text)",
      )}
    >
      {value > 0 ? "+" : ""}
      {formatters.number(value)}
    </span>
  )
}
