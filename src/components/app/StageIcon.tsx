import type { ContentStatus } from "@/lib/constants"
import { cx } from "@/lib/utils"

/** How far along each stage is, drawn as a filling circle in the column header. */
const STAGE_ICON: Record<ContentStatus, { fill: number; color: string }> = {
  planned: { fill: 0, color: "text-(--fg-3)" },
  research: { fill: 0.25, color: "text-(--chart-2)" },
  writing: { fill: 0.5, color: "text-(--accent)" },
  review: { fill: 0.75, color: "text-(--chart-3)" },
  published: { fill: 1, color: "text-(--chart-5)" },
}

export function StageIcon({ status, className }: { status: ContentStatus; className?: string }) {
  const { fill, color } = STAGE_ICON[status]
  if (fill === 1) {
    return (
      <svg viewBox="0 0 16 16" className={cx("size-3.5 shrink-0", color, className)} aria-hidden>
        <circle cx="8" cy="8" r="7" fill="currentColor" />
        <path
          d="M5 8.2 7 10.2 11 6"
          fill="none"
          stroke="var(--panel)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  // A pie slice that starts at twelve o'clock and sweeps clockwise.
  const angle = fill * 2 * Math.PI
  const x = 8 + 4 * Math.sin(angle)
  const y = 8 - 4 * Math.cos(angle)
  const large = fill > 0.5 ? 1 : 0
  return (
    <svg viewBox="0 0 16 16" className={cx("size-3.5 shrink-0", color, className)} aria-hidden>
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      {fill === 0.5 ? (
        <path d="M8 4 A4 4 0 0 1 8 12 Z" fill="currentColor" />
      ) : fill > 0 ? (
        <path d={`M8 8 L8 4 A4 4 0 ${large} 1 ${x} ${y} Z`} fill="currentColor" />
      ) : null}
    </svg>
  )
}
