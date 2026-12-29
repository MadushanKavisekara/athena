
import { useAccess } from "@/components/app/Access"
import * as React from "react"
import { RiAddLine } from "@remixicon/react"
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
import { createAnnotation } from "@/actions/annotations"
import { ANNOTATION_TYPES } from "@/lib/constants"
import { StatusMessage } from "./StatusMessage"

export function AnnotationForm({
  workspaceId,
  workspaceName,
  defaultDate,
  onSaved,
}: {
  workspaceId: string
  workspaceName: string
  defaultDate: string
  onSaved?: () => void
}) {
  const mine = useAccess().role === "owner"
  const [state, action, pending] = React.useActionState(createAnnotation, null)
  const formRef = React.useRef<HTMLFormElement>(null)

  React.useEffect(() => {
    if (!state?.ok) return
    formRef.current?.reset()
    onSaved?.()
  }, [onSaved, state])

  return (
    <form ref={formRef} action={action} className="space-y-4">
      <input type="hidden" name="workspaceId" value={workspaceId} />

      <div>
        <Label htmlFor="title">What happened?</Label>
        <Input
          id="title"
          name="title"
          placeholder="Published the pricing page rewrite"
          className="mt-1.5"
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="ann-date">Date</Label>
          <Input
            id="ann-date"
            name="date"
            type="date"
            defaultValue={defaultDate}
            className="mt-1.5"
            required
          />
        </div>
        <div>
          <Label htmlFor="type">Type</Label>
          <SelectNative id="type" name="type" className="mt-1.5">
            {Object.entries(ANNOTATION_TYPES).map(([key, t]) => (
              <option key={key} value={key}>
                {t.label}
              </option>
            ))}
          </SelectNative>
        </div>
      </div>

      {mine && (
        <div>
          <Label htmlFor="scope">Applies to</Label>
          <SelectNative id="scope" name="scope" className="mt-1.5">
            <option value="workspace">{workspaceName} only</option>
            <option value="all">Every workspace, e.g. a Google update</option>
          </SelectNative>
        </div>
      )}

      <div>
        <Label htmlFor="description">Detail (optional)</Label>
        <Textarea
          id="description"
          name="description"
          rows={2}
          placeholder="Context you'll want six months from now"
          className="mt-1.5"
        />
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" isLoading={pending}>
          Add marker
        </Button>
        <p className="text-xs text-(--muted-2) dark:text-(--muted-2)">
          Appears on every time-series chart at this date.
        </p>
      </div>

      <StatusMessage state={state} />
    </form>
  )
}

export function AddAnnotationDialog({
  workspaceId,
  workspaceName,
  defaultDate,
}: {
  workspaceId: string
  workspaceName: string
  defaultDate: string
}) {
  const [open, setOpen] = React.useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <RiAddLine className="mr-1 size-4" aria-hidden />
          Add marker
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100vh-2rem)] border-(--line-strong) bg-(--sunken) p-5 dark:bg-(--sunken) sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Add marker</DialogTitle>
          <DialogDescription className="sr-only">
            Add a dated marker to the analytics charts.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4">
          <AnnotationForm
            workspaceId={workspaceId}
            workspaceName={workspaceName}
            defaultDate={defaultDate}
            onSaved={() => setOpen(false)}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
