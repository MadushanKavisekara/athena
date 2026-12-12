import { z } from "zod"

export const THRESHOLDS = {
  titleMax: 60,
  descMax: 160,
  duplicateShare: 0.85,
  sharedH1Pages: 5,
  riveFiles: 3,
  heavyMb: 5,
  slowLcpS: 4,
  edgeMinImpr: 250,
  noclickMinImpr: 500,
  retiredMinImpr: 20,
} as const

/** Prefix rules do not execute user-supplied regular expressions. */
export function validSkipRule(pattern: string) {
  if (pattern.length > 500) return false
  if (!pattern.startsWith("^")) return pattern.startsWith("/")
  const prefix = pattern.slice(1).replace(/\$$/, "").replace(/\.\*$/, "")
  return prefix.startsWith("/") && !/[*+?()[\]{}|\\^$]/.test(prefix)
}

export const auditConfigSchema = z.object({
  /** Full site address, e.g. https://example.com */
  site: z.string().trim().url("Use a full address, like https://example.com"),
  /** Leave empty to use {site}/sitemap.xml */
  sitemap: z.string().trim().url().optional().or(z.literal("")),
  /** Paths or anchored prefix rules, without arbitrary regular expressions. */
  exclude: z.array(z.string().trim().min(1).refine(validSkipRule, "Use a path or a simple ^/path prefix, without regular expression groups.")).max(100).default([]),
  /** Paths of service pages, e.g. /branding */
  servicePages: z.array(z.string().trim().min(1)).default([]),
})

export type AuditConfig = z.infer<typeof auditConfigSchema>

export function defaultAuditConfig(domain: string): AuditConfig {
  const host = domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "")
  return { site: `https://${host}`, sitemap: "", exclude: [], servicePages: [] }
}

const INDEX_PAGES = ["/blog", "/case-studies", "/articles", "/news", "/insights"]
const LEGAL = /^\/(legal|privacy|terms|cookie)/

export function pageType(path: string, config: AuditConfig): string {
  if (path === "/") return "Home"
  if (config.servicePages.includes(path)) return "Service"
  if (path.startsWith("/hire-a-")) return "Hire"
  if (INDEX_PAGES.includes(path)) return "Index"
  if (/^\/(blog|articles|posts)\//.test(path)) return "Blog"
  if (path.startsWith("/case-studies/")) return "Case study"
  if (LEGAL.test(path)) return "Legal"
  return "Landing"
}

/** Stable id for a page, used in links and in "done" keys. */
export function pageId(path: string) {
  return path === "/" ? "home" : path.replace(/^\/+|\/+$/g, "").replaceAll("/", "--")
}

/**
 * A plain path like /portfolio skips that page and everything under it.
 * A ^ prefix matches the start of a path, with optional $ for an exact match.
 */
export function isExcluded(path: string, config: AuditConfig) {
  return config.exclude.some((pattern) => {
    if (!validSkipRule(pattern)) return false
    if (pattern.startsWith("^")) {
      const exact = pattern.endsWith("$") && !pattern.endsWith(".*$")
      const prefix = pattern.slice(1).replace(/\$$/, "").replace(/\.\*$/, "")
      return exact ? path === prefix : path.startsWith(prefix)
    }
    const base = pattern.replace(/\/+$/, "") || "/"
    return path === base || path.startsWith(`${base}/`)
  })
}

/** Site path for an internal URL, or null when it points elsewhere. */
export function normPath(href: string, base: string, host: string): string | null {
  let url: URL
  try {
    url = new URL(href, base)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  if (url.hostname.replace(/^www\./, "") !== host.replace(/^www\./, "")) return null
  return url.pathname.replace(/\/+$/, "") || "/"
}
