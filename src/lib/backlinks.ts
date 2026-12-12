import { z } from "zod"
import { isoDateSchema } from "./outcomes"

const count = z.coerce.number().int().min(0, "Use zero or a positive whole number")

export const backlinkInputSchema = z.object({
  workspaceId: z.string().trim().min(1),
  date: isoDateSchema,
  referringDomains: count,
  totalBacklinks: count,
  domainRating: z.union([z.literal(""), z.coerce.number().min(0).max(100)]),
  newDomains: count,
  lostDomains: count,
})
