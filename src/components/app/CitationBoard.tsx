
import * as React from "react"
import { Button } from "@/components/Button"
import { Checkbox } from "@/components/Checkbox"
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
import { logCitationCheck } from "@/actions/citations"
import { AI_SOURCES } from "@/lib/constants"
import { StatusMessage } from "./StatusMessage"


function CitationForm({
  workspaceId,
  defaultDate,
  onSaved,
}: {
  workspaceId: string
  defaultDate: string
  onSaved?: () => void
}) {
  const [state, action, pending] = React.useActionState(logCitationCheck, null)
  const [wasCited, setWasCited] = React.useState(false)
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
        <Label htmlFor="citation-prompt">Question</Label>
        <Textarea
          id="citation-prompt"
          name="prompt"
          rows={2}
          placeholder="What is the best SEO reporting tool?"
          className="mt-1.5"
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="citation-platform">Assistant</Label>
          <SelectNative
            id="citation-platform"
            name="platform"
            defaultValue="chatgpt"
            className="mt-1.5"
          >
            {AI_SOURCES.map((source) => (
              <option key={source.id} value={source.id}>
                {source.name}
              </option>
            ))}
          </SelectNative>
        </div>
        <div>
          <Label htmlFor="citation-date">Checked date</Label>
          <Input
            id="citation-date"
            name="checkedAt"
            type="date"
            defaultValue={defaultDate}
            className="mt-1.5"
            required
          />
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm text-(--fg-2)">
        <Checkbox
          name="wasCited"
          checked={wasCited}
          onCheckedChange={(checked) => setWasCited(checked === true)}
        />
        The site was cited
      </label>

      {wasCited ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[120px_1fr]">
          <div>
            <Label htmlFor="citation-position">Position</Label>
            <Input
              id="citation-position"
              name="position"
              type="number"
              min={1}
              max={50}
              className="mt-1.5"
            />
          </div>
          <div>
            <Label htmlFor="citation-url">Cited URL</Label>
            <Input
              id="citation-url"
              name="citedUrl"
              type="url"
              placeholder="https://example.com/page"
              className="mt-1.5"
            />
          </div>
        </div>
      ) : (
        <div>
          <Label htmlFor="citation-competitors">Competitors cited</Label>
          <Input
            id="citation-competitors"
            name="competitorsCited"
            placeholder="Competitor names or URLs"
            className="mt-1.5"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" isLoading={pending}>
          Add check
        </Button>
        <StatusMessage state={state} />
      </div>
    </form>
  )
}

export function AddCitationDialog({
  workspaceId,
  defaultDate,
}: {
  workspaceId: string
  defaultDate: string
}) {
  const [open, setOpen] = React.useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          Log by hand
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100vh-2rem)] border-(--line-strong) bg-(--sunken) p-5 dark:bg-(--sunken) sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-base font-medium">
            Log a check by hand
          </DialogTitle>
          <DialogDescription className="sr-only">
            Record whether an AI assistant cited the site for a prompt.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4">
          <CitationForm
            workspaceId={workspaceId}
            defaultDate={defaultDate}
            onSaved={() => setOpen(false)}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}

