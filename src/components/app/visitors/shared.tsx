import * as React from "react"
import { RiArrowRightSLine } from "@remixicon/react"
import Link from "@/lib/router/link"
import { cx, focusRing } from "@/lib/utils"
import { formatters } from "@/lib/format"
import { EmptyState, Panel } from "@/components/app/Panel"
import { ShareBar } from "@/components/app/ShareBar"
import { flag, type Visit } from "@/lib/visitors/types"

/** Shown when a website has no PostHog connection, or PostHog didn't answer. */
export function VisitorsUnavailable({ error }: { error?: string }) {
  return (
    <Panel>
      <EmptyState
        title={error ? "Couldn't load this from PostHog" : "See who visits, what they book and how they got there"}
        description={error ?? "Connect the PostHog project this website sends its visits to. It takes about a minute."}
        action={
          <Link href="/settings/integrations?source=posthog" className={cx("rounded-md text-sm font-medium text-(--accent) hover:underline", focusRing)}>
            {error ? "Check the connection" : "Connect PostHog"}
          </Link>
        }
      />
    </Panel>
  )
}

/** Shown on a page that needs one more choice in the PostHog settings. */
export function NeedsSetup({ title, description }: { title: string; description: string }) {
  return (
    <Panel>
      <EmptyState
        title={title}
        description={description}
        action={
          <Link href="/settings/integrations?source=posthog" className={cx("rounded-md text-sm font-medium text-(--accent) hover:underline", focusRing)}>
            Choose what to count
          </Link>
        }
      />
    </Panel>
  )
}

export function dateTime(at: number, timezone: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(at)
}

/** "9 Jan" from an ISO day. */
export function dayName(day: string) {
  return day ? new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${day}T00:00:00Z`)) : "Not given"
}

export function duration(seconds: number) {
  if (seconds < 60) return `${Math.round(seconds)}s`
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes}m ${Math.round(seconds % 60)}s` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

export const money = (value: number, currency: string) => `${currency} ${formatters.number(value)}`

export function Place({ visit }: { visit: Visit | null }) {
  if (!visit?.country) return <>Unknown</>
  return <>{flag(visit.countryCode)} {visit.country}</>
}

/** Rows with a thin bar, for "how many of each". */
export function BarRows({ rows, empty, limit = 8 }: {
  rows: { label: string; value: number; prefix?: string; note?: string }[]
  empty: string
  limit?: number
}) {
  const shown = rows.filter((row) => row.value > 0).slice(0, limit)
  const max = Math.max(1, ...shown.map((row) => row.value))
  if (!shown.length) return <p className="py-2 text-sm text-(--muted-2)">{empty}</p>
  return (
    <ul className="space-y-3">
      {shown.map((row) => (
        <li key={row.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-(--fg-2)" title={row.label}>{row.prefix ? `${row.prefix} ` : ""}{row.label}</span>
            <span className="flex shrink-0 items-baseline gap-2">
              <span className="font-medium tabular-nums text-(--fg)">{formatters.number(row.value)}</span>
              {row.note && <span className="w-11 text-right text-xs tabular-nums text-(--muted-2)">{row.note}</span>}
            </span>
          </div>
          <ShareBar value={row.value} max={max} className="mt-1.5 h-1" />
        </li>
      ))}
    </ul>
  )
}

/** Counts how many rows share each label, most first. */
export function countBy<T>(rows: T[], label: (row: T) => string) {
  const counts = new Map<string, number>()
  for (const row of rows) counts.set(label(row), (counts.get(label(row)) ?? 0) + 1)
  return [...counts].map(([name, value]) => ({ label: name, value })).sort((a, b) => b.value - a.value)
}

export const share = (part: number, whole: number) => (whole > 0 ? formatters.percent(part / whole, part > 0 && part / whole < 0.1 ? 1 : 0) : "0%")

/** The pages of a visit in order, with the page where they clicked marked. */
export function VisitPath({ visit, limit = 8 }: { visit: Visit; limit?: number }) {
  const steps = visit.pages.filter((page, i) => page.path !== visit.pages[i - 1]?.path)
  // The page they were on when they clicked: the last one opened before it.
  const clickedOn = visit.click ? steps.findLastIndex((step) => step.at <= visit.click!.at) : -1
  const from = Math.max(0, Math.min(steps.length - limit, clickedOn < 0 ? 0 : clickedOn - 3))
  const shown = steps.slice(from, from + limit)
  return (
    <ol className="flex min-w-0 flex-wrap items-center gap-1">
      {from > 0 && <li className="text-xs text-(--dim)">{from} earlier</li>}
      {shown.map((step, i) => (
        <li key={`${step.at}-${step.path}`} className="flex min-w-0 items-center gap-1">
          {(i > 0 || from > 0) && <RiArrowRightSLine className="size-3.5 shrink-0 text-(--dim)" aria-hidden />}
          <span
            className={cx(
              "max-w-56 truncate rounded-md px-2 py-0.5 text-xs",
              from + i === clickedOn ? "bg-(--accent)/[0.12] font-medium text-(--accent)" : "bg-(--raised) text-(--fg-2)",
            )}
            title={from + i === clickedOn ? `${step.path}: they clicked here` : step.path}
          >
            {step.path}
          </span>
        </li>
      ))}
      {from + shown.length < steps.length && <li className="text-xs text-(--dim)">{steps.length - from - shown.length} more</li>}
    </ol>
  )
}

/** The small switch in a card's header. */
export function CardTabs<T extends string>({ label, value, onChange, options }: {
  label: string
  value: T
  onChange: (value: T) => void
  options: { id: T; label: string }[]
}) {
  return (
    <div role="tablist" aria-label={label} className="flex max-w-full overflow-x-auto rounded-[9px] bg-(--sunken) p-[3px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_6%,transparent)] [scrollbar-width:none]">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="tab"
          aria-selected={option.id === value}
          onClick={() => onChange(option.id)}
          className={cx("shrink-0 rounded-[7px] px-2.5 py-1 text-[12.5px]", option.id === value ? "selected text-(--fg)" : "text-(--muted) hover:text-(--fg)", focusRing)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export const rowLink = cx("rounded text-[13px] font-medium text-(--accent) hover:underline", focusRing)
