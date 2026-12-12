
import { RiCheckLine, RiErrorWarningLine } from "@remixicon/react"
import { cx } from "@/lib/utils"

export type Status =
  | { ok: true; message: string }
  | { ok: false; error: string }
  | null

export function StatusMessage({
  state,
  className,
}: {
  state: Status
  className?: string
}) {
  if (!state) return null
  const Icon = state.ok ? RiCheckLine : RiErrorWarningLine

  return (
    <p
      role="status"
      className={cx(
        "flex items-center gap-1.5 text-sm",
        state.ok
          ? "text-(--good-text) dark:text-(--good-text)"
          : "text-(--bad-text) dark:text-(--bad-text)",
        className,
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {state.ok ? state.message : state.error}
    </p>
  )
}
