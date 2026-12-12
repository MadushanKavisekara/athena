import { z } from "zod"
import { isoDateSchema } from "./outcomes"
import { httpUrlSchema } from "./webUrl"

export const workspaceIdSchema = z.string().trim().min(1).max(100)

export const importRowsSchema = z.array(z.record(z.string().max(200), z.string().max(5000)))
  .min(1).max(5000).refine((rows) => rows.every((row) => Object.keys(row).length <= 100), "Use at most 100 columns")
export const importMappingSchema = z.record(z.string().max(200), z.string().max(300))
  .refine((mapping) => Object.keys(mapping).length <= 100, "Use at most 100 columns")
export const csvImportSchema = z.object({
  workspaceId: workspaceIdSchema,
  targetId: z.enum(["rankings", "backlinks", "metrics"]),
  filename: z.string().trim().min(1).max(200),
  mapping: importMappingSchema,
  rows: importRowsSchema,
  defaultDate: isoDateSchema,
  channelId: z.enum(["organic_search", "ai_search", "bing_search"]).optional(),
})
export const tableImportSchema = z.object({
  workspaceId: workspaceIdSchema,
  entity: z.enum(["keyword", "content"]),
  filename: z.string().trim().min(1).max(200),
  mapping: importMappingSchema,
  rows: importRowsSchema,
})

export const sourceFieldsSchema = z.object({
  gscProperty: z.string().trim().max(500).refine((value) => !value || /^sc-domain:[a-z\d.-]+$/i.test(value) || httpUrlSchema.safeParse(value).success, "Use a Search Console domain or URL property").optional(),
  ga4PropertyId: z.string().trim().max(30).regex(/^\d*$/, "Use the numeric Analytics property ID").optional(),
  rankProvider: z.enum(["", "ahrefs", "semrush", "dataforseo", "other", "none"]).optional(),
  bingSiteUrl: z.union([z.literal(""), httpUrlSchema]).optional(),
})

export const verifiedGoogleProfileSchema = z.object({
  email: z.email().max(254),
  email_verified: z.literal(true),
  name: z.string().max(200).optional(),
  picture: httpUrlSchema.optional(),
})
