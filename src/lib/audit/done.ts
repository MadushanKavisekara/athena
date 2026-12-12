/**
 * "Done" ticks are kept per workspace and outlive a single audit. An issue
 * counts as done for a run when it was ticked after that run started. If a
 * later audit still finds it, it shows as open again with a "still there" flag.
 */
export type DoneState = "open" | "done" | "back"

export function doneState(
  doneAt: Date | undefined,
  runStartedAt: Date,
): DoneState {
  if (!doneAt) return "open"
  return doneAt.getTime() >= runStartedAt.getTime() ? "done" : "back"
}
