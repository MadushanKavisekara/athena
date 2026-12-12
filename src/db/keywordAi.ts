import { and, eq } from "drizzle-orm"
import { db } from "./index"
import { keywords } from "./schema"
import type { AiOverviewCheck } from "../lib/dataforseo/types"

/** What Google's AI Overview showed for a keyword at its latest check. */
export async function saveAiOverview(workspaceId: string, keywordId: string, check: AiOverviewCheck) {
  await db.update(keywords).set({
    aiOverview: !check.present ? "none" : check.cited ? "cited" : "not_cited",
    aiOverviewUrl: check.citedUrl,
    aiOverviewSources: check.sources,
    aiOverviewCheckedAt: new Date(),
  }).where(and(eq(keywords.id, keywordId), eq(keywords.workspaceId, workspaceId)))
}
