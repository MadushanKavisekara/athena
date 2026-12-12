import Link from "@/lib/router/link"
import { RiArrowRightSLine, RiInformationLine, type RemixiconComponentType } from "@remixicon/react"
import { DeltaPill } from "./DeltaPill"
import { Sparkline } from "./Sparkline"
import { cx } from "@/lib/utils"
import { describeChange, formatters } from "@/lib/format"
import type { SourceId } from "@/lib/constants"
import type { PaletteKey } from "@/lib/chartTheme"
import { SourceBadge } from "./SourceBadge"

/** A number format by name, so plain data can choose it (see `formatters`). */
export type ValueFormat = "number" | "compact" | "percent" | "position"

export type KpiCardProps = {
  label: string
  value: string
  current: number
  previous: number
  lowerIsBetter?: boolean
  help?: string
  /** Rank positions change by places, not by percent. */
  changeMode?: "percent" | "absolute"
  changeFormat?: (n: number) => string
  /**
   * How to write the previous figure in the footer ("2,104 in the previous
   * period"). Without it the footer shows only the note and sources.
   */
  format?: ValueFormat
  /** The comparison window for that footer, e.g. "the previous 28 days". */
  comparedWith?: string
  sources?: SourceId[]
  hasOverride?: boolean
  sparkline?: number[]
  color?: PaletteKey
  /** A small picture in the top corner that says what the number is about. */
  icon?: RemixiconComponentType
  href?: string
  note?: string
  /** Days in the range with no data, shown so gaps aren't read as zeroes. */
  missing?: number
  comparisonMissing?: number
}

export function KpiCard({
  label,
  value,
  current,
  previous,
  lowerIsBetter,
  help,
  changeMode = "percent",
  changeFormat,
  format,
  comparedWith,
  sources,
  hasOverride,
  sparkline,
  color = "blue",
  icon,
  href,
  note,
  missing,
  comparisonMissing,
}: KpiCardProps) {
  const change = missing || comparisonMissing
    ? null
    : describeChange(current, previous, {
        lowerIsBetter,
        mode: changeMode,
        format: changeFormat,
      })
  const hasSpark = Boolean(sparkline && sparkline.length > 1)

  return (
    <KpiShell
      href={href}
      icon={icon}
      flush={hasSpark}
      footer={
        <KpiFooter
          sources={sources}
          hasOverride={hasOverride}
          note={note}
          href={href}
          comparedWith={comparedWith}
          previous={
            format && !comparisonMissing && !(current === 0 && previous === 0)
              ? formatters[format](previous)
              : undefined
          }
        />
      }
    >
      <Label label={label} help={help} />
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-2xl font-medium leading-7 tabular-nums tracking-[-0.01em] text-(--fg)">
          {value}
        </span>
        {change ? (
          // Nothing in either period: the number says it all.
          current === 0 && previous === 0 ? null : <DeltaPill change={change} />
        ) : (
          <GapMarker current={current} missing={missing} comparisonMissing={comparisonMissing} />
        )}
      </div>
      {hasSpark && (
        <Sparkline
          // A ranking improves as its number falls, so draw it rising.
          values={lowerIsBetter ? sparkline!.map((v) => -v) : sparkline!}
          color={color}
          height={64}
          smooth={7}
          endDot
          className="-mx-3.5 mt-1.5 w-auto!"
        />
      )}
    </KpiShell>
  )
}

/** A KPI card for a figure with no comparison. Keeps the row's rhythm. */
export function StatCard({
  label,
  value,
  note,
  help,
  icon,
  href,
  sources,
  hasOverride,
}: {
  label: string
  value: string
  note?: string
  /** Explanation shown on hover, for detail that would crowd the card. */
  help?: string
  icon?: RemixiconComponentType
  sources?: SourceId[]
  hasOverride?: boolean
  href?: string
}) {
  return (
    <KpiShell
      href={href}
      icon={icon}
      footer={<KpiFooter sources={sources} hasOverride={hasOverride} note={note} href={href} />}
    >
      <Label label={label} help={help} />
      <p className="mt-1.5 text-2xl font-medium leading-7 tabular-nums tracking-[-0.01em] text-(--fg)">
        {value}
      </p>
    </KpiShell>
  )
}

/**
 * The two layers of a number card. The figure sits on the inner panel; where
 * it came from and any note sit on the shell underneath. A sparkline runs to
 * the panel's edges (`flush`), so the panel drops its bottom padding.
 */
function KpiShell({
  href,
  icon: Icon,
  flush,
  footer,
  children,
}: {
  href?: string
  icon?: RemixiconComponentType
  flush?: boolean
  footer: React.ReactNode
  children: React.ReactNode
}) {
  const body = (
    <div className="group shell flex h-full flex-col">
      <div
        className={cx(
          "panel relative flex flex-1 flex-col overflow-hidden px-3.5 pt-3.5",
          flush ? "pb-0" : "pb-3.5",
          href && "transition-colors group-hover:bg-panel-hover",
        )}
      >
        {Icon && (
          <span className="absolute top-3.5 right-3.5 grid size-8 place-items-center rounded-[9px] bg-(--raised) text-(--accent) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_9%,transparent)]">
            <Icon className="size-4" aria-hidden />
          </span>
        )}
        <div className={cx("flex flex-1 flex-col", Icon && "[&>*:first-child]:pr-10")}>{children}</div>
      </div>
      {footer}
    </div>
  )

  return href ? (
    <Link href={href} className="block h-full rounded-2xl">
      {body}
    </Link>
  ) : (
    body
  )
}

function Label({ label, help }: { label: string; help?: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <p className="text-[13px] leading-4 text-(--muted)">{label}</p>
      {help && (
        <span title={help} className="cursor-help">
          <RiInformationLine className="size-3.5 text-(--dim)" aria-hidden />
        </span>
      )}
    </div>
  )
}

/**
 * The line on the shell under the panel: the previous figure (or a note that
 * says more, such as a snapshot date), where the number came from, and an
 * arrow when the card opens a page.
 */
function KpiFooter({
  sources,
  hasOverride,
  note,
  previous,
  href,
  comparedWith = "the previous period",
}: {
  sources?: SourceId[]
  hasOverride?: boolean
  note?: string
  previous?: string
  href?: string
  comparedWith?: string
}) {
  const hasSources = Boolean(sources?.length || hasOverride)
  // An empty strip, not nothing: every card in a row keeps the same panel
  // height whether or not it has a line underneath.
  if (!hasSources && !note && !previous && !href) return <div className="h-[34px]" aria-hidden />
  return (
    <div className="flex items-center gap-1.5 px-3 pt-2.5 pb-2 text-[13px] leading-4 text-(--muted)">
      <span className="min-w-0 flex-1 truncate">
        {note ? (
          note
        ) : previous ? (
          <>
            <span className="font-medium tabular-nums text-(--fg)">{previous}</span> in {comparedWith}
          </>
        ) : null}
      </span>
      {hasSources && <SourceBadge sources={sources ?? []} hasOverride={hasOverride} className="shrink-0" />}
      {href && (
        <RiArrowRightSLine
          className="size-4 shrink-0 text-(--dim) transition-colors group-hover:text-(--fg)"
          aria-hidden
        />
      )}
    </div>
  )
}

/**
 * Days without data withhold the change. Say so in two words beside the
 * number, with the detail on hover, rather than a sentence under every card.
 */
function GapMarker({
  current,
  missing = 0,
  comparisonMissing = 0,
}: {
  current: number
  missing?: number
  comparisonMissing?: number
}) {
  if (!missing && !comparisonMissing) return null
  const label = missing ? (current ? "Partial data" : "No data") : "No comparison"
  const detail = [
    missing ? `${missing} day${missing === 1 ? "" : "s"} in this range have no data.` : "",
    comparisonMissing
      ? `${comparisonMissing} day${comparisonMissing === 1 ? "" : "s"} in the comparison range have no data.`
      : "",
    "The change is hidden until both ranges are complete.",
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <span
      title={detail}
      className="inline-flex min-h-[22px] cursor-help items-center gap-1.5 text-[11px] font-medium leading-[14px] text-(--muted-2)"
    >
      <span className="size-1.5 shrink-0 rounded-full bg-(--warn)/70" aria-hidden />
      {label}
    </span>
  )
}
