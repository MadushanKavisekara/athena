
import * as React from "react"
import { useRouter } from "@/lib/router/navigation"
import { Button } from "@/components/Button"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/Dialog"
import { deleteWorkspace } from "@/actions/workspaces"
import { StatusMessage, type Status } from "./StatusMessage"

/**
 * Type-the-name confirmation. Deleting a workspace takes every metric, keyword
 * and annotation scoped to it, and there is no undo. A plain "Are you sure?"
 * is not proportionate to that.
 */
export function DeleteWorkspaceButton({
  workspaceId,
  workspaceName,
}: {
  workspaceId: string
  workspaceName: string
}) {
  const [open, setOpen] = React.useState(false)
  const [confirm, setConfirm] = React.useState("")
  const [status, setStatus] = React.useState<Status>(null)
  const [pending, start] = React.useTransition()
  const router = useRouter()

  function remove() {
    start(async () => {
      const result = await deleteWorkspace(workspaceId)
      if (!result.ok) {
        setStatus(result)
        return
      }
      setOpen(false)
      router.push("/")
      router.refresh()
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive">
          Delete
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {workspaceName}?</DialogTitle>
          <DialogDescription className="mt-1">
            This removes every metric, content record, booked call, keyword,
            backlink snapshot, citation check and annotation belonging to this
            workspace. Global annotations, like algorithm updates, are kept.
            There is no undo.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4">
          <Label htmlFor="confirm-name">
            Type <span className="font-mono">{workspaceName}</span> to confirm
          </Label>
          <Input
            id="confirm-name"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="mt-1.5"
            autoComplete="off"
          />
        </div>

        <StatusMessage state={status} className="mt-3" />

        <DialogFooter className="mt-6">
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={confirm !== workspaceName}
            isLoading={pending}
            onClick={remove}
          >
            Delete permanently
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
