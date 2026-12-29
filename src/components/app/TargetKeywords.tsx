
import { useCanEdit } from "@/components/app/Access"
import { AiOverviewCell } from "./AiOverviewCheck"
import * as React from "react"
import Link from "@/lib/router/link"
import { RiAddLine, RiLayoutColumnLine, RiMore2Fill } from "@remixicon/react"
import { Button } from "@/components/Button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/Dialog"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu"
import { Input } from "@/components/Input"
import { Label } from "@/components/Label"
import { SelectNative } from "@/components/SelectNative"
import { Textarea } from "@/components/Textarea"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "@/components/Table"
import {
  addTargetKeywords,
  createBriefFromKeyword,
  removeTargetKeyword,
  updateTargetKeyword,
} from "@/actions/keywords"
import { KEYWORD_INTENTS, KEYWORD_PRIORITIES } from "@/lib/constants"
import { formatters } from "@/lib/format"
import { cx, focusRing } from "@/lib/utils"
import { useGrowingList } from "@/lib/useGrowingList"
import type { TargetKeyword } from "@/db/targets"
import type { CustomFieldRef } from "@/lib/tableImport"
import { BlockedTag, StatusTag } from "./ContentTracker"
import { StatusMessage, type Status } from "./StatusMessage"
import { CustomFieldInputs, useCustomFields } from "./CustomFields"
import { tagSizeClasses } from "./tagStyle"

const dialogClass =
  "max-h-[calc(100vh-2rem)] overflow-y-auto border-(--line-strong) bg-(--sunken) p-5 dark:bg-(--sunken) sm:max-w-xl"

const PRIORITY_TAG: Record<string, string> = {
  high: "border border-(--bad)/30 bg-(--bad)/10 text-(--bad-text)",
  medium: "border border-(--warn)/25 bg-(--warn)/10 text-(--warn-text)",
  low: "border border-(--raised) bg-(--ink)/[0.04] text-(--fg-3)",
}

function intentLabel(intent: string | null) {
  return KEYWORD_INTENTS.find((i) => i.id === intent)?.label ?? null
}

/* ------------------------------------------------------------------ */
/* Add                                                                 */
/* ------------------------------------------------------------------ */

function AddTargetKeywordsForm({
  workspaceId,
  clusters,
  onSaved,
}: {
  workspaceId: string
  clusters: string[]
  onSaved: () => void
}) {
  const [state, action, pending] = React.useActionState(addTargetKeywords, null)

  React.useEffect(() => {
    if (state?.ok) onSaved()
  }, [state, onSaved])

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <div>
        <Label htmlFor="target-keywords">Keywords</Label>
        <Textarea
          id="target-keywords"
          name="keywords"
          rows={6}
          placeholder={"design subscription\nunlimited graphic design\nbest design tool for startups"}
          className="mt-1.5"
          required
        />
        <p className="mt-1.5 text-xs text-(--muted-2)">One per line. You can paste a whole list.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <Label htmlFor="target-priority">Priority</Label>
          <SelectNative id="target-priority" name="priority" defaultValue="medium" className="mt-1.5">
            {KEYWORD_PRIORITIES.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </SelectNative>
        </div>
        <div>
          <Label htmlFor="target-intent">Search intent</Label>
          <SelectNative id="target-intent" name="intent" defaultValue="" className="mt-1.5">
            <option value="">Not set</option>
            {KEYWORD_INTENTS.map((i) => (
              <option key={i.id} value={i.id}>{i.label}</option>
            ))}
          </SelectNative>
        </div>
        <div>
          <Label htmlFor="target-cluster">Topic</Label>
          <Input
            id="target-cluster"
            name="cluster"
            list="target-clusters"
            autoComplete="off"
            placeholder="Optional"
            className="mt-1.5"
          />
          <datalist id="target-clusters">
            {clusters.map((c) => <option key={c} value={c} />)}
          </datalist>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" isLoading={pending}>Add keywords</Button>
        <StatusMessage state={state} />
      </div>
    </form>
  )
}

export function AddTargetKeywordsDialog({
  workspaceId,
  clusters,
}: {
  workspaceId: string
  clusters: string[]
}) {
  const [open, setOpen] = React.useState(false)
  const onSaved = React.useCallback(() => setOpen(false), [])
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <RiAddLine className="mr-1 size-4" aria-hidden />
          Add keywords
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Add target keywords</DialogTitle>
          <DialogDescription className="sr-only">
            Add keywords you want to write for.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4">
          <AddTargetKeywordsForm
            key={String(open)}
            workspaceId={workspaceId}
            clusters={clusters}
            onSaved={onSaved}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/* Edit                                                                */
/* ------------------------------------------------------------------ */

function EditTargetKeywordDialog({
  row,
  workspaceId,
  clusters,
  open,
  onOpenChange,
}: {
  row: TargetKeyword
  workspaceId: string
  clusters: string[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [state, action, pending] = React.useActionState(updateTargetKeyword, null)
  const id = row.id

  React.useEffect(() => {
    if (state?.ok) onOpenChange(false)
  }, [state, onOpenChange])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Edit keyword</DialogTitle>
          <DialogDescription className="sr-only">Update this target keyword.</DialogDescription>
        </DialogHeader>
        <form action={action} className="mt-4 space-y-4">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <input type="hidden" name="id" value={id} />
          <div>
            <Label htmlFor={`kw-text-${id}`}>Keyword</Label>
            <Input id={`kw-text-${id}`} name="keyword" defaultValue={row.keyword} className="mt-1.5" required />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor={`kw-priority-${id}`}>Priority</Label>
              <SelectNative id={`kw-priority-${id}`} name="priority" defaultValue={row.priority ?? "medium"} className="mt-1.5">
                {KEYWORD_PRIORITIES.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </SelectNative>
            </div>
            <div>
              <Label htmlFor={`kw-intent-${id}`}>Search intent</Label>
              <SelectNative id={`kw-intent-${id}`} name="intent" defaultValue={row.intent ?? ""} className="mt-1.5">
                <option value="">Not set</option>
                {KEYWORD_INTENTS.map((i) => (
                  <option key={i.id} value={i.id}>{i.label}</option>
                ))}
              </SelectNative>
            </div>
            <div>
              <Label htmlFor={`kw-cluster-${id}`}>Topic</Label>
              <Input
                id={`kw-cluster-${id}`}
                name="cluster"
                list={`kw-clusters-${id}`}
                autoComplete="off"
                defaultValue={row.cluster ?? ""}
                className="mt-1.5"
              />
              <datalist id={`kw-clusters-${id}`}>
                {clusters.map((c) => <option key={c} value={c} />)}
              </datalist>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor={`kw-volume-${id}`}>Monthly searches</Label>
              <Input id={`kw-volume-${id}`} name="volume" type="number" min="0" step="1" defaultValue={row.volume ?? ""} className="mt-1.5" />
            </div>
            <div>
              <Label htmlFor={`kw-kd-${id}`}>Difficulty (0 to 100)</Label>
              <Input id={`kw-kd-${id}`} name="difficulty" type="number" min="0" max="100" step="1" defaultValue={row.difficulty ?? ""} className="mt-1.5" />
            </div>
          </div>
          <div>
            <Label htmlFor={`kw-url-${id}`}>Existing page for this keyword (optional)</Label>
            <Input id={`kw-url-${id}`} name="targetUrl" type="url" defaultValue={row.targetUrl ?? ""} placeholder="https://example.com/blog/page" className="mt-1.5" />
            <p className="mt-1.5 text-xs text-(--muted-2)">If you add one, new blogs for this keyword start as a refresh.</p>
          </div>
          <div>
            <Label htmlFor={`kw-notes-${id}`}>Notes</Label>
            <Textarea id={`kw-notes-${id}`} name="notes" rows={2} defaultValue={row.notes ?? ""} className="mt-1.5" />
          </div>
          <CustomFieldInputs idPrefix={`kw-custom-${id}`} values={row.custom} />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" isLoading={pending}>Save changes</Button>
            <StatusMessage state={state} />
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/* Table                                                               */
/* ------------------------------------------------------------------ */

type Filter = "all" | "todo" | "active" | "published"

/** Which of your own fields show as list columns. Kept in this browser. */
function useShownColumns(workspaceId: string) {
  const key = `keyword-columns:${workspaceId}`
  const [ids, setIds] = React.useState<string[]>([])
  React.useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(key) ?? "[]")
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration
      if (Array.isArray(saved)) setIds(saved.filter((v) => typeof v === "string"))
    } catch {
      // A damaged saved value just means no extra columns.
    }
  }, [key])
  const update = React.useCallback(
    (next: string[]) => {
      setIds(next)
      window.localStorage.setItem(key, JSON.stringify(next))
    },
    [key],
  )
  return [ids, update] as const
}

export function TargetKeywordTable({
  rows,
  workspaceId,
  clusters,
}: {
  rows: TargetKeyword[]
  workspaceId: string
  clusters: string[]
}) {
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const customFields = useCustomFields()
  const [shownIds, setShownIds] = useShownColumns(workspaceId)
  const shown = customFields.filter((f) => shownIds.includes(f.id))

  const visible = rows.filter((row) => {
    if (query) {
      const haystack = `${row.keyword} ${row.cluster ?? ""}`.toLowerCase()
      if (!haystack.includes(query.toLowerCase())) return false
    }
    const stage = row.content?.status
    if (filter === "todo") return !stage
    if (filter === "active") return Boolean(stage && stage !== "published")
    if (filter === "published") return stage === "published"
    return true
  })

  const { rows: drawn, more, left } = useGrowingList(visible, `${workspaceId}\0${filter}\0${query}`)

  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "todo", label: "No blog yet" },
    { id: "active", label: "In progress" },
    { id: "published", label: "Published" },
  ]

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-(--line) px-4 py-3">
        <div
          role="group"
          aria-label="Filter keywords"
          className="inline-flex h-[34px] items-center gap-0.5 rounded-lg border border-(--line) bg-(--sunken) p-0.5"
        >
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cx(
                "flex h-full items-center rounded-md px-3 text-xs font-medium",
                filter === f.id
                  ? "selected text-(--fg)"
                  : "text-(--muted-2) hover:text-(--fg)",
                focusRing,
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        {customFields.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" className="ml-auto h-[34px] px-3 text-xs sm:order-last sm:ml-0">
                <RiLayoutColumnLine className="mr-1.5 size-4" aria-hidden />
                Columns{shown.length ? ` (${shown.length})` : ""}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Your fields</DropdownMenuLabel>
              {customFields.map((f) => (
                <DropdownMenuCheckboxItem
                  key={f.id}
                  checked={shownIds.includes(f.id)}
                  onSelect={(e) => e.preventDefault()}
                  onCheckedChange={(on) =>
                    setShownIds(on ? [...shownIds, f.id] : shownIds.filter((id) => id !== f.id))
                  }
                >
                  {f.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <Input
          type="search"
          aria-label="Search keywords"
          placeholder="Search keywords"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="ml-auto w-full sm:w-64"
        />
      </div>

      {visible.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-(--muted-2)">
          No keywords match.
        </p>
      ) : (
        <TableRoot>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell className="w-[32%]">Keyword</TableHeaderCell>
                <TableHeaderCell>Priority</TableHeaderCell>
                <TableHeaderCell>Intent</TableHeaderCell>
                <TableHeaderCell className="text-right">Searches</TableHeaderCell>
                <TableHeaderCell className="text-right" title="Difficulty, 0 to 100">KD</TableHeaderCell>
                <TableHeaderCell title="Average Google position and impressions, last 28 days of Search Console data">
                  On Google now
                </TableHeaderCell>
                <TableHeaderCell title="Whether Google's AI Overview for this search cites your site, at the last check">
                  AI Overview
                </TableHeaderCell>
                {shown.map((f) => (
                  <TableHeaderCell key={f.id} className="whitespace-nowrap">{f.label}</TableHeaderCell>
                ))}
                <TableHeaderCell>Blog</TableHeaderCell>
                <TableHeaderCell className="w-10"><span className="sr-only">Actions</span></TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {drawn.map((row) => (
                <TargetRow key={row.id} row={row} workspaceId={workspaceId} clusters={clusters} shown={shown} />
              ))}
            </TableBody>
          </Table>
          {left && <div ref={more} className="h-24" aria-hidden />}
        </TableRoot>
      )}
    </div>
  )
}

function TargetRow({
  row,
  workspaceId,
  clusters,
  shown,
}: {
  row: TargetKeyword
  workspaceId: string
  clusters: string[]
  shown: CustomFieldRef[]
}) {
  const canChange = useCanEdit("/keywords")
  const canStartBlog = useCanEdit("/keywords", "/content")
  const [editing, setEditing] = React.useState(false)
  const [status, setStatus] = React.useState<Status>(null)
  const [pending, startTransition] = React.useTransition()

  function startBlog() {
    startTransition(async () => {
      setStatus(await createBriefFromKeyword(workspaceId, row.id))
    })
  }
  function remove() {
    if (!window.confirm(`Remove "${row.keyword}" from your target keywords?`)) return
    startTransition(async () => {
      setStatus(await removeTargetKeyword(workspaceId, row.id))
    })
  }

  const intent = intentLabel(row.intent)

  return (
    <TableRow>
      <TableCell className="max-w-0">
        <span className="block truncate text-(--fg) dark:text-(--fg)" title={row.keyword}>
          {row.keyword}
        </span>
        {(row.cluster || row.notes) && (
          <span className="block truncate text-xs text-(--muted-2)" title={row.notes ?? undefined}>
            {row.cluster ?? row.notes}
          </span>
        )}
      </TableCell>
      <TableCell>
        {row.priority && (
          <span className={cx(tagSizeClasses, PRIORITY_TAG[row.priority])}>
            {KEYWORD_PRIORITIES.find((p) => p.id === row.priority)?.label}
          </span>
        )}
      </TableCell>
      <TableCell className="text-(--muted-2)">{intent ?? "-"}</TableCell>
      <TableCell className="text-right tabular-nums text-(--muted-2)">
        {row.volume == null ? "-" : formatters.compact(row.volume)}
      </TableCell>
      <TableCell className="text-right tabular-nums text-(--muted-2)">
        {row.difficulty ?? "-"}
      </TableCell>
      <TableCell>
        {row.search ? (
          <span className="tabular-nums">
            <span className="font-medium text-(--fg) dark:text-(--fg)">
              #{row.search.position.toFixed(0)}
            </span>
            <span className="ml-1.5 text-xs text-(--muted-2)">
              {formatters.compact(row.search.impressions)} views
            </span>
          </span>
        ) : (
          <span className="text-xs text-(--muted-2)">Not showing yet</span>
        )}
      </TableCell>
      <TableCell>
        <AiOverviewCell state={row.aiOverview} url={row.aiOverviewUrl} sources={row.aiOverviewSources} checkedAt={row.aiOverviewCheckedAt} />
      </TableCell>
      {shown.map((f) => (
        <TableCell key={f.id} className="max-w-48 truncate text-(--muted-2)" title={row.custom?.[f.id]}>
          {row.custom?.[f.id] || "-"}
        </TableCell>
      ))}
      <TableCell>
        {row.content ? (
          <Link
            href="/content"
            className={cx("inline-flex items-center gap-1.5 rounded-full", focusRing)}
            title={row.content.title}
          >
            <StatusTag status={row.content.status} />
            {row.content.blocked && <BlockedTag />}
          </Link>
        ) : !canStartBlog ? (
          <span className="text-xs text-(--muted-2)">Not started</span>
        ) : (
          <Button variant="secondary" className="h-7 px-2.5 text-xs" onClick={startBlog} isLoading={pending}>
            Start blog
          </Button>
        )}
        <StatusMessage state={status?.ok ? null : status} className="mt-1 text-xs" />
      </TableCell>
      <TableCell>
        {canChange && <>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`More actions for ${row.keyword}`}
              className={cx("rounded-md p-1 text-(--dim) hover:bg-(--ink)/[0.06] hover:text-(--fg)", focusRing)}
            >
              <RiMore2Fill className="size-4" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onSelect={() => setEditing(true)}>Edit</DropdownMenuItem>
            {row.content && canStartBlog && (
              <DropdownMenuItem onSelect={startBlog}>Start another blog</DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={remove} className="text-(--bad-text) dark:text-(--bad-text)">
              Remove
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <EditTargetKeywordDialog
          row={row}
          workspaceId={workspaceId}
          clusters={clusters}
          open={editing}
          onOpenChange={setEditing}
        />
        </>}
      </TableCell>
    </TableRow>
  )
}
