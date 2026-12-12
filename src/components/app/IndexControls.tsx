
import * as React from "react"
import { useRouter } from "@/lib/router/navigation"
import { RiRefreshLine } from "@remixicon/react"
import { Button } from "@/components/Button"
import { getIndexProgress, startIndexCheck } from "@/actions/indexing"
import { StatusMessage, type Status } from "./StatusMessage"

export function CheckPagesButton({
  workspaceId,
  running,
}: {
  workspaceId: string
  running: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = React.useTransition()
  const [status, setStatus] = React.useState<Status>(null)

  return (
    <div className="flex items-center gap-2">
      <StatusMessage state={status?.ok ? null : status} className="text-xs" />
      <Button
        disabled={running}
        isLoading={pending}
        onClick={() =>
          startTransition(async () => {
            setStatus(await startIndexCheck(workspaceId))
            router.refresh()
          })
        }
      >
        <RiRefreshLine className="mr-1 size-4" aria-hidden />
        {running ? "Checking" : "Check pages"}
      </Button>
    </div>
  )
}

/** Live progress for a running check. Refreshes the page when it ends. */
export function IndexProgress({
  runId,
  initialChecked,
  initialTotal,
}: {
  runId: string
  initialChecked: number
  initialTotal: number
}) {
  const router = useRouter()
  const [checked, setChecked] = React.useState(initialChecked)
  const [total, setTotal] = React.useState(initialTotal)

  React.useEffect(() => {
    let active = true
    const timer = setInterval(async () => {
      const next = await getIndexProgress(runId)
      if (!active || !next) return
      setChecked(next.checked)
      setTotal(next.total)
      if (next.status !== "running") {
        clearInterval(timer)
        router.refresh()
      }
    }, 1500)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [router, runId])

  const progress = total ? Math.round((checked / total) * 100) : 0
  return (
    <section aria-live="polite" className="mb-4 card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-(--fg)">Asking Google about each page</p>
        <p className="text-xs tabular-nums text-(--muted-2)">
          {total ? `${checked} of ${total}` : "Finding pages"}
        </p>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-(--raised)">
        <div
          className="h-full rounded-full bg-(--fg) transition-[width] duration-500"
          style={{ width: `${Math.max(progress, 2)}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-(--muted-2)">
        A few minutes for most sites. You can leave this page.
      </p>
    </section>
  )
}
