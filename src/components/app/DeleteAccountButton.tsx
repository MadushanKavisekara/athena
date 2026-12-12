import * as React from "react"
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
import { deleteMyAccount } from "@/actions/profile"
import { StatusMessage, type Status } from "./StatusMessage"

/**
 * Type-your-email confirmation. Deleting the account takes every workspace the
 * person owns with all of its data, and there is no undo.
 */
export function DeleteAccountButton({ email }: { email: string }) {
  const [open, setOpen] = React.useState(false)
  const [confirm, setConfirm] = React.useState("")
  const [status, setStatus] = React.useState<Status>(null)
  const [pending, start] = React.useTransition()

  function remove() {
    start(async () => {
      const result = await deleteMyAccount(confirm)
      if (!result.ok) {
        setStatus(result)
        return
      }
      // A full page load, so nothing from the deleted account stays on screen.
      window.location.assign("/login?deleted=1")
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive">Delete my account</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogDescription className="mt-1">
            This deletes every website you added, with all of its numbers, keywords, content, audits and notes, and
            removes Athena&apos;s saved access to your Google and Bing accounts. There is no undo.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4">
          <Label htmlFor="confirm-email">
            Type <span className="font-mono">{email}</span> to confirm
          </Label>
          <Input
            id="confirm-email"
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
            disabled={confirm.trim().toLowerCase() !== email}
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
