
import { EditOnly, useCanEdit } from "@/components/app/Access"
import * as React from "react"
import Link from "@/lib/router/link"
import {
  RiAddLine,
  RiArrowUpDownLine,
  RiDeleteBinLine,
} from "@remixicon/react"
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
import { saveContentItem } from "@/actions/content"
import {
  CONTENT_KINDS,
  CONTENT_STATUSES,
  NOTES_MAX,
  type ContentStatus,
} from "@/lib/constants"
import { cx, focusRing } from "@/lib/utils"
import type { BoardItem } from "@/db/outcomes"
import { DeleteContentItemDialog } from "./DeleteContentItem"
import { StatusMessage } from "./StatusMessage"
import { CustomFieldInputs } from "./CustomFields"
import { tagSizeClasses } from "./tagStyle"

export const STATUS_CLASS: Record<ContentStatus, string> = {
  planned: "bg-(--ink)/[0.06] text-(--fg-3)",
  research: "bg-(--chart-2)/12 text-(--chart-2-text)",
  writing: "bg-(--accent)/12 text-(--accent)",
  review: "bg-(--chart-3)/12 text-(--chart-3-text)",
  published: "bg-(--chart-5)/12 text-(--chart-5-text)",
}

export function statusLabel(status: string) {
  return CONTENT_STATUSES.find((option) => option.id === status)?.label ?? status
}

export function StatusTag({ status }: { status: string }) {
  return (
    <span className={cx(tagSizeClasses, STATUS_CLASS[status as ContentStatus])}>
      {statusLabel(status)}
    </span>
  )
}

const dialogClass =
  "max-h-[calc(100vh-2rem)] overflow-y-auto border-(--line-strong) bg-(--sunken) p-5 dark:bg-(--sunken) sm:max-w-xl"

function AddContentItemForm({
  workspaceId,
  defaultDate,
  keywordOptions,
  onSaved,
}: {
  workspaceId: string
  defaultDate: string
  keywordOptions: string[]
  onSaved: () => void
}) {
  const [state, action, pending] = React.useActionState(saveContentItem, null)
  const [status, setStatus] = React.useState<ContentStatus>("planned")
  const [blocked, setBlocked] = React.useState(false)

  React.useEffect(() => {
    if (state?.ok) onSaved()
  }, [onSaved, state])

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="workspaceId" value={workspaceId} />

      <div>
        <Label htmlFor="content-title-new">Blog title</Label>
        <Input
          id="content-title-new"
          name="title"
          placeholder="How to measure SEO pipeline impact"
          className="mt-1.5"
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="content-keyword-new">Target keyword</Label>
          <Input
            id="content-keyword-new"
            name="targetKeyword"
            list="content-keywords-new"
            autoComplete="off"
            placeholder="seo reporting"
            className="mt-1.5"
          />
          <datalist id="content-keywords-new">
            {keywordOptions.map((keyword) => (
              <option key={keyword} value={keyword} />
            ))}
          </datalist>
        </div>
        <div>
          <Label htmlFor="content-kind-new">Type</Label>
          <SelectNative
            id="content-kind-new"
            name="kind"
            defaultValue="new"
            className="mt-1.5"
          >
            {CONTENT_KINDS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </SelectNative>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="content-status-new">Stage</Label>
          <SelectNative
            id="content-status-new"
            name="status"
            value={status}
            onChange={(event) => setStatus(event.target.value as ContentStatus)}
            className="mt-1.5"
          >
            {CONTENT_STATUSES.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </SelectNative>
        </div>
        <div>
          <Label htmlFor="content-planned-new">Due date</Label>
          <Input
            id="content-planned-new"
            name="plannedPublishDate"
            type="date"
            className="mt-1.5"
          />
        </div>
      </div>

      {status === "published" && (
        <div>
          <Label htmlFor="content-published-new">Published date</Label>
          <Input
            id="content-published-new"
            name="publishedAt"
            type="date"
            defaultValue={defaultDate}
            className="mt-1.5"
          />
        </div>
      )}

      <div>
        <Label htmlFor="content-url-new">Page URL</Label>
        <Input
          id="content-url-new"
          name="targetUrl"
          type="url"
          placeholder="https://example.com/blog/article"
          className="mt-1.5"
        />
      </div>

      <div>
        <Label htmlFor="content-notes-new">Notes</Label>
        <Textarea
          id="content-notes-new"
          name="notes"
          rows={6}
          maxLength={NOTES_MAX}
          placeholder="Brief link, feedback, or anything to remember"
          className="mt-1.5"
        />
      </div>

      <CustomFieldInputs idPrefix="content-custom-new" />

      <div className="rounded-lg border border-(--line) p-3">
        <label className="flex items-center gap-2 text-sm text-(--fg) dark:text-(--fg)">
          <input
            type="checkbox"
            name="blocked"
            checked={blocked}
            onChange={(event) => setBlocked(event.target.checked)}
            className="size-4 rounded border-(--line-strong) bg-transparent text-(--bad-text) focus:ring-(--bad)"
          />
          Blocked
        </label>
        {blocked && (
          <Input
            name="blockedReason"
            aria-label="What is it waiting on?"
            placeholder="What is it waiting on?"
            className="mt-2"
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" isLoading={pending}>
          Add blog
        </Button>
        <StatusMessage state={state} />
      </div>
    </form>
  )
}

export function AddContentItemDialog({
  workspaceId,
  defaultDate,
  keywordOptions,
}: {
  workspaceId: string
  defaultDate: string
  keywordOptions: string[]
}) {
  const [open, setOpen] = React.useState(false)
  const onSaved = React.useCallback(() => setOpen(false), [])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <RiAddLine className="mr-1 size-4" aria-hidden />
          Add blog
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Add blog</DialogTitle>
          <DialogDescription className="sr-only">
            Add a blog to the writing board.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4">
          <AddContentItemForm
            key={String(open)}
            workspaceId={workspaceId}
            defaultDate={defaultDate}
            keywordOptions={keywordOptions}
            onSaved={onSaved}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}

type SortKey = "title" | "status" | "planned" | "published"

function ContentRow({
  item,
  workspaceId,
  isOpen,
  onOpen,
}: {
  item: BoardItem
  workspaceId: string
  isOpen: boolean
  onOpen: () => void
}) {
  const canChange = useCanEdit()
  const [deleting, setDeleting] = React.useState(false)

  return (
    <tr
      // The title is a button too, for the keyboard.
      onClick={(event) => {
        if (!canChange || deleting) return
        if ((event.target as HTMLElement).closest("a, button")) return
        if (window.getSelection()?.toString()) return
        onOpen()
      }}
      className={cx(
        "border-b border-(--line) transition-colors last:border-0",
        canChange && "cursor-pointer hover:bg-(--ink)/[0.025]",
        isOpen && "bg-(--sel-bg) hover:bg-(--sel-bg)",
      )}
    >
      <td className="px-4 py-3">
        {canChange ? (
          <button
            type="button"
            onClick={onOpen}
            className={cx("rounded-sm text-left font-medium text-(--fg)", focusRing)}
          >
            {item.title}
          </button>
        ) : (
          <p className="font-medium text-(--fg)">{item.title}</p>
        )}
        {item.targetKeyword && (
          <p className="mt-0.5 text-xs text-(--muted-2)">{item.targetKeyword}</p>
        )}
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusTag status={item.status} />
          {item.blocked && <BlockedTag />}
        </div>
      </td>
      <td className="px-4 py-3 text-sm text-(--fg-3) dark:text-(--fg-3)">
        {item.plannedPublishDate ?? "-"}
      </td>
      <td className="px-4 py-3 text-sm text-(--fg-3) dark:text-(--fg-3)">
        {item.publishedAt ?? "-"}
      </td>
      <td className="px-4 py-3">
        {item.targetUrl ? (
          <Link
            href={item.targetUrl}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-blue-600 hover:underline dark:text-(--accent)"
          >
            Open
          </Link>
        ) : (
          <span className="text-sm text-(--fg-3)">-</span>
        )}
      </td>
      {canChange && <td className="px-4 py-3 text-right">
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            className="px-2 text-(--bad-text) dark:text-(--bad-text)"
            aria-label={`Delete ${item.title}`}
            onClick={() => setDeleting(true)}
          >
            <RiDeleteBinLine className="size-4" aria-hidden />
          </Button>
          <DeleteContentItemDialog
            item={item}
            workspaceId={workspaceId}
            open={deleting}
            onOpenChange={setDeleting}
          />
        </div>
      </td>}
    </tr>
  )
}

export function BlockedTag({ reason }: { reason?: string | null }) {
  return (
    <span
      title={reason ?? undefined}
      className={cx(
        tagSizeClasses,
        "border border-(--bad)/30 bg-(--bad)/10 text-(--bad-text)",
      )}
    >
      Blocked
    </span>
  )
}

export function ContentTable({
  items,
  workspaceId,
  openId,
  onOpen,
}: {
  items: BoardItem[]
  workspaceId: string
  openId: string | null
  onOpen: (id: string) => void
}) {
  const [sortKey, setSortKey] = React.useState<SortKey>("status")
  const [ascending, setAscending] = React.useState(true)

  const sorted = React.useMemo(() => {
    const statusOrder: Record<string, number> = {
      writing: 0,
      review: 1,
      research: 2,
      planned: 3,
      published: 4,
    }
    return [...items].sort((a, b) => {
      let left: string | number = ""
      let right: string | number = ""
      if (sortKey === "title") {
        left = a.title.toLowerCase()
        right = b.title.toLowerCase()
      } else if (sortKey === "status") {
        left = statusOrder[a.status] ?? 99
        right = statusOrder[b.status] ?? 99
      } else if (sortKey === "planned") {
        left = a.plannedPublishDate ?? "9999-12-31"
        right = b.plannedPublishDate ?? "9999-12-31"
      } else {
        left = a.publishedAt ?? "0000-01-01"
        right = b.publishedAt ?? "0000-01-01"
      }
      const compared = left < right ? -1 : left > right ? 1 : 0
      return ascending ? compared : -compared
    })
  }, [ascending, items, sortKey])

  function sort(key: SortKey) {
    if (sortKey === key) setAscending((value) => !value)
    else {
      setSortKey(key)
      setAscending(true)
    }
  }

  if (items.length === 0) {
    return (
      <p className="px-4 py-10 text-center text-sm text-(--muted-2) dark:text-(--fg-3)">
        No blogs yet.
      </p>
    )
  }

  const heading = (label: string, key: SortKey) => (
    <button
      type="button"
      onClick={() => sort(key)}
      className="inline-flex items-center gap-1 hover:text-(--fg) dark:hover:text-(--fg)"
    >
      {label}
      <RiArrowUpDownLine className="size-3.5" aria-hidden />
    </button>
  )

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] text-left text-sm">
        <thead>
          <tr className="border-b border-(--line) text-xs font-medium text-(--muted-2) dark:border-(--line)">
            <th className="px-4 py-2">{heading("Blog", "title")}</th>
            <th className="px-4 py-2">{heading("Stage", "status")}</th>
            <th className="px-4 py-2">{heading("Due", "planned")}</th>
            <th className="px-4 py-2">{heading("Published", "published")}</th>
            <th className="px-4 py-2">URL</th>
            <EditOnly><th className="px-4 py-2 text-right">Actions</th></EditOnly>
          </tr>
        </thead>
        <tbody>
          {sorted.map((item) => (
            <ContentRow
              key={item.id}
              item={item}
              workspaceId={workspaceId}
              isOpen={item.id === openId}
              onOpen={() => onOpen(item.id)}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}
