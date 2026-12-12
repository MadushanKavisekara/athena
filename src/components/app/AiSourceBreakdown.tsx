import { AI_SOURCES } from "@/lib/constants"
import { graphSeriesColor } from "@/lib/chartTheme"
import { formatters } from "@/lib/format"
import { cx } from "@/lib/utils"

type Row = {
  aiSource: string
  sessions: number
  engaged: number
  conversions: number
}

const NAME = Object.fromEntries(AI_SOURCES.map((s) => [s.id, s.name]))

export function AiSourceBreakdown({
  rows,
  headlineSessions,
}: {
  rows: Row[]
  headlineSessions?: number
}) {
  const total = rows.reduce((a, r) => a + r.sessions, 0)
  const difference = headlineSessions === undefined ? 0 : headlineSessions - total
  if (total === 0) {
    return (
      <p className="text-sm text-(--muted-2) dark:text-(--fg-3)">
        {headlineSessions
          ? `${formatters.number(headlineSessions)} AI sessions in the headline have no assistant-level attribution.`
          : "No AI referrals recorded in this range."}
      </p>
    )
  }
  const max = Math.max(...rows.map((r) => r.sessions))

  return (
    <div>
      {difference !== 0 && (
        <p
          className="mb-3 inline-flex cursor-help items-center gap-1.5 text-[11px] font-medium text-(--muted-2)"
          title={`${Math.abs(difference).toLocaleString()} session${Math.abs(difference) === 1 ? "" : "s"} ${
            difference > 0
              ? "in the headline are not allocated to an assistant"
              : "appear in the assistant breakdown but not the headline"
          }. The split below uses identified assistant referrals only.`}
        >
          <span className="size-1.5 shrink-0 rounded-full bg-(--warn)/70" aria-hidden />
          {Math.abs(difference).toLocaleString()} {difference > 0 ? "unattributed" : "extra"}
        </p>
      )}
      <ul className="space-y-2.5">
        {rows.map((r, index) => {
          const color = graphSeriesColor(index)
          return (
            <li key={r.aiSource}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="flex items-center gap-2 text-sm text-(--fg-2) dark:text-(--fg-2)">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  {NAME[r.aiSource] ?? r.aiSource}
                </span>
                <span className="flex items-baseline gap-2">
                  <span className="text-sm font-medium tabular-nums text-(--fg) dark:text-(--fg)">
                    {formatters.number(r.sessions)}
                  </span>
                  <span className="w-11 text-right text-xs tabular-nums text-(--muted-2)">
                    {((r.sessions / total) * 100).toFixed(1)}%
                  </span>
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-(--raised) dark:bg-(--raised)">
                <div
                  className={cx("h-full rounded-full")}
                  style={{
                    width: `${(r.sessions / max) * 100}%`,
                    backgroundColor: color,
                  }}
                />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
