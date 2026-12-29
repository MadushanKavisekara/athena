import * as React from "react"
import { Button } from "@/components/Button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/Dialog"
import { deleteContentItem } from "@/actions/content"
import type { BoardItem } from "@/db/outcomes"
import { StatusMessage, type Status } from "./StatusMessage"

const confirmDialogClass =
  "border-(--line-strong) bg-(--sunken) p-5 dark:bg-(--sunken) sm:max-w-md"

/**
 * Asks inside the app rather than with the browser's own popup, which some
 * browsers and app windows block or answer "no" to without showing it.
 */
function DeleteConfirm({
  item,
  workspaceId,
  onCancel,
  onDeleted,
}: {
  item: BoardItem
  workspaceId: string
  onCancel: () => void
  onDeleted: () => void
}) {
  const [state, setState] = React.useState<Status>(null)
  const [pending, startTransition] = React.useTransition()

  function remove() {
    startTransition(async () => {
      const result = await deleteContentItem(workspaceId, item.id)
      if (result.ok) onDeleted()
      else setState(result)
    })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-base font-medium">Delete this blog?</DialogTitle>
        <DialogDescription className="mt-2 text-sm text-(--fg-3)">
          &ldquo;{item.title}&rdquo; will be removed from the board. This
          can&rsquo;t be undone.
        </DialogDescription>
      </DialogHeader>
      <StatusMessage state={state} className="mt-4" />
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button variant="destructive" isLoading={pending} onClick={remove}>
          Delete blog
        </Button>
      </div>
    </>
  )
}

/** Opened from the board's card menu, the list's bin button and the blog's panel. */
export function DeleteContentItemDialog({
  item,
  workspaceId,
  open,
  onOpenChange,
}: {
  item: BoardItem
  workspaceId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const close = React.useCallback(() => onOpenChange(false), [onOpenChange])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={confirmDialogClass}>
        {open && (
          <DeleteConfirm
            item={item}
            workspaceId={workspaceId}
            onCancel={close}
            onDeleted={close}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
