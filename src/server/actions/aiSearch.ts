import { z } from "zod"
import { and, eq } from "drizzle-orm"
import { requirePageAccess } from "@/lib/auth/access"
import { currentUser } from "@/lib/auth/users"
import { consumeRequestLimit, REQUEST_LIMITS } from "@/lib/requestLimits"
import { revalidatePath } from "@/server/request"
import { db, inList } from "@/db"
import { keywords } from "@/db/schema"
import { addTrackedPrompts, getAiCheckSchedule, removeTrackedPrompt, saveAiCheckSchedule } from "@/db/aiTracker"
import { checkKeywordOverview, checkQuestion, describeAnswers } from "@/lib/ai/checks"
import { DataForSeoError } from "@/lib/dataforseo/api"
import { AI_PLATFORMS, type AiPlatformId } from "@/lib/dataforseo/types"
import type { ActionResult } from "./metrics"

export type PaidCheckResult =
  | { ok: true; message: string }
  /** The price went up since the page showed it. Nothing was collected. */
  | { ok: false; error: string; priceMicros?: number }

const question = z.string().trim().min(3, "Write a question of at least a few words.").max(300, "Keep each question under 300 characters.")
const platforms = z.array(z.enum(AI_PLATFORMS.map((p) => p.id) as [AiPlatformId, ...AiPlatformId[]])).min(1).max(4)
const approved = z.number().int().min(0).max(100_000_000)

async function scopeFor(workspaceId: string, page = "/ai-search") {
  const user = await currentUser()
  if (!user) throw new Error("Sign in first.")
  const workspace = await requirePageAccess(workspaceId, page, "edit")
  await consumeRequestLimit("research-actions", user.email, REQUEST_LIMITS.actions)
  return { workspace, scope: { workspaceId: workspace.id, ownerEmail: workspace.ownerEmail } }
}

const failure = (error: unknown) =>
  error instanceof DataForSeoError ? error.message
  : error instanceof z.ZodError ? error.issues[0]?.message ?? "Check the entered values."
  : error instanceof Error && !/query|sql|database|credentials|ENCRYPTION|decrypt/i.test(error.message) ? error.message
  : "That didn't work. Try again in a moment."

function refresh() {
  revalidatePath("/ai-search")
  revalidatePath("/research", "layout")
}

/** Adds questions to the citation tracker, one per line. Nothing is charged. */
export async function trackQuestions(workspaceId: string, input: string | string[]): Promise<ActionResult> {
  try {
    const { workspace } = await scopeFor(workspaceId)
    const lines = (Array.isArray(input) ? input : input.split("\n")).map((l) => l.trim()).filter(Boolean)
    if (lines.length === 0) return { ok: false, error: "Write at least one question." }
    const parsed = z.array(question).max(50, "Add up to 50 questions at a time.").parse(lines)
    const { added, full } = await addTrackedPrompts(workspace.id, parsed)
    refresh()
    if (added === 0) return full ? { ok: false, error: "The tracker is full at 50 questions. Stop tracking one first." } : { ok: true, message: "Those questions are already tracked." }
    return { ok: true, message: `Tracking ${added} new question${added === 1 ? "" : "s"}.${full ? " The tracker is now full at 50." : ""}` }
  } catch (error) { return { ok: false, error: failure(error) } }
}

/** Stops tracking a question and removes its checks. */
export async function stopTrackingQuestion(workspaceId: string, prompt: string): Promise<ActionResult> {
  try {
    const { workspace } = await scopeFor(workspaceId)
    await removeTrackedPrompt(workspace.id, z.string().min(1).max(300).parse(prompt))
    refresh()
    return { ok: true, message: "Stopped tracking that question." }
  } catch (error) { return { ok: false, error: failure(error) } }
}

/**
 * Asks the chosen assistants one tracked question. The price on the button
 * is the approval: if DataForSEO's rates went up, nothing runs and the new
 * price comes back for another click.
 */
export async function checkTrackedQuestion(workspaceId: string, prompt: string, chosen: string[], approvedMicros: number): Promise<PaidCheckResult> {
  try {
    const { workspace, scope } = await scopeFor(workspaceId)
    const outcome = await checkQuestion(scope, workspace, question.parse(prompt), platforms.parse(chosen), approved.parse(approvedMicros))
    refresh()
    if (!outcome.ok) return outcome
    return { ok: true, message: describeAnswers(outcome.answers) }
  } catch (error) { return { ok: false, error: failure(error) } }
}

/** Turns the weekly check on or off, and picks which assistants it asks. */
export async function setWeeklyAiCheck(workspaceId: string, weekly: boolean, chosen?: string[]): Promise<ActionResult> {
  try {
    const { workspace } = await scopeFor(workspaceId)
    const current = await getAiCheckSchedule(workspace.id)
    await saveAiCheckSchedule(workspace.id, { weekly, platforms: chosen ? platforms.parse(chosen) : current.platforms })
    refresh()
    return { ok: true, message: weekly ? "Athena will check these questions every week." : "Weekly checks are off." }
  } catch (error) { return { ok: false, error: failure(error) } }
}

/**
 * Checks Google's AI Overview for up to five target keywords at once. Each
 * keyword is its own small charge, approved at the price shown per keyword.
 */
export async function checkAiOverviews(workspaceId: string, keywordIds: string[], approvedMicrosEach: number): Promise<PaidCheckResult & { checked?: number }> {
  try {
    const { workspace, scope } = await scopeFor(workspaceId, "/keywords")
    const ids = z.array(z.string().min(1).max(100)).min(1).max(5).parse(keywordIds)
    const rows = await db.select({ id: keywords.id, keyword: keywords.keyword }).from(keywords)
      .where(and(eq(keywords.workspaceId, workspace.id), inList(keywords.id, ids)))
    const outcomes = await Promise.all(rows.map((row) => checkKeywordOverview(scope, workspace, row, approved.parse(approvedMicrosEach))))
    revalidatePath("/keywords", "layout")
    const raised = outcomes.find((o) => !o.ok && "priceMicros" in o)
    if (raised && !raised.ok) return raised
    const done = outcomes.filter((o) => o.ok).length
    const problem = outcomes.find((o) => !o.ok)
    if (done === 0 && problem && !problem.ok) return { ok: false, error: problem.error }
    return { ok: true, checked: done, message: `Checked ${done} keyword${done === 1 ? "" : "s"}.${problem && !problem.ok ? ` Some didn't finish: ${problem.error}` : ""}` }
  } catch (error) { return { ok: false, error: failure(error) } }
}
