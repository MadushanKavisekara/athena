import { cx } from "@/lib/utils"

const TONES = {
  accent: "bg-blue-500/70",
  ai: "bg-(--chart-2)/70",
  good: "bg-(--good)/70",
  bad: "bg-(--bad)/70",
}

/**
 * A thin bar under a row's label, showing its share of the largest row. Sits
 * below the text rather than behind it, so long labels never run past a
 * highlight and the row doesn't read as selected.
 */
export function ShareBar({
  value,
  max,
  tone = "accent",
  className,
}: {
  value: number
  max: number
  tone?: keyof typeof TONES
  className?: string
}) {
  const width = max > 0 ? Math.max(0, Math.min(1, value / max)) * 100 : 0
  return (
    // An empty track under a zero row reads as an underline, so it shows only with a bar.
    <div className={cx("h-0.5 w-full overflow-hidden rounded-full", width > 0 && "bg-(--ink)/[0.05]", className)} aria-hidden>
      <div className={cx("h-full rounded-full", TONES[tone])} style={{ width: `${width}%` }} />
    </div>
  )
}
