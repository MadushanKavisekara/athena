import { z } from "zod"
import type { AuditData } from "./types"

const reportSchema = z.object({
  audit: z.object({
    site: z.string(),
    month: z.string(),
    monthKey: z.string().regex(/^\d{4}-\d{2}$/),
    date: z.string(),
    gscRange: z.string().nullable().optional(),
    scoped: z.number(),
  }),
  sitewide: z.record(z.string(), z.object({
    sev: z.enum(["crit", "high", "med", "low"]),
    cat: z.enum(["Content", "Technical", "Links"]),
    title: z.string(),
    ev: z.string(),
    steps: z.array(z.string()),
    where: z.string(),
  })),
  pages: z.array(z.object({
    id: z.string(),
    path: z.string(),
    type: z.string(),
    title: z.string(),
    issues: z.array(z.record(z.string(), z.unknown())),
  }).passthrough()).min(1),
})

/** Checks an imported file has the shape of an audit report. */
export function parseAuditReport(json: unknown): AuditData | null {
  const parsed = reportSchema.safeParse(json)
  return parsed.success ? (parsed.data as unknown as AuditData) : null
}
