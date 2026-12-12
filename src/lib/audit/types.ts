/**
 * The audit report shape. It matches the audit-data.json files written by the
 * original audit script, so older reports import without conversion.
 */
export type Severity = "crit" | "high" | "med" | "low"
export type Category = "Content" | "Technical" | "Links"

export type SitewideFix = {
  sev: Severity
  cat: Category
  title: string
  /** May contain <code> and <b> markup. */
  ev: string
  steps: string[]
  where: string
}

/** An issue on one page, or a pointer to a site-wide fix with a page note. */
export type RawIssue =
  | { sw: string; note?: string; steps?: string[] }
  | {
      id: string
      sev: Severity
      cat: Category
      title: string
      ev: string
      steps: string[]
      where: string
      /** Related site-wide fix key */
      also?: string
    }

export type AuditPage = {
  id: string
  path: string
  type: string
  title: string
  gsc: { c: number; i: number; p: number } | null
  facts: { inbound: number | null; weight: string; alt: string }
  meta: { d: string; h1: string[]; generic: boolean }
  issues: RawIssue[]
}

export type AuditData = {
  audit: {
    site: string
    month: string
    monthKey: string
    date: string
    gscRange: string | null
    scoped: number
  }
  sitewide: Record<string, SitewideFix>
  pages: AuditPage[]
}

/** An issue with its site-wide details filled in. */
export type ResolvedIssue = {
  key: string
  id: string
  sitewide: string | null
  sev: Severity
  cat: Category
  title: string
  ev: string
  note: string | null
  steps: string[]
  where: string
  also: string | null
}
