import "@tanstack/react-start/server-only"
import { askAi, pickAiModel, type ApiCredentials, DataForSeoError, fetchAiOverview } from "@/lib/dataforseo/api"
import { runPaid, type PaidOutcome } from "@/lib/dataforseo/paid"
import { AI_PLATFORMS, type AiAnswer, type AiPlatformId, type ResearchInput } from "@/lib/dataforseo/types"
import type { ResearchScope } from "@/db/seoResearch"
import { recordAnswers } from "@/db/aiTracker"
import { saveAiOverview } from "@/db/keywordAi"
import type { Workspace } from "@/db/schema"

type Site = Pick<Workspace, "id" | "domain" | "marketLocationCode" | "marketLanguageCode">

const models = new Map<AiPlatformId, string>()
async function modelFor(credentials: ApiCredentials, platform: AiPlatformId) {
  if (!models.has(platform)) models.set(platform, await pickAiModel(credentials, platform))
  return models.get(platform)!
}

export function answersInput(site: Site, question: string, platforms: AiPlatformId[]): ResearchInput {
  return {
    kind: "ai_answers", target: question, platforms, domain: site.domain, limit: platforms.length,
    locationCode: site.marketLocationCode, languageCode: site.marketLanguageCode as ResearchInput["languageCode"], device: "desktop",
  }
}

export function overviewInput(site: Site, keyword: string): ResearchInput {
  return {
    kind: "ai_overviews", target: keyword, domain: site.domain, limit: 1,
    locationCode: site.marketLocationCode, languageCode: site.marketLanguageCode as ResearchInput["languageCode"], device: "desktop",
  }
}

/**
 * Asks each assistant the question at once, with web search on, and records
 * whether the website was among the pages it cited. One answer failing does
 * not stop the others; its charge, if unknown, keeps the whole reservation.
 */
export async function checkQuestion(scope: ResearchScope, site: Site, question: string, platforms: AiPlatformId[], approvedMicros: number) {
  const outcome: PaidOutcome = await runPaid(scope, answersInput(site, question, platforms), approvedMicros, async (credentials, tag) => {
    const answers = await Promise.all(platforms.map(async (platform): Promise<AiAnswer> => {
      try {
        return await askAi(credentials, platform, question, site.domain, await modelFor(credentials, platform), tag)
      } catch (error) {
        const problem = error instanceof DataForSeoError ? error : new DataForSeoError("No answer came back.")
        return { platform, model: null, text: "", citations: [], cited: false, position: null, citedUrl: null, others: [], costMicros: problem.costMicros, error: problem.message }
      }
    }))
    const costs = answers.map((a) => a.costMicros)
    const costMicros = costs.some((c) => c === null) ? null : costs.reduce<number>((t, c) => t + (c ?? 0), 0)
    if (answers.every((a) => a.error)) throw new DataForSeoError(answers[0].error ?? "No assistant answered.", costMicros)
    return { result: { rows: [], total: answers.length, answers }, costMicros }
  })
  if (!outcome.ok) return outcome
  const answers = outcome.result.answers ?? []
  await recordAnswers(site.id, question, answers, new Date().toISOString())
  return { ...outcome, answers }
}

/** Plain words for what one question's check found. */
export function describeAnswers(answers: AiAnswer[]) {
  const done = answers.filter((a) => !a.error)
  const cited = done.filter((a) => a.cited).map((a) => AI_PLATFORMS.find((p) => p.id === a.platform)?.name ?? a.platform)
  const failed = answers.length - done.length
  const lead = done.length === 0 ? "No assistant answered."
    : cited.length ? `Cited by ${cited.join(", ")}.` : `Not cited by any of the ${done.length} assistants.`
  return failed ? `${lead} ${failed} didn't answer; try again later.` : lead
}

/** Checks Google's AI Overview for one keyword and saves what it found. */
export async function checkKeywordOverview(scope: ResearchScope, site: Site, keyword: { id: string; keyword: string }, approvedMicros: number) {
  const outcome = await runPaid(scope, overviewInput(site, keyword.keyword), approvedMicros, (credentials, tag) =>
    fetchAiOverview(credentials, overviewInput(site, keyword.keyword), tag))
  if (outcome.ok && outcome.result.overview) await saveAiOverview(site.id, keyword.id, outcome.result.overview)
  return outcome
}
