import type {
  AuditData,
  AuditPage,
  Category,
  ResolvedIssue,
  Severity,
  SitewideFix,
} from "./types"

export const SEVERITY_WEIGHT: Record<Severity, number> = {
  crit: 30,
  high: 15,
  med: 7,
  low: 3,
}
export const SEVERITY_ORDER: Record<Severity, number> = { crit: 0, high: 1, med: 2, low: 3 }
export const SEVERITY_LABEL: Record<Severity, string> = {
  crit: "Critical",
  high: "High",
  med: "Medium",
  low: "Low",
}
export const CATEGORIES: Category[] = ["Content", "Technical", "Links"]

export const COMMERCIAL_TYPES = ["Service", "Hire", "Landing", "Home"]
export const BLOG_TYPES = ["Blog", "Index"]

export function resolveIssues(
  page: AuditPage,
  sitewide: Record<string, SitewideFix>,
): ResolvedIssue[] {
  const out: ResolvedIssue[] = []
  for (const raw of page.issues) {
    if ("sw" in raw) {
      const base = sitewide[raw.sw]
      if (!base) continue
      out.push({
        key: `sw:${raw.sw}`,
        id: raw.sw,
        sitewide: raw.sw,
        sev: base.sev,
        cat: base.cat,
        title: base.title,
        ev: base.ev,
        note: raw.note ?? null,
        steps: raw.steps ?? base.steps,
        where: base.where,
        also: null,
      })
    } else {
      out.push({
        key: `${page.id}:${raw.id}`,
        id: raw.id,
        sitewide: null,
        sev: raw.sev,
        cat: raw.cat,
        title: raw.title,
        ev: raw.ev,
        note: null,
        steps: raw.steps,
        where: raw.where,
        also: raw.also ?? null,
      })
    }
  }
  return out.sort((a, b) => SEVERITY_ORDER[a.sev] - SEVERITY_ORDER[b.sev])
}

export type PageScores = Record<Category, number> & { all: number }

/** Each area starts at 100 and loses points per issue. Marking done doesn't change it. */
export function scorePage(issues: ResolvedIssue[]): PageScores {
  const scores = {} as PageScores
  for (const cat of CATEGORIES) {
    const lost = issues
      .filter((i) => i.cat === cat)
      .reduce((total, i) => total + SEVERITY_WEIGHT[i.sev], 0)
    scores[cat] = Math.max(0, 100 - lost)
  }
  scores.all = Math.round((scores.Content + scores.Technical + scores.Links) / 3)
  return scores
}

export type ScoreBand = "good" | "fair" | "weak" | "poor"

export function scoreBand(value: number): ScoreBand {
  if (value >= 85) return "good"
  if (value >= 70) return "fair"
  if (value >= 50) return "weak"
  return "poor"
}

export function countBySeverity(issues: ResolvedIssue[]) {
  const counts: Record<Severity, number> = { crit: 0, high: 0, med: 0, low: 0 }
  for (const issue of issues) counts[issue.sev]++
  return counts
}

export type ScoredPage = {
  page: AuditPage
  issues: ResolvedIssue[]
  scores: PageScores
}

export function scoreReport(data: AuditData): ScoredPage[] {
  return data.pages.map((page) => {
    const issues = resolveIssues(page, data.sitewide)
    return { page, issues, scores: scorePage(issues) }
  })
}

/** Headline numbers stored with each run, before anything is marked done. */
export function summarize(data: AuditData) {
  const scored = scoreReport(data)
  const all = scored.flatMap((s) => s.issues)
  return {
    pagesAudited: scored.length,
    avgScore: scored.length
      ? Math.round(scored.reduce((t, s) => t + s.scores.all, 0) / scored.length)
      : 0,
    openIssues: all.length,
    criticalIssues: all.filter((i) => i.sev === "crit").length,
  }
}
