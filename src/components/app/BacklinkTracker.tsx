
import { EditOnly, useCanEdit } from "@/components/app/Access"
import * as React from "react"
import { RiAddLine, RiDeleteBinLine, RiEditLine } from "@remixicon/react"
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
import { deleteBacklinkSnapshot, saveBacklinkSnapshot } from "@/actions/backlinks"
import type { BacklinkSnapshot } from "@/db/schema"
import { SourceBadge } from "./SourceBadge"
import { StatusMessage, type Status } from "./StatusMessage"

function SnapshotForm({
  workspaceId,
  snapshot,
  defaultDate,
  onSaved,
}: {
  workspaceId: string
  snapshot?: BacklinkSnapshot
  defaultDate: string
  onSaved: () => void
}) {
  const [state, action, pending] = React.useActionState(saveBacklinkSnapshot, null)

  React.useEffect(() => {
    if (state?.ok) onSaved()
  }, [state, onSaved])

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <div>
        <Label htmlFor="snapshot-date">Snapshot date</Label>
        <Input
          id="snapshot-date"
          name="date"
          type="date"
          defaultValue={snapshot?.date ?? defaultDate}
          readOnly={Boolean(snapshot)}
          className="mt-1.5"
          required
        />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="snapshot-domains">Referring domains</Label>
          <Input id="snapshot-domains" name="referringDomains" type="number" min="0" step="1"
            defaultValue={snapshot?.referringDomains ?? 0} className="mt-1.5" required />
        </div>
        <div>
          <Label htmlFor="snapshot-links">Total backlinks</Label>
          <Input id="snapshot-links" name="totalBacklinks" type="number" min="0" step="1"
            defaultValue={snapshot?.totalBacklinks ?? 0} className="mt-1.5" required />
        </div>
        <div>
          <Label htmlFor="snapshot-rating">Domain rating (optional)</Label>
          <Input id="snapshot-rating" name="domainRating" type="number" min="0" max="100" step="any"
            defaultValue={snapshot?.domainRating ?? ""} placeholder="0 to 100" className="mt-1.5" />
        </div>
        <div>
          <Label htmlFor="snapshot-new">New domains</Label>
          <Input id="snapshot-new" name="newDomains" type="number" min="0" step="1"
            defaultValue={snapshot?.newDomains ?? 0} className="mt-1.5" required />
        </div>
        <div>
          <Label htmlFor="snapshot-lost">Lost domains</Label>
          <Input id="snapshot-lost" name="lostDomains" type="number" min="0" step="1"
            defaultValue={snapshot?.lostDomains ?? 0} className="mt-1.5" required />
        </div>
      </div>
      <p className="text-xs text-(--fg-3)">
        One snapshot per date. Saving this date replaces its values and protects them from later CSV imports.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" isLoading={pending}>Save snapshot</Button>
        <StatusMessage state={state} />
      </div>
    </form>
  )
}

export function AddBacklinkDialog({
  workspaceId,
  defaultDate,
  snapshot,
}: {
  workspaceId: string
  defaultDate: string
  snapshot?: BacklinkSnapshot
}) {
  const [open, setOpen] = React.useState(false)
  const onSaved = React.useCallback(() => setOpen(false), [])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {snapshot ? (
          <Button variant="ghost" className="px-2" aria-label={`Edit snapshot for ${snapshot.date}`}>
            <RiEditLine className="size-4" aria-hidden />
          </Button>
        ) : (
          <Button><RiAddLine className="mr-1 size-4" aria-hidden />Add snapshot</Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto border-(--line-strong) bg-(--sunken) p-5 dark:bg-(--sunken) sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{snapshot ? "Edit backlink snapshot" : "Add backlink snapshot"}</DialogTitle>
          <DialogDescription>
            Record the totals from your backlink tool for a single date.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4">
          <SnapshotForm key={`${snapshot?.date ?? "new"}-${open}`} workspaceId={workspaceId}
            snapshot={snapshot} defaultDate={defaultDate} onSaved={onSaved} />
        </div>
      </DialogContent>
    </Dialog>
  )
}

function SnapshotRow({ snapshot, workspaceId }: { snapshot: BacklinkSnapshot; workspaceId: string }) {
  const canChange = useCanEdit()
  const [status, setStatus] = React.useState<Status>(null)
  const [pending, startTransition] = React.useTransition()

  function remove() {
    if (!window.confirm(`Remove the manual snapshot for ${snapshot.date}?`)) return
    startTransition(async () => setStatus(await deleteBacklinkSnapshot(workspaceId, snapshot.date)))
  }

  return (
    <tr className="border-b border-(--line) last:border-0">
      <td className="px-4 py-3 whitespace-nowrap text-(--fg)">{snapshot.date}</td>
      <td className="px-4 py-3 text-right tabular-nums">{snapshot.referringDomains.toLocaleString()}</td>
      <td className="px-4 py-3 text-right tabular-nums">{snapshot.totalBacklinks.toLocaleString()}</td>
      <td className="px-4 py-3 text-right tabular-nums">{snapshot.domainRating?.toFixed(1) ?? "-"}</td>
      <td className="px-4 py-3 text-right tabular-nums">{snapshot.newDomains.toLocaleString()}</td>
      <td className="px-4 py-3 text-right tabular-nums">{snapshot.lostDomains.toLocaleString()}</td>
      <td className="px-4 py-3"><SourceBadge sources={[snapshot.source === "csv" ? "csv" : "manual"]} /></td>
      {canChange && <td className="px-4 py-3 text-right">
        <div className="flex justify-end gap-1">
          <AddBacklinkDialog workspaceId={workspaceId} defaultDate={snapshot.date} snapshot={snapshot} />
          {snapshot.source === "manual" && (
            <Button variant="ghost" className="px-2 text-(--bad-text)" aria-label={`Delete snapshot for ${snapshot.date}`}
              isLoading={pending} onClick={remove}>
              <RiDeleteBinLine className="size-4" aria-hidden />
            </Button>
          )}
        </div>
        <StatusMessage state={status} className="mt-1 justify-end text-xs" />
      </td>}
    </tr>
  )
}

export function BacklinkSnapshotTable({ snapshots, workspaceId }: {
  snapshots: BacklinkSnapshot[]
  workspaceId: string
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm text-(--fg-3)">
        <thead className="border-b border-(--line) text-xs text-(--fg-3)">
          <tr>
            <th className="px-4 py-3 text-left font-medium">Date</th>
            <th className="px-4 py-3 text-right font-medium">Domains</th>
            <th className="px-4 py-3 text-right font-medium">Backlinks</th>
            <th className="px-4 py-3 text-right font-medium">Rating</th>
            <th className="px-4 py-3 text-right font-medium">New</th>
            <th className="px-4 py-3 text-right font-medium">Lost</th>
            <th className="px-4 py-3 text-left font-medium">Source</th>
            <EditOnly><th className="px-4 py-3 text-right font-medium">Actions</th></EditOnly>
          </tr>
        </thead>
        <tbody>{[...snapshots].reverse().map((snapshot) => (
          <SnapshotRow key={snapshot.id} snapshot={snapshot} workspaceId={workspaceId} />
        ))}</tbody>
      </table>
    </div>
  )
}
