import { SOURCES, type SourceId } from "@/lib/constants"
import { cx } from "@/lib/utils"
import { tagSizeClasses } from "./tagStyle"

/** Each source keeps its own dot colour; the pill itself stays neutral. */
const DOT: Record<string, string> = {
  gsc: "bg-(--accent)",
  ga4: "bg-(--chart-6)",
  bing: "bg-(--chart-3)",
  csv: "bg-(--good)",
  manual: "bg-(--muted-2)",
}

/**
 * Every number in this app carries where it came from. With API data and
 * hand-entered data sitting side by side, provenance is not a nice-to-have.
 * It is the difference between a chart you can defend and one you can't.
 */
export function SourceBadge({
  sources,
  hasOverride,
  className,
}: {
  sources: SourceId[]
  hasOverride?: boolean
  className?: string
}) {
  if (sources.length === 0) return null
  return (
    <span className={cx("inline-flex flex-wrap items-center gap-1", className)}>
      {sources.map((s) => (
        <span
          key={s}
          title={SOURCES[s]?.label ?? s}
          className={cx(tagSizeClasses, "gap-1.5 bg-(--ink)/[0.06] text-(--fg-3)")}
        >
          <span className={cx("size-1.5 rounded-full", DOT[s] ?? DOT.manual)} aria-hidden />
          {SOURCES[s]?.short ?? s}
        </span>
      ))}
      {hasOverride && (
        <span
          title="A manual entry is overriding synced data for at least one day in this range."
          className={cx(tagSizeClasses, "gap-1.5 bg-(--bad)/10 text-(--bad-text)")}
        >
          Overridden
        </span>
      )}
    </span>
  )
}
