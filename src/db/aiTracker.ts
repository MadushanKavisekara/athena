import { and, eq } from "drizzle-orm"
import { db, inList } from "./index"
import { aiCitations, settings } from "./schema"
import { AI_PLATFORMS, type AiAnswer, type AiPlatformId } from "../lib/dataforseo/types"

/**
 * The questions the citation tracker follows, and its weekly schedule. Both
 * are per website, kept as settings so no table is needed for a short list.
 */
const promptsKey = (workspaceId: string) => `ai_prompts:${workspaceId}`
const scheduleKey = (workspaceId: string) => `ai_checks:${workspaceId}`

export const MAX_TRACKED_QUESTIONS = 50

export type AiCheckSchedule = {
  weekly: boolean
  platforms: AiPlatformId[]
  lastRunAt: string | null
}

const PLATFORM_IDS = AI_PLATFORMS.map((p) => p.id) as AiPlatformId[]

export async function getTrackedPrompts(workspaceId: string): Promise<string[]> {
  const [row] = await db.select().from(settings).where(eq(settings.key, promptsKey(workspaceId)))
  return Array.isArray(row?.value) ? row.value.filter((v): v is string => typeof v === "string") : []
}

async function savePrompts(workspaceId: string, prompts: string[]) {
  const key = promptsKey(workspaceId)
  await db.insert(settings).values({ key, value: prompts }).onConflictDoUpdate({ target: settings.key, set: { value: prompts } })
}

/** Questions already tracked (any capitalisation) are skipped. Returns how many were added. */
export async function addTrackedPrompts(workspaceId: string, questions: string[]) {
  const current = await allQuestions(workspaceId)
  const known = new Set(current.map((q) => q.toLowerCase()))
  const fresh: string[] = []
  for (const question of questions.map((q) => q.trim().replace(/\s+/g, " ")).filter(Boolean)) {
    if (known.has(question.toLowerCase())) continue
    known.add(question.toLowerCase())
    fresh.push(question)
  }
  const tracked = await getTrackedPrompts(workspaceId)
  const room = Math.max(0, MAX_TRACKED_QUESTIONS - current.length)
  await savePrompts(workspaceId, [...tracked, ...fresh.slice(0, room)])
  return { added: Math.min(fresh.length, room), full: fresh.length > room }
}

/** Stops tracking a question and removes its checks. */
export async function removeTrackedPrompt(workspaceId: string, question: string) {
  await savePrompts(workspaceId, (await getTrackedPrompts(workspaceId)).filter((q) => q !== question))
  await db.delete(aiCitations).where(and(eq(aiCitations.workspaceId, workspaceId), eq(aiCitations.prompt, question)))
}

/** Every question on the tracker: the saved list, then any only logged by hand. */
export async function allQuestions(workspaceId: string) {
  const [tracked, logged] = await Promise.all([
    getTrackedPrompts(workspaceId),
    db.selectDistinct({ prompt: aiCitations.prompt }).from(aiCitations).where(eq(aiCitations.workspaceId, workspaceId)),
  ])
  const seen = new Set(tracked.map((q) => q.toLowerCase()))
  return [...tracked, ...logged.map((r) => r.prompt).filter((q) => !seen.has(q.toLowerCase()) && (seen.add(q.toLowerCase()), true))]
}

export async function getAiCheckSchedule(workspaceId: string): Promise<AiCheckSchedule> {
  const [row] = await db.select().from(settings).where(eq(settings.key, scheduleKey(workspaceId)))
  const value = (row?.value ?? {}) as Partial<AiCheckSchedule>
  const platforms = Array.isArray(value.platforms) ? value.platforms.filter((p): p is AiPlatformId => PLATFORM_IDS.includes(p)) : []
  return {
    weekly: value.weekly === true,
    platforms: platforms.length ? platforms : PLATFORM_IDS,
    lastRunAt: typeof value.lastRunAt === "string" ? value.lastRunAt : null,
  }
}

export async function saveAiCheckSchedule(workspaceId: string, patch: Partial<AiCheckSchedule>) {
  const value = { ...(await getAiCheckSchedule(workspaceId)), ...patch }
  const key = scheduleKey(workspaceId)
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } })
}

/** Workspaces whose weekly AI check is switched on. */
export async function weeklyAiCheckSites(workspaceIds: string[]) {
  if (workspaceIds.length === 0) return new Map<string, AiCheckSchedule>()
  const rows = await db.select().from(settings).where(inList(settings.key, workspaceIds.map(scheduleKey)))
  const result = new Map<string, AiCheckSchedule>()
  for (const row of rows) {
    const id = row.key.slice("ai_checks:".length)
    const schedule = await getAiCheckSchedule(id)
    if (schedule.weekly) result.set(id, schedule)
  }
  return result
}

/** Records each answer as the latest check for its question and assistant. */
export async function recordAnswers(workspaceId: string, question: string, answers: AiAnswer[], checkedAt: string) {
  const rows = answers.filter((a) => !a.error).map((answer) => ({
    id: `cite_${crypto.randomUUID()}`,
    workspaceId,
    prompt: question,
    platform: answer.platform,
    wasCited: answer.cited,
    position: answer.position,
    citedUrl: answer.citedUrl,
    competitorsCited: answer.others.slice(0, 5).join(", ") || null,
    notes: null,
    checkedAt,
    source: "dataforseo",
    model: answer.model,
    answer: answer.text,
    sources: answer.citations,
  }))
  if (rows.length) await db.insert(aiCitations).values(rows)
  return rows.length
}

export const aiTrackerSettingKeys = (workspaceId: string) => [promptsKey(workspaceId), scheduleKey(workspaceId)]
