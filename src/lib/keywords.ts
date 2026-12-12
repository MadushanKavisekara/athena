import { z } from "zod"
import { isoDateSchema } from "./outcomes"
import { httpUrlSchema } from "./webUrl"
import { KEYWORD_INTENTS, KEYWORD_PRIORITIES } from "./constants"

export const keywordPositionInputSchema = z.object({
  workspaceId: z.string().trim().min(1),
  keyword: z.string().trim().min(1, "Enter a keyword").max(250),
  date: isoDateSchema,
  position: z.coerce.number().finite().min(1, "Position must be at least 1"),
  targetUrl: z.union([z.literal(""), httpUrlSchema.max(500)]),
  volume: z.union([z.literal(""), z.coerce.number().int().nonnegative()]),
  difficulty: z.union([z.literal(""), z.coerce.number().int().min(0).max(100)]),
})

const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => v || undefined)

const optionalNumber = (schema: z.ZodNumber) =>
  z.union([z.literal(""), z.coerce.number().pipe(schema)]).optional()

export const priorityField = z.enum(KEYWORD_PRIORITIES.map((p) => p.id))
export const intentField = z
  .union([z.literal(""), z.enum(KEYWORD_INTENTS.map((i) => i.id))])
  .optional()

export const targetKeywordsInputSchema = z.object({
  workspaceId: z.string().trim().min(1),
  keywords: z
    .string()
    .transform((raw) => splitKeywords(raw))
    .pipe(
      z
        .array(z.string().max(250, "Keep each keyword under 250 characters"))
        .min(1, "Enter at least one keyword")
        .max(500, "Add up to 500 keywords at a time"),
    ),
  priority: priorityField.default("medium"),
  cluster: optionalText(120),
  intent: intentField,
})

export const targetKeywordUpdateSchema = z.object({
  workspaceId: z.string().trim().min(1),
  id: z.string().trim().min(1),
  keyword: z.string().trim().min(1, "Enter a keyword").max(250),
  priority: priorityField,
  cluster: optionalText(120),
  intent: intentField,
  volume: optionalNumber(z.number().int().nonnegative()),
  difficulty: optionalNumber(z.number().int().min(0).max(100)),
  targetUrl: z.union([z.literal(""), httpUrlSchema.max(500)]).optional(),
  notes: optionalText(1000),
})

/** One keyword per line. Blank lines and repeats are dropped. */
export function splitKeywords(raw: string) {
  const seen = new Set<string>()
  const out: string[] = []
  for (const line of raw.split(/\r?\n/)) {
    const keyword = line.trim().replace(/\s+/g, " ")
    const key = keyword.toLowerCase()
    if (!keyword || seen.has(key)) continue
    seen.add(key)
    out.push(keyword)
  }
  return out
}
