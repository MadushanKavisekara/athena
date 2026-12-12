import "@tanstack/react-start/server-only"
import { allQuestions, getAiCheckSchedule, saveAiCheckSchedule } from "@/db/aiTracker"
import { notify } from "@/db/notifications"
import type { Workspace } from "@/db/schema"
import { checkQuestion } from "./checks"

/** No paid check runs past this many questions in one go, whatever the list says. */
const MAX_QUESTIONS = 50

/**
 * The weekly citation check: every tracked question, asked of the chosen
 * assistants. Each question is its own reservation, so the daily spending
 * limit stops the run cleanly once it is reached. The owner gets one
 * notification with the result.
 */
export async function runWeeklyAiCheck(workspace: Workspace) {
  const schedule = await getAiCheckSchedule(workspace.id)
  if (!schedule.weekly) return
  // Marked first, so a run that stops halfway is not repeated the same day.
  await saveAiCheckSchedule(workspace.id, { lastRunAt: new Date().toISOString() })
  const scope = { workspaceId: workspace.id, ownerEmail: workspace.ownerEmail }
  const questions = (await allQuestions(workspace.id)).slice(0, MAX_QUESTIONS)
  let cited = 0, answered = 0, checked = 0
  let stopped: string | null = null
  for (const question of questions) {
    const outcome = await checkQuestion(scope, workspace, question, schedule.platforms, 100_000_000)
    if (!outcome.ok) { stopped = outcome.error; break }
    checked++
    for (const answer of outcome.answers) {
      if (answer.error) continue
      answered++
      if (answer.cited) cited++
    }
  }
  if (questions.length === 0) return
  await notify({
    workspaceId: workspace.id,
    level: stopped && checked === 0 ? "error" : stopped ? "warning" : "success",
    title: stopped && checked === 0 ? "The weekly AI check didn't run" : `Cited in ${cited} of ${answered} AI answers this week`,
    body: [
      checked ? `Checked ${checked} of ${questions.length} questions.` : null,
      stopped ? `It stopped: ${stopped}` : null,
    ].filter(Boolean).join(" ") || null,
    href: "/ai-search",
    topic: `ai-check:${workspace.id}`,
  }).catch(() => {})
}
