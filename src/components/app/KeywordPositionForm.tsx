
import * as React from "react"
import { RiAddLine } from "@remixicon/react"
import { Button } from "@/components/Button"
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/Dialog"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { saveKeywordPosition } from "@/actions/keywords"
import { StatusMessage } from "./StatusMessage"

function KeywordPositionForm({ workspaceId, defaultDate, onSaved }: {
  workspaceId: string
  defaultDate: string
  onSaved: () => void
}) {
  const [state, action, pending] = React.useActionState(saveKeywordPosition, null)

  React.useEffect(() => {
    if (state?.ok) onSaved()
  }, [state, onSaved])

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <div>
        <Label htmlFor="rank-keyword">Keyword</Label>
        <Input id="rank-keyword" name="keyword" placeholder="seo reporting" className="mt-1.5" required />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="rank-date">Checked date</Label>
          <Input id="rank-date" name="date" type="date" defaultValue={defaultDate} className="mt-1.5" required />
        </div>
        <div>
          <Label htmlFor="rank-position">Position</Label>
          <Input id="rank-position" name="position" type="number" min="1" step="any" placeholder="12.4" className="mt-1.5" required />
        </div>
      </div>
      <div>
        <Label htmlFor="rank-url">Ranking URL (optional)</Label>
        <Input id="rank-url" name="targetUrl" type="url" placeholder="https://example.com/page" className="mt-1.5" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="rank-volume">Monthly search volume (optional)</Label>
          <Input id="rank-volume" name="volume" type="number" min="0" step="1" className="mt-1.5" />
        </div>
        <div>
          <Label htmlFor="rank-difficulty">Difficulty (optional)</Label>
          <Input id="rank-difficulty" name="difficulty" type="number" min="0" max="100" step="1" className="mt-1.5" />
        </div>
      </div>
      <p className="text-xs text-(--fg-3)">
        Manual rankings are kept when you import another CSV for the same date.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" isLoading={pending}>Save position</Button>
        <StatusMessage state={state} />
      </div>
    </form>
  )
}

export function AddKeywordPositionDialog({ workspaceId, defaultDate }: {
  workspaceId: string
  defaultDate: string
}) {
  const [open, setOpen] = React.useState(false)
  const onSaved = React.useCallback(() => setOpen(false), [])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button><RiAddLine className="mr-1 size-4" aria-hidden />Add position</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto border-(--line-strong) bg-(--sunken) p-5 dark:bg-(--sunken) sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add keyword position</DialogTitle>
          <DialogDescription>
            A keyword can have one ranking per date. Saving it again corrects that position.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4">
          <KeywordPositionForm key={String(open)} workspaceId={workspaceId} defaultDate={defaultDate} onSaved={onSaved} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
