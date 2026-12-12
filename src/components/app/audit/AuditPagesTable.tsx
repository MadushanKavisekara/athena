
import * as React from "react"
import Link from "@/lib/router/link"
import {
  RiArrowDownSLine,
  RiArrowRightSLine,
} from "@remixicon/react"
import { Input } from "@/components/Input"
import { SelectNative } from "@/components/SelectNative"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "@/components/Table"
import { BLOG_TYPES, COMMERCIAL_TYPES } from "@/lib/audit/score"
import type { Severity } from "@/lib/audit/types"
import { cx, focusRing } from "@/lib/utils"
import { PageTypeIcon } from "./PageTypeIcon"
import { ScoreBar, ScoreRing, SEVERITY_DOT, SeverityTag, Tag } from "./visuals"

export type AuditRow = {
  id: string
  path: string
  type: string
  impressions: number | null
  clicks: number | null
  score: number
  content: number
  technical: number
  links: number
  open: Record<Severity, number>
  issues: { title: string; sev: Severity; done: boolean }[]
}

type Filter = "All" | "Commercial" | "Blog" | "Other"
type Sort = "score" | "crit" | "impr"

const fmt = (n: number) => n.toLocaleString("en-US")

export function AuditPagesTable({ rows, runId }: { rows: AuditRow[]; runId: string }) {
  const [filter, setFilter] = React.useState<Filter>("All")
  const [sort, setSort] = React.useState<Sort>("score")
  const [query, setQuery] = React.useState("")
  const [open, setOpen] = React.useState<Record<string, boolean>>({})

  const visible = React.useMemo(() => {
    const q = query.toLowerCase()
    const list = rows.filter((r) => {
      if (filter === "Commercial" && !COMMERCIAL_TYPES.includes(r.type)) return false
      if (filter === "Blog" && !BLOG_TYPES.includes(r.type)) return false
      if (filter === "Other" && [...COMMERCIAL_TYPES, ...BLOG_TYPES].includes(r.type)) return false
      return !q || r.path.toLowerCase().includes(q)
    })
    const sorters: Record<Sort, (a: AuditRow, b: AuditRow) => number> = {
      score: (a, b) => a.score - b.score,
      impr: (a, b) => (b.impressions ?? 0) - (a.impressions ?? 0),
      crit: (a, b) => b.open.crit - a.open.crit || a.score - b.score,
    }
    return [...list].sort(sorters[sort])
  }, [filter, query, rows, sort])

  const filters: Filter[] = ["All", "Commercial", "Blog", "Other"]

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-(--line) px-4 py-3">
        <div
          role="group"
          aria-label="Filter pages"
          className="inline-flex h-[34px] items-center gap-0.5 rounded-lg border border-(--line) bg-(--sunken) p-0.5"
        >
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cx(
                "flex h-full items-center rounded-md px-3 text-xs font-medium",
                filter === f
                  ? "selected text-(--fg)"
                  : "text-(--muted-2) hover:text-(--fg)",
                focusRing,
              )}
            >
              {f}
            </button>
          ))}
        </div>
        <SelectNative
          aria-label="Sort pages"
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          className="w-auto"
        >
          <option value="score">Lowest score first</option>
          <option value="crit">Most critical first</option>
          <option value="impr">Most impressions first</option>
        </SelectNative>
        <Input
          type="search"
          aria-label="Search pages"
          placeholder="Search pages"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full sm:ml-auto sm:w-64"
        />
      </div>

      {visible.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-(--muted-2)">No pages match.</p>
      ) : (
        <TableRoot>
          <Table className="min-w-[860px]">
            <TableHead>
              <TableRow>
                <TableHeaderCell className="w-[34%]">Page</TableHeaderCell>
                <TableHeaderCell>Score</TableHeaderCell>
                <TableHeaderCell>Content</TableHeaderCell>
                <TableHeaderCell>Technical</TableHeaderCell>
                <TableHeaderCell>Links</TableHeaderCell>
                <TableHeaderCell>Open issues</TableHeaderCell>
                <TableHeaderCell className="w-16"><span className="sr-only">Actions</span></TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visible.map((r) => {
                const href = `/audits/${runId}/pages/${r.id}`
                const expanded = Boolean(open[r.id])
                const openCounts = (["crit", "high", "med", "low"] as Severity[]).filter((s) => r.open[s])
                return (
                  <React.Fragment key={r.id}>
                    <TableRow className="group">
                      <TableCell className="max-w-0">
                        <Link href={href} className={cx("flex items-center gap-3 rounded-md", focusRing)}>
                          <PageTypeIcon type={r.type} />
                          <span className="min-w-0">
                            <span className="block truncate text-(--fg) group-hover:underline" title={r.path}>
                              {r.path}
                            </span>
                            <span className="block truncate text-xs text-(--muted-2)">
                              {r.type}
                              {" · "}
                              {r.impressions != null
                                ? `${fmt(r.impressions)} impr · ${fmt(r.clicks ?? 0)} clicks`
                                : "no search data"}
                            </span>
                          </span>
                        </Link>
                      </TableCell>
                      <TableCell><ScoreRing value={r.score} /></TableCell>
                      <TableCell><ScoreBar value={r.content} label="Content" /></TableCell>
                      <TableCell><ScoreBar value={r.technical} label="Technical" /></TableCell>
                      <TableCell><ScoreBar value={r.links} label="Links" /></TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {openCounts.length ? (
                            openCounts.map((s) => <SeverityTag key={s} sev={s} count={r.open[s]} />)
                          ) : (
                            <Tag tone="good">No open issues</Tag>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            aria-expanded={expanded}
                            aria-label={`Preview issues on ${r.path}`}
                            onClick={() => setOpen((o) => ({ ...o, [r.id]: !o[r.id] }))}
                            className={cx("rounded-md p-1 text-(--dim) hover:bg-(--ink)/[0.06] hover:text-(--fg)", focusRing)}
                          >
                            <RiArrowDownSLine className={cx("size-4 transition-transform", expanded && "rotate-180")} aria-hidden />
                          </button>
                          <Link
                            href={href}
                            aria-label={`Open ${r.path}`}
                            className={cx("rounded-md p-1 text-(--dim) hover:bg-(--ink)/[0.06] hover:text-(--fg)", focusRing)}
                          >
                            <RiArrowRightSLine className="size-4" aria-hidden />
                          </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                    {expanded && (
                      <TableRow>
                        <TableCell colSpan={7} className="bg-(--sunken) py-3 pl-14">
                          {r.issues.length ? (
                            <ul className="space-y-1.5">
                              {r.issues.map((issue, i) => (
                                <li
                                  key={i}
                                  className={cx(
                                    "flex items-center gap-2 text-sm text-(--fg-2)",
                                    issue.done && "text-(--dim) line-through",
                                  )}
                                >
                                  <span className={cx("size-1.5 shrink-0 rounded-full", SEVERITY_DOT[issue.sev])} aria-hidden />
                                  {issue.title}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-sm text-(--muted-2)">Nothing found on this page.</p>
                          )}
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                )
              })}
            </TableBody>
          </Table>
        </TableRoot>
      )}
    </div>
  )
}
