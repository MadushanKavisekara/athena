
import { requireUser } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { sql } from "drizzle-orm"
import { db } from "@/db"
import { settings } from "@/db/schema"
import { DEFAULT_AI_REFERRER_PATTERNS } from "@/lib/constants"
import { aiPatternsKey } from "@/db/settings"
import type { ActionResult } from "./metrics"

export async function saveAiReferrerPatterns(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireUser()
  const patterns: Record<string, string[]> = {}

  for (const source of Object.keys(DEFAULT_AI_REFERRER_PATTERNS)) {
    const raw = String(formData.get(`pattern_${source}`) ?? "")
    if (raw.length > 5000) return { ok: false, error: "Use at most 50 hostnames per source." }
    patterns[source] = raw
      .split(/[\n,]/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  }

  if (Object.values(patterns).some((hosts) => hosts.length > 50 || hosts.some((host) => host.length > 253 || !/^\.?[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i.test(host)))) {
    return { ok: false, error: "Use website hostnames, such as chatgpt.com, with at most 50 per source." }
  }
  const total = Object.values(patterns).flat().length
  if (total === 0) {
    return {
      ok: false,
      error: "Keep at least one hostname, or the AI channel will read as zero.",
    }
  }

  await db
    .insert(settings)
    .values({ key: aiPatternsKey(user.email), value: patterns })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: sql`excluded.value` },
    })

  revalidatePath("/", "layout")
  return { ok: true, message: `Saved ${total} hostnames.` }
}
