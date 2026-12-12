
import * as React from "react"
import { useRouter } from "@/lib/router/navigation"
import {
  RiDeleteBinLine,
  RiPlayFill,
  RiSettings3Line,
  RiUploadLine,
} from "@remixicon/react"
import { Button } from "@/components/Button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/Dialog"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { SelectNative } from "@/components/SelectNative"
import { Textarea } from "@/components/Textarea"
import {
  deleteAuditRun,
  getAuditProgress,
  importAuditReport,
  saveAuditSettings,
  startAudit,
} from "@/actions/audits"
import type { AuditConfig } from "@/lib/audit/config"
import { StatusMessage, type Status } from "../StatusMessage"

const dialogClass =
  "max-h-[calc(100vh-2rem)] overflow-y-auto border-(--line-strong) bg-(--sunken) p-5 dark:bg-(--sunken) sm:max-w-xl"

export function RunAuditButton({
  workspaceId,
  disabled,
}: {
  workspaceId: string
  disabled?: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = React.useTransition()
  const [status, setStatus] = React.useState<Status>(null)

  return (
    <div className="flex items-center gap-2">
      <StatusMessage state={status?.ok ? null : status} className="text-xs" />
      <Button
        disabled={disabled}
        isLoading={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await startAudit(workspaceId)
            setStatus(result)
            if (result.ok) router.push("/audits")
            router.refresh()
          })
        }
      >
        <RiPlayFill className="mr-1 size-4" aria-hidden />
        {disabled ? "Audit running" : "Run audit"}
      </Button>
    </div>
  )
}

/** Live progress for a running audit. Refreshes the page when it ends. */
export function AuditProgress({
  runId,
  initialStage,
  initialProgress,
  site,
}: {
  runId: string
  initialStage: string | null
  initialProgress: number
  site: string | null
}) {
  const router = useRouter()
  const [stage, setStage] = React.useState(initialStage ?? "Starting")
  const [progress, setProgress] = React.useState(initialProgress)

  React.useEffect(() => {
    let active = true
    const timer = setInterval(async () => {
      const next = await getAuditProgress(runId)
      if (!active || !next) return
      setStage(next.stage ?? "Working")
      setProgress(next.progress)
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

  return (
    <section
      aria-live="polite"
      className="mb-4 card p-4"
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-(--fg)">
          Auditing {site?.replace(/^https?:\/\//, "") ?? "your site"}
        </p>
        <p className="text-xs tabular-nums text-(--muted-2)">{progress}%</p>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-(--raised)">
        <div
          className="h-full rounded-full bg-(--fg) transition-[width] duration-500"
          style={{ width: `${Math.max(progress, 2)}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-(--muted-2)">
        {stage}. This usually takes one to three minutes. You can leave this page.
      </p>
    </section>
  )
}

export function RunPicker({
  runs,
  active,
}: {
  runs: { id: string; label: string }[]
  active: string
}) {
  const router = useRouter()
  if (runs.length < 2) return null
  return (
    <SelectNative
      aria-label="Choose an audit"
      value={active}
      onChange={(e) => router.push(`/audits?run=${e.target.value}`)}
      className="w-auto"
    >
      {runs.map((run) => (
        <option key={run.id} value={run.id}>
          {run.label}
        </option>
      ))}
    </SelectNative>
  )
}

export function AuditSettingsDialog({
  workspaceId,
  config,
}: {
  workspaceId: string
  config: AuditConfig
}) {
  const [open, setOpen] = React.useState(false)
  const [state, action, pending] = React.useActionState(
    async (prev: Status, formData: FormData) => {
      const result = await saveAuditSettings(prev, formData)
      if (result.ok) setOpen(false)
      return result
    },
    null,
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" aria-label="Audit settings" className="px-2.5">
          <RiSettings3Line className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Audit settings</DialogTitle>
          <DialogDescription className="text-xs text-(--muted-2)">
            Which website to check and which pages to skip.
          </DialogDescription>
        </DialogHeader>
        <form action={action} className="mt-4 space-y-4">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <div>
            <Label htmlFor="audit-site">Website</Label>
            <Input id="audit-site" name="site" type="url" defaultValue={config.site} className="mt-1.5" required />
          </div>
          <div>
            <Label htmlFor="audit-sitemap">Sitemap (optional)</Label>
            <Input
              id="audit-sitemap"
              name="sitemap"
              type="url"
              defaultValue={config.sitemap ?? ""}
              placeholder={`${config.site}/sitemap.xml`}
              className="mt-1.5"
            />
          </div>
          <div>
            <Label htmlFor="audit-exclude">Pages to skip (optional)</Label>
            <Textarea
              id="audit-exclude"
              name="exclude"
              rows={2}
              defaultValue={config.exclude.join("\n")}
              placeholder={"/portfolio"}
              className="mt-1.5 font-mono text-xs"
            />
            <p className="mt-1.5 text-xs text-(--muted-2)">
              One per line. For example, <code className="text-(--fg-2)">/portfolio</code> skips that page and every page under it.
            </p>
          </div>
          <div>
            <Label htmlFor="audit-services">Service pages (optional)</Label>
            <Textarea
              id="audit-services"
              name="servicePages"
              rows={3}
              defaultValue={config.servicePages.join("\n")}
              placeholder={"/branding\n/web-design"}
              className="mt-1.5 font-mono text-xs"
            />
            <p className="mt-1.5 text-xs text-(--muted-2)">
              One per line. These get the stricter checks for pages that should win customers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" isLoading={pending}>Save settings</Button>
            <StatusMessage state={state} />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ImportAuditDialog({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = React.useState(false)
  const [state, action, pending] = React.useActionState(
    async (prev: Status, formData: FormData) => {
      const result = await importAuditReport(prev, formData)
      if (result.ok) setOpen(false)
      return result
    },
    null,
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <RiUploadLine className="mr-1 size-4" aria-hidden />
          Import report
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Import an older audit</DialogTitle>
          <DialogDescription className="text-xs text-(--muted-2)">
            Bring in a report from the old audit tool so you can compare months.
          </DialogDescription>
        </DialogHeader>
        <form action={action} className="mt-4 space-y-4">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <div>
            <Label htmlFor="audit-file">Report file</Label>
            <Input id="audit-file" name="file" type="file" accept=".json,application/json" className="mt-1.5" required />
            <p className="mt-1.5 text-xs text-(--muted-2)">
              The file is called <code className="text-(--fg-2)">audit-data.json</code>, in the audit tool&apos;s runs folder for that month.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" isLoading={pending}>Import</Button>
            <StatusMessage state={state} />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DeleteAuditButton({ workspaceId, runId, label }: { workspaceId: string; runId: string; label: string }) {
  const router = useRouter()
  const [pending, startTransition] = React.useTransition()
  return (
    <Button
      variant="ghost"
      className="px-2 text-xs text-(--muted-2) hover:text-(--bad-text)"
      isLoading={pending}
      onClick={() => {
        if (!window.confirm(`Delete the ${label} audit? This can't be undone.`)) return
        startTransition(async () => {
          await deleteAuditRun(workspaceId, runId)
          router.push("/audits")
          router.refresh()
        })
      }}
    >
      <RiDeleteBinLine className="mr-1 size-3.5" aria-hidden />
      Delete this audit
    </Button>
  )
}
