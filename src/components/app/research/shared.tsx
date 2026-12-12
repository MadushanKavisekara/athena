
import { useActionState, useMemo, useState } from "react"
import { RiBookmarkLine, RiDownloadLine, RiSearchLine } from "@remixicon/react"
import { Button } from "@/components/Button"
import { TableHeaderCell } from "@/components/Table"
import { bookmarkResearch } from "@/actions/dataforseo"
import { safeWebUrl, type ResearchView } from "@/lib/dataforseo/types"
import { cx, focusRing } from "@/lib/utils"
import { selectedSurface } from "../selected"
import { downloadCsv } from "../PerformanceTable"
import { StatusMessage } from "../StatusMessage"
import { bareUrl, whole } from "./format"

/** The grey text buttons used for Export, Refresh and row actions. */
export const quietButton = cx(
  "inline-flex h-[30px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs text-(--muted-2) hover:bg-(--ink)/[0.04] hover:text-(--fg-2) disabled:pointer-events-none disabled:opacity-50",
  focusRing,
)

export const dash = <span className="text-(--dim)">-</span>

export function ExternalLink({ href, children, className }: { href: string | null | undefined; children?: React.ReactNode; className?: string }) {
  const safe = href ? safeWebUrl(href) : null
  if (!safe) return children ? <span className={className}>{children}</span> : dash
  return <a href={safe} target="_blank" rel="noreferrer" title={safe}
    className={cx("block max-w-full truncate text-(--muted-2) hover:text-(--accent)", focusRing, className)}>{children ?? bareUrl(safe)}</a>
}

type SortValue = string | number | boolean | null | undefined

/** Sorting and paging for a saved table. Blanks always sort last. */
export function useReportTable<T>(rows: T[], value: (row: T, key: string) => SortValue, initial: { sort: string; direction: "asc" | "desc" }, pageSize = 50) {
  const [sort, setSort] = useState(initial.sort)
  const [direction, setDirection] = useState(initial.direction)
  const [page, setPage] = useState(0)
  const sorted = useMemo(() => [...rows].sort((a, b) => {
    const left = value(a, sort), right = value(b, sort)
    if (left === null || left === undefined) return right === null || right === undefined ? 0 : 1
    if (right === null || right === undefined) return -1
    const order = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right))
    return direction === "asc" ? order : -order
  }), [rows, sort, direction, value])
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const current = Math.min(page, pages - 1)
  return {
    sort, direction, sorted, page: current, pages, pageSize,
    shown: sorted.slice(current * pageSize, (current + 1) * pageSize),
    setPage, reset: () => setPage(0),
    toggle(key: string, firstDirection: "asc" | "desc" = "desc") {
      setDirection(sort === key ? (direction === "asc" ? "desc" : "asc") : firstDirection)
      setSort(key)
      setPage(0)
    },
  }
}

/** A column heading that sorts its column. */
export function SortHeader({ table, column, label, first = "desc", className }: {
  table: { sort: string; direction: "asc" | "desc"; toggle: (key: string, first?: "asc" | "desc") => void }
  column: string; label: string; first?: "asc" | "desc"; className?: string
}) {
  const active = table.sort === column
  return <TableHeaderCell className={className} aria-sort={active ? (table.direction === "asc" ? "ascending" : "descending") : "none"}>
    <button type="button" onClick={() => table.toggle(column, first)} className={cx("rounded text-xs", active && "text-(--fg-2)", focusRing)}>
      {label}{active ? (table.direction === "asc" ? " ↑" : " ↓") : ""}
    </button>
  </TableHeaderCell>
}

export function Pager({ table, total, children }: { table: { page: number; pages: number; pageSize: number; setPage: (n: number) => void }; total: number; children?: React.ReactNode }) {
  const from = total ? table.page * table.pageSize + 1 : 0
  const to = Math.min(total, (table.page + 1) * table.pageSize)
  return <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--line) px-5 py-3 text-xs text-(--muted-2)">
    <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
    <div className="flex items-center gap-2">
      <span className="tabular-nums">{from}–{to} of {whole(total)}</span>
      {table.pages > 1 && <>
        <Button variant="secondary" disabled={table.page === 0} onClick={() => table.setPage(table.page - 1)}>Previous</Button>
        <Button variant="secondary" disabled={table.page + 1 >= table.pages} onClick={() => table.setPage(table.page + 1)}>Next</Button>
      </>}
    </div>
  </div>
}

export function TableSearch({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return <label className="flex h-[30px] min-w-0 items-center gap-2 rounded-md border border-(--ink)/[0.08] bg-surface px-2 text-(--muted-2) sm:w-52">
    <RiSearchLine className="size-3.5 shrink-0" aria-hidden />
    <input aria-label={label} placeholder="Search" value={value} onChange={(e) => onChange(e.target.value)}
      className="h-full w-full min-w-0 !border-0 bg-transparent text-xs text-(--fg-2) !shadow-none outline-none placeholder:text-(--muted-2)" />
  </label>
}

/** A row of small toggle buttons, such as All, New, Follow and Nofollow. */
export function SegmentedButtons<T extends string>({ options, value, onChange, label }: {
  options: { value: T; label: string }[]; value: T; onChange: (value: T) => void; label: string
}) {
  return <div role="radiogroup" aria-label={label} className="inline-flex h-[30px] max-w-full items-center gap-0.5 overflow-x-auto rounded-md bg-surface p-0.5 shadow-[0_0_0_1px_color-mix(in_srgb,var(--ink)_6%,transparent)] [scrollbar-width:none]">
    {options.map((option) => <button key={option.value} type="button" role="radio" aria-checked={value === option.value} onClick={() => onChange(option.value)}
      className={cx("flex h-full shrink-0 items-center whitespace-nowrap rounded px-2.5 text-xs", value === option.value ? selectedSurface : "text-(--muted-2) hover:text-(--fg)", focusRing)}>
      {option.label}
    </button>)}
  </div>
}

export function ExportButton({ filename, context, headers, rows }: { filename: string; context: string[]; headers: string[]; rows: () => unknown[][] }) {
  return <button type="button" className={quietButton} onClick={() => downloadCsv(filename, context, headers, rows())}>
    <RiDownloadLine className="size-3.5" aria-hidden />Export
  </button>
}

/** Names the current filters so the view reopens from Saved research. */
export function SaveViewButton({ workspaceId, id, view, savedName }: { workspaceId: string; id: string; view: ResearchView; savedName: string | null }) {
  const [open, setOpen] = useState(false)
  const [state, action, pending] = useActionState(bookmarkResearch, null)
  if (!open) return <span className="inline-flex items-center gap-2">
    <button type="button" className={quietButton} onClick={() => setOpen(true)}>
      <RiBookmarkLine className="size-3.5" aria-hidden />{savedName ? "Update view" : "Save view"}
    </button>
    {state?.ok && <span role="status" className="text-xs text-(--good-text)">Saved</span>}
  </span>
  return <form action={async (form) => { await action(form); setOpen(false) }} className="flex items-center gap-2">
    <input type="hidden" name="workspaceId" value={workspaceId} /><input type="hidden" name="id" value={id} />
    <input type="hidden" name="search" value={view.search} /><input type="hidden" name="sort" value={view.sort} />
    <input type="hidden" name="direction" value={view.direction} /><input type="hidden" name="pageUrl" value={view.pageUrl} />
    <input type="hidden" name="filters" value={JSON.stringify(view.filters ?? {})} />
    <input name="name" aria-label="View name" required maxLength={80} autoFocus defaultValue={savedName ?? ""} placeholder="Name this view"
      className="h-[30px] w-44 rounded-md border px-2 text-xs text-(--fg) outline-none placeholder:text-(--dim)" />
    <Button type="submit" variant="secondary" isLoading={pending} className="!min-h-[30px] text-xs">Save</Button>
    <button type="button" className={quietButton} onClick={() => setOpen(false)}>Cancel</button>
    {state && !state.ok && <StatusMessage state={state} className="text-xs" />}
  </form>
}

/** The line above a report: what was searched, when and where, and its actions. */
export function ReportTitle({ title, meta, children }: { title: string; meta: string; children?: React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
    <p className="min-w-0 text-sm text-(--fg)"><span className="break-all">{title}</span><span className="ml-2 text-xs text-(--muted-2)">{meta}</span></p>
    <div className="flex flex-wrap items-center gap-1">{children}</div>
  </div>
}

/** A number with its label, as in the summary row of a report. */
export function Stat({ label, value, children, className }: { label: string; value: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return <div className={cx("min-w-0", className)}>
    <p className="text-xs text-(--muted-2)">{label}</p>
    <p className="mt-0.5 text-xl font-medium tabular-nums tracking-[-0.01em] text-(--fg)">{value}</p>
    {children}
  </div>
}

export type ReportRun = {
  id: string
  input: import("@/lib/dataforseo/types").ResearchInput
  result: import("@/lib/dataforseo/types").ResearchResult
  savedView: ResearchView | null
  savedName: string | null
}
export type ReportProps = { workspaceId: string; run: ReportRun; meta: string; refresh: React.ReactNode }
