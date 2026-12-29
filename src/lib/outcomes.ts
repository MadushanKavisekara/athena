import { z } from "zod"
import { httpUrlSchema } from "./webUrl"
import {
  CONTENT_KINDS,
  CONTENT_STATUSES,
  NOTES_MAX,
  type ContentStatus,
} from "./constants"

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  }, "Use a real date")

const optionalUrl = httpUrlSchema.max(500).optional()

export const contentInputSchema = z.object({
  id: z.string().trim().optional(),
  workspaceId: z.string().trim().min(1),
  title: z.string().trim().min(1, "Title is required").max(200),
  targetKeyword: z.string().trim().max(200).optional(),
  targetUrl: optionalUrl,
  status: z.enum(CONTENT_STATUSES.map((status) => status.id)),
  kind: z.enum(CONTENT_KINDS.map((kind) => kind.id)).default("new"),
  plannedPublishDate: isoDateSchema.optional(),
  publishedAt: isoDateSchema.optional(),
  notes: z.string().trim().max(NOTES_MAX, "Notes are too long").optional(),
  blocked: z.boolean().default(false),
  blockedReason: z.string().trim().max(300).optional(),
})

/** One or more details changed in a blog's panel. An empty text clears it. */
export const contentChangesSchema = z.strictObject({
  title: z.string().trim().min(1, "Title is required").max(200),
  targetKeyword: z.string().trim().max(200),
  targetUrl: z.union([z.literal(""), httpUrlSchema.max(500)], "Use a complete web address"),
  status: z.enum(CONTENT_STATUSES.map((status) => status.id)),
  kind: z.enum(CONTENT_KINDS.map((kind) => kind.id)),
  plannedPublishDate: z.union([z.literal(""), isoDateSchema], "Use a real date"),
  publishedAt: z.union([z.literal(""), isoDateSchema], "Use a real date"),
  notes: z.string().trim().max(NOTES_MAX, "Notes are too long"),
  blocked: z.boolean(),
  blockedReason: z.string().trim().max(300),
  /** The workspace's own fields, by field id. */
  custom: z.record(z.string(), z.string().max(1000)),
}).partial()

export type ContentChanges = z.infer<typeof contentChangesSchema>

export const contentMoveSchema = z.object({
  workspaceId: z.string().trim().min(1),
  id: z.string().trim().min(1),
  status: z.enum(CONTENT_STATUSES.map((status) => status.id)),
  /** Every card in the destination column, top to bottom, after the move. */
  orderedIds: z.array(z.string().min(1)).min(1).max(500),
})

export function resolvePublishedAt({
  status,
  provided,
  existing,
  today,
}: {
  status: ContentStatus
  provided?: string
  existing?: string | null
  today: string
}) {
  if (status !== "published") return null
  return provided || existing || today
}
