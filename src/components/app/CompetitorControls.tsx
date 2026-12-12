
import * as React from "react"
import { useRouter } from "@/lib/router/navigation"
import { RiAddLine, RiCheckLine, RiDeleteBinLine, RiUploadLine } from "@remixicon/react"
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
import {
  addCompetitor,
  addGapTarget,
  removeCompetitor,
  uploadPositions,
} from "@/actions/competitors"
import { StatusMessage, type Status } from "./StatusMessage"

const dialogClass =
  "max-h-[calc(100vh-2rem)] overflow-y-auto border-(--line-strong) bg-(--sunken) p-5 dark:bg-(--sunken) sm:max-w-xl"

function useClosingAction(
  run: (prev: Status, formData: FormData) => Promise<Status>,
  setOpen: (open: boolean) => void,
) {
  return React.useActionState(async (prev: Status, formData: FormData) => {
    const result = await run(prev, formData)
    if (result?.ok) setOpen(false)
    return result
  }, null)
}

export function AddCompetitorDialog({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = React.useState(false)
  const [state, action, pending] = useClosingAction(addCompetitor, setOpen)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <RiAddLine className="mr-1 size-4" aria-hidden />
          Add competitor
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Add a competitor</DialogTitle>
          <DialogDescription className="text-xs text-(--muted-2)">
            A site you compete with in search. Upload its Semrush file afterwards.
          </DialogDescription>
        </DialogHeader>
        <form action={action} className="mt-4 space-y-4">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <div>
            <Label htmlFor="competitor-domain">Website</Label>
            <Input id="competitor-domain" name="domain" placeholder="rival.com" className="mt-1.5" required />
          </div>
          <div>
            <Label htmlFor="competitor-name">Name (optional)</Label>
            <Input id="competitor-name" name="name" placeholder="Rival Co" className="mt-1.5" />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" isLoading={pending}>Add</Button>
            <StatusMessage state={state} />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function UploadPositionsDialog({
  workspaceId,
  ownDomain,
  competitors,
  defaultDate,
}: {
  workspaceId: string
  ownDomain: string
  competitors: { id: string; domain: string }[]
  defaultDate: string
}) {
  const [open, setOpen] = React.useState(false)
  const [owner, setOwner] = React.useState(competitors[0]?.id ?? "self")
  const [state, action, pending] = useClosingAction(uploadPositions, setOpen)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <RiUploadLine className="mr-1 size-4" aria-hidden />
          Upload Semrush file
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Upload a Semrush file</DialogTitle>
          <DialogDescription className="text-xs text-(--muted-2)">
            In Semrush, open Organic Research, type the website, go to
            Positions, then Export and choose CSV.
          </DialogDescription>
        </DialogHeader>
        <form action={action} className="mt-4 space-y-4">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <div>
            <Label htmlFor="positions-owner">Whose file is this?</Label>
            <SelectNative
              id="positions-owner"
              name="owner"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              className="mt-1.5"
            >
              {competitors.map((c) => (
                <option key={c.id} value={c.id}>{c.domain}</option>
              ))}
              <option value="self">Your site ({ownDomain})</option>
            </SelectNative>
          </div>
          <div>
            <Label htmlFor="positions-file">File</Label>
            <Input id="positions-file" name="file" type="file" accept=".csv,text/csv" className="mt-1.5" required />
          </div>
          <div>
            <Label htmlFor="positions-date">Date of the data</Label>
            <Input id="positions-date" name="date" type="date" defaultValue={defaultDate} className="mt-1.5" />
            <p className="mt-1.5 text-xs text-(--muted-2)">
              Only used when the file has no date of its own. Semrush files usually do.
            </p>
          </div>
          {owner !== "self" && (
            <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <legend className="col-span-full text-xs text-(--muted-2)">
                Optional, from the top of Semrush Domain Overview
              </legend>
              <div>
                <Label htmlFor="positions-as">Authority Score</Label>
                <Input id="positions-as" name="authorityScore" inputMode="numeric" className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="positions-rd">Referring domains</Label>
                <Input id="positions-rd" name="referringDomains" inputMode="numeric" className="mt-1.5" />
              </div>
            </fieldset>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" isLoading={pending}>Upload</Button>
            <StatusMessage state={state} />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function RemoveCompetitorButton({
  workspaceId,
  competitorId,
  domain,
}: {
  workspaceId: string
  competitorId: string
  domain: string
}) {
  const router = useRouter()
  const [pending, startTransition] = React.useTransition()
  return (
    <Button
      variant="ghost"
      aria-label={`Remove ${domain}`}
      title={`Remove ${domain}`}
      className="size-7 p-0 text-(--muted-2) hover:text-(--bad-text)"
      isLoading={pending}
      onClick={() => {
        if (!window.confirm(`Remove ${domain} and its uploaded files?`)) return
        startTransition(async () => {
          await removeCompetitor(workspaceId, competitorId)
          router.refresh()
        })
      }}
    >
      <RiDeleteBinLine className="size-3.5" aria-hidden />
    </Button>
  )
}

export function AddTargetButton({
  workspaceId,
  keyword,
  volume,
  difficulty,
  isTarget,
}: {
  workspaceId: string
  keyword: string
  volume: number | null
  difficulty: number | null
  isTarget: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = React.useTransition()
  const [done, setDone] = React.useState(isTarget)
  if (done) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-(--good-text)">
        <RiCheckLine className="size-3.5" aria-hidden />
        Target
      </span>
    )
  }
  return (
    <Button
      variant="secondary"
      className="h-7 px-2 text-xs"
      isLoading={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await addGapTarget({ workspaceId, keyword, volume, difficulty })
          if (result.ok) setDone(true)
          router.refresh()
        })
      }
    >
      Add to targets
    </Button>
  )
}
