import { doneState, type DoneState } from "./done"
import { countBySeverity, scoreReport, type ScoredPage } from "./score"
import type { AuditData, ResolvedIssue } from "./types"

export type DoneMap = Map<string, Date>

export function stateOf(issue: ResolvedIssue, done: DoneMap, startedAt: Date): DoneState {
  return doneState(done.get(issue.key), startedAt)
}

/** Everything the overview needs, with "done" applied. */
export function auditOverview(data: AuditData, done: DoneMap, startedAt: Date) {
  const scored = scoreReport(data)
  const isOpen = (i: ResolvedIssue) => stateOf(i, done, startedAt) !== "done"
  const all = scored.flatMap((s) => s.issues)
  const open = all.filter(isOpen)
  const actionsLeft = new Set(open.map((i) => i.key)).size
  const sitewideOpen = Object.keys(data.sitewide).filter((k) => doneState(done.get(`sw:${k}`), startedAt) !== "done")
  const sitewideUses = open.filter((i) => i.sitewide).length
  const avg = scored.length
    ? Math.round(scored.reduce((t, s) => t + s.scores.all, 0) / scored.length)
    : 0

  const rows = scored.map(({ page, issues, scores }: ScoredPage) => ({
    id: page.id,
    path: page.path,
    type: page.type,
    impressions: page.gsc?.i ?? null,
    clicks: page.gsc?.c ?? null,
    score: scores.all,
    content: scores.Content,
    technical: scores.Technical,
    links: scores.Links,
    open: countBySeverity(issues.filter(isOpen)),
    issues: issues.map((i) => ({ title: i.title, sev: i.sev, done: !isOpen(i) })),
  }))

  return {
    rows,
    pages: scored.length,
    avg,
    criticalOpen: open.filter((i) => i.sev === "crit").length,
    openIssues: open.length,
    actionsLeft,
    sitewideOpen: sitewideOpen.length,
    sitewideUses,
  }
}

/** Issues that appeared or disappeared between two audits. */
export function compareAudits(current: AuditData, previous: AuditData) {
  const keys = (d: AuditData) =>
    new Set(d.pages.flatMap((p) => p.issues.map((i) => `${p.path}|${"sw" in i ? i.sw : i.id}`)))
  const now = keys(current)
  const before = keys(previous)
  return {
    added: [...now].filter((k) => !before.has(k)).length,
    fixed: [...before].filter((k) => !now.has(k)).length,
  }
}

/** Pages that carry each site-wide fix. */
export function sitewidePages(data: AuditData) {
  const map: Record<string, { id: string; path: string }[]> = {}
  for (const page of data.pages) {
    for (const issue of page.issues) {
      if ("sw" in issue) (map[issue.sw] ??= []).push({ id: page.id, path: page.path })
    }
  }
  return map
}
