import * as React from "react"
import { useRouter } from "@/lib/router/navigation"
import { Button } from "@/components/Button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/Dialog"
import { archiveWorkspace, restoreWorkspace } from "@/actions/workspaces"
import { StatusMessage, type Status } from "./StatusMessage"

/** Archive the open site, asking once first. Nothing is deleted. */
export function ArchiveWorkspaceButton({ workspaceId, workspaceName }: { workspaceId: string; workspaceName: string }) {
  const [open, setOpen] = React.useState(false)
  const [pending, start] = React.useTransition()
  const [status, setStatus] = React.useState<Status>(null)
  const router = useRouter()
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" className="shrink-0">Archive</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Archive {workspaceName}?</DialogTitle>
          <DialogDescription className="mt-1">
            It leaves the website switcher and stops updating each morning.
            Nothing is deleted, and you can restore it from Settings at any time.
          </DialogDescription>
        </DialogHeader>
        <StatusMessage state={status} className="mt-3" />
        <DialogFooter className="mt-6">
          <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            isLoading={pending}
            onClick={() =>
              start(async () => {
                const result = await archiveWorkspace(workspaceId)
                if (!result.ok) return setStatus(result)
                setOpen(false)
                router.push("/settings")
                router.refresh()
              })
            }
          >
            Archive
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Bring an archived site back. */
export function RestoreWorkspaceButton({ workspaceId }: { workspaceId: string }) {
  const [pending, start] = React.useTransition()
  const [status, setStatus] = React.useState<Status>(null)
  return (
    <span className="flex items-center gap-3">
      {status && !status.ok && <StatusMessage state={status} />}
      <Button
        variant="secondary"
        className="shrink-0"
        isLoading={pending}
        onClick={() => start(async () => setStatus(await restoreWorkspace(workspaceId)))}
      >
        Restore
      </Button>
    </span>
  )
}
