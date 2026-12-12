import "@tanstack/react-start/server-only"
import { eq } from "drizzle-orm"
import { db } from "./index"
import { settings } from "./schema"
import {
  DEFAULT_AI_REFERRER_PATTERNS,
  type AiSourceId,
} from "@/lib/constants"

export const AI_PATTERNS_KEY = "ai_referrer_patterns"
export const aiPatternsKey = (ownerEmail: string) => `${AI_PATTERNS_KEY}:${ownerEmail}`

/**
 * Which referrer hostnames count as which assistant. Editable because the
 * assistants keep changing their domains, and waiting for a code change to
 * catch up means silently under-reporting a whole channel.
 */
export async function getAiReferrerPatterns(ownerEmail: string): Promise<
  Record<AiSourceId, string[]>
> {
  const [row] = await db
    .select()
    .from(settings)
    .where(eq(settings.key, aiPatternsKey(ownerEmail)))

  if (!row?.value) return DEFAULT_AI_REFERRER_PATTERNS
  return row.value as Record<AiSourceId, string[]>
}
