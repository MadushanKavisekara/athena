import { RiArrowDownLine, RiArrowUpLine, RiSubtractLine } from "@remixicon/react"
import { cx } from "@/lib/utils"
import type { ChangeDisplay } from "@/lib/format"

export function DeltaPill({
  change,
  className,
}: {
  change: ChangeDisplay
  className?: string
}) {
  const Icon =
    change.direction === "up"
      ? RiArrowUpLine
      : change.direction === "down"
        ? RiArrowDownLine
        : RiSubtractLine
  // The arrow already says which way; a sign as well reads as "+↑8.4%".
  const text = change.direction === "flat" ? change.text : change.text.replace(/^[+−-]/, "")

  return (
    <span
      title={change.title}
      className={cx(
        "inline-flex h-[18px] items-center gap-[3px] rounded-full px-[7px] text-xs font-medium leading-none tabular-nums",
        change.isGood === null &&
          "bg-(--ink)/[0.05] text-(--muted) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_9%,transparent)]",
        change.isGood === true &&
          "bg-(--good)/10 text-(--good-text) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--good)_22%,transparent)]",
        change.isGood === false &&
          "bg-(--bad)/10 text-(--bad-text) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--bad)_22%,transparent)]",
        className,
      )}
    >
      {change.direction !== "flat" && <Icon className="size-3 shrink-0" aria-hidden />}
      {text}
    </span>
  )
}
