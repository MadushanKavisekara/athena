
import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "@/lib/router/navigation"
import { RiDeleteBinLine, RiUploadLine } from "@remixicon/react"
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
import { deleteBingAiImport, importBingAiReport } from "@/actions/bingAi"
import { StatusMessage, type Status } from "./StatusMessage"

const dialogClass =
  "max-h-[calc(100vh-2rem)] overflow-y-auto border-(--line-strong) bg-(--sunken) p-5 dark:bg-(--sunken) sm:max-w-xl"

export function BingAiImportDialog({
  workspaceId,
  defaultFrom,
  defaultTo,
}: {
  workspaceId: string
  defaultFrom: string
  defaultTo: string
}) {
  const [open, setOpen] = React.useState(false)
  const [state, action, pending] = React.useActionState(
    async (prev: Status, formData: FormData) => {
      const result = await importBingAiReport(prev, formData)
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
          Upload Bing file
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Upload Bing AI citations</DialogTitle>
          <DialogDescription className="text-xs text-(--muted-2)">
            In Bing Webmaster Tools, open AI Performance, pick a date range,
            then Export and choose CSV. Either the pages view or the grounding
            queries view works.
          </DialogDescription>
        </DialogHeader>
        <form action={action} className="mt-4 space-y-4">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <div>
            <Label htmlFor="bing-ai-file">File</Label>
            <Input id="bing-ai-file" name="file" type="file" accept=".csv,text/csv" className="mt-1.5" required />
          </div>
          <fieldset>
            <legend className="text-sm font-medium text-(--fg) dark:text-(--fg)">
              Dates the file covers
            </legend>
            <div className="mt-1.5 grid grid-cols-2 gap-3">
              <Input name="periodFrom" type="date" defaultValue={defaultFrom} aria-label="From" required />
              <Input name="periodTo" type="date" defaultValue={defaultTo} aria-label="To" required />
            </div>
            <p className="mt-1.5 text-xs text-(--muted-2)">
              Use the same dates you picked in Bing. The file itself doesn&apos;t say.
            </p>
          </fieldset>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" isLoading={pending}>Upload</Button>
            <StatusMessage state={state} />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function BingAiImportPicker({
  active,
  options,
}: {
  active: string
  options: { id: string; label: string }[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  return (
    <SelectNative
      aria-label="Bing upload"
      value={active}
      className="h-9 w-auto text-xs"
      onChange={(e) => {
        const sp = new URLSearchParams(searchParams.toString())
        sp.set("bingUpload", e.target.value)
        router.push(`${pathname}?${sp.toString()}`, { scroll: false })
      }}
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </SelectNative>
  )
}

export function DeleteBingAiImportButton({
  workspaceId,
  importId,
}: {
  workspaceId: string
  importId: string
}) {
  const router = useRouter()
  const [pending, startTransition] = React.useTransition()
  return (
    <Button
      variant="ghost"
      className="px-2 text-xs text-(--muted-2) hover:text-(--bad-text)"
      isLoading={pending}
      onClick={() => {
        if (!window.confirm("Delete this Bing upload? You can upload the file again later.")) return
        startTransition(async () => {
          await deleteBingAiImport(workspaceId, importId)
          router.push("/ai-search")
          router.refresh()
        })
      }}
    >
      <RiDeleteBinLine className="mr-1 size-3.5" aria-hidden />
      Delete this upload
    </Button>
  )
}
