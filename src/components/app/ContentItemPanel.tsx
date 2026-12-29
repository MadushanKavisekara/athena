import * as React from "react"
import {
  RiArrowRightUpLine,
  RiCheckLine,
  RiCloseLine,
  RiDeleteBinLine,
} from "@remixicon/react"
import { updateContentItem } from "@/actions/content"
import type { BoardItem } from "@/db/outcomes"
import { CONTENT_KINDS, CONTENT_STATUSES, type ContentStatus } from "@/lib/constants"
import { readableUrl } from "@/lib/noteText"
import type { ContentChanges } from "@/lib/outcomes"
import { cx, focusRing } from "@/lib/utils"
import { ContentNotes } from "./ContentNotes"
import { useCustomFields } from "./CustomFields"
import { DeleteContentItemDialog } from "./DeleteContentItem"
import { QuietDate, QuietInput, QuietSelect, QuietText } from "./QuietField"
import { SidePanel } from "./SidePanel"
import { StageIcon } from "./StageIcon"

type Progress = "saving" | "saved" | null
type Failure = {
  changes: ContentChanges
  error: string
  /** The connection failed, so the same save may work a second time. */
  retry: boolean
  at: number
}

/** Clicking outside saves and closes at once; a failure this new hasn't been read. */
const UNREAD_MS = 1500

const merge = (a: ContentChanges | undefined, b: ContentChanges): ContentChanges => ({
  ...a,
  ...b,
  ...(a?.custom || b.custom ? { custom: { ...a?.custom, ...b.custom } } : {}),
})

/** The changes without the ones that `done` has just saved. */
function without(changes: ContentChanges, done: ContentChanges): ContentChanges {
  const left = Object.entries(changes).filter(
    ([key, value]) => key !== "custom" && done[key as keyof ContentChanges] !== value,
  )
  const custom = Object.entries(changes.custom ?? {}).filter(([id, value]) => done.custom?.[id] !== value)
  return { ...Object.fromEntries(left), ...(custom.length ? { custom: Object.fromEntries(custom) } : {}) }
}

/**
 * Saves each detail as it changes, one after another. What isn't saved yet
 * lives here, outside the panel, so closing it right after typing loses
 * nothing: a save that fails opens the blog again with the text still there.
 */
function useContentSaves(
  workspaceId: string,
  openId: string | null,
  onOpenChange: (id: string | null) => void,
) {
  const [unsaved, setUnsaved] = React.useState<Record<string, ContentChanges>>({})
  const [failures, setFailures] = React.useState<Record<string, Failure | undefined>>({})
  const [progress, setProgress] = React.useState<Progress>(null)
  const queue = React.useRef<Promise<void>>(Promise.resolve())
  const waiting = React.useRef(0)
  const open = React.useRef(openId)
  React.useEffect(() => {
    open.current = openId
  }, [openId])

  React.useEffect(() => {
    if (progress !== "saved") return
    const timer = window.setTimeout(() => setProgress(null), 2000)
    return () => window.clearTimeout(timer)
  }, [progress])

  function save(id: string, changes: ContentChanges) {
    setUnsaved((all) => ({ ...all, [id]: merge(all[id], changes) }))
    setProgress("saving")
    waiting.current++
    queue.current = queue.current.then(async () => {
      let error: string | null = null
      let retry = false
      try {
        const result = await updateContentItem(workspaceId, id, changes)
        if (!result.ok) error = result.error
      } catch {
        error = "Not saved. Check your connection and try again."
        retry = true
      }
      waiting.current--
      if (error === null) {
        setUnsaved((all) => ({ ...all, [id]: without(all[id] ?? {}, changes) }))
        setFailures((all) => {
          const failure = all[id]
          if (!failure) return all
          const redone = Object.keys(failure.changes).every((key) => key in changes)
          return redone ? { ...all, [id]: undefined } : all
        })
        if (!waiting.current) setProgress("saved")
      } else {
        const message = error
        // Closing may have let go of it already. Anything typed since stays.
        setUnsaved((all) => ({ ...all, [id]: merge(changes, all[id] ?? {}) }))
        setFailures((all) => ({
          ...all,
          [id]: { changes: merge(all[id]?.changes, changes), error: message, retry, at: Date.now() },
        }))
        if (!waiting.current) setProgress(null)
        // Someone reading another blog sees this one when they close it.
        if (!open.current) onOpenChange(id)
      }
    })
  }

  /** Closing a blog lets go of what couldn't be saved in it, once that was seen. */
  function close(id: string) {
    const failure = failures[id]
    if (failure && Date.now() - failure.at < UNREAD_MS) return
    if (failure) {
      setFailures((all) => ({ ...all, [id]: undefined }))
      setUnsaved((all) => ({ ...all, [id]: {} }))
    }
    const next = Object.keys(failures).find((other) => other !== id && failures[other]) ?? null
    // At once, as a save started by closing can fail before the next render.
    open.current = next
    onOpenChange(next)
  }

  return { unsaved, failures, progress, save, close }
}

function Field({
  label,
  action,
  children,
}: {
  label: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="grid grid-cols-[118px_minmax(0,1fr)] gap-x-4">
      <span className="py-1.5 text-[13px] leading-5 text-(--muted) [overflow-wrap:anywhere]">{label}</span>
      <div className="flex min-w-0 items-start gap-4">
        <div className="min-w-0 flex-1">{children}</div>
        {action}
      </div>
    </div>
  )
}

const iconButton = cx(
  "inline-flex size-8 items-center justify-center rounded-lg text-(--muted) transition-colors hover:bg-(--ink)/[0.06] hover:text-(--fg)",
  focusRing,
)

/** People paste addresses without the first part. */
const fullUrl = (text: string) => (!text || /^https?:\/\//i.test(text) ? text : `https://${text}`)

/**
 * One blog, in a sidebar next to the board or list: its notes to read, then its
 * details. Everything can be changed in place and saves by itself.
 */
export function ContentItemPanel({
  items,
  openId,
  onOpenChange,
  workspaceId,
  keywordOptions,
}: {
  items: BoardItem[]
  openId: string | null
  onOpenChange: (id: string | null) => void
  workspaceId: string
  keywordOptions: string[]
}) {
  const customFields = useCustomFields()
  const [deleting, setDeleting] = React.useState(false)
  const { unsaved, failures, progress, save, close: closeItem } = useContentSaves(
    workspaceId,
    openId,
    onOpenChange,
  )

  const item = items.find((candidate) => candidate.id === openId)
  if (!item) return null

  const pending = unsaved[item.id] ?? {}
  const failure = failures[item.id]
  const update = (changes: ContentChanges) => save(item.id, changes)

  const title = pending.title ?? item.title
  const status = pending.status ?? (item.status as ContentStatus)
  const url = pending.targetUrl ?? item.targetUrl ?? ""
  const blocked = pending.blocked ?? item.blocked
  const custom = { ...item.custom, ...pending.custom }

  function close() {
    if (!item) return
    // Leaving a field is what saves it, so leave the one being typed in.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    closeItem(item.id)
  }

  return (
    <SidePanel label={`Blog details: ${title}`} focusKey={item.id} onClose={close}>
          <div className="flex h-[52px] shrink-0 items-center gap-1 border-b border-(--line) pl-6 pr-3">
            <span className="text-[13px] text-(--muted)">Blog details</span>
            <span role="status" className="ml-auto mr-2 inline-flex items-center gap-[5px] text-[13px] text-(--fg-3)">
              {progress === "saving" && "Saving"}
              {progress === "saved" && !failure && (
                <>
                  <RiCheckLine className="size-3.5 text-(--good-text)" aria-hidden />
                  Saved
                </>
              )}
            </span>
            <button
              type="button"
              aria-label="Delete blog"
              title="Delete blog"
              onClick={() => setDeleting(true)}
              className={cx(iconButton, "hover:text-(--bad-text)")}
            >
              <RiDeleteBinLine className="size-[17px]" aria-hidden />
            </button>
            <button type="button" aria-label="Close" title="Close" onClick={close} className={iconButton}>
              <RiCloseLine className="size-[18px]" aria-hidden />
            </button>
          </div>

          {failure && (
            <div
              role="alert"
              className="flex shrink-0 items-center justify-between gap-3 border-b border-(--line) bg-(--bad)/10 px-6 py-2 text-[13px] text-(--bad-text)"
            >
              <span>{failure.error}</span>
              {failure.retry && (
                <button
                  type="button"
                  onClick={() => update(failure.changes)}
                  className={cx("shrink-0 rounded-sm font-medium underline underline-offset-2", focusRing)}
                >
                  Try again
                </button>
              )}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="px-6 pb-5 pt-5">
              <QuietText
                key={`title-${item.id}`}
                label="Blog title"
                value={title}
                maxLength={200}
                required
                onSave={(next) => update({ title: next })}
                className="py-[3px] text-[22px] font-semibold leading-[29px] tracking-[-0.012em]"
              />
              <ContentNotes
                key={`notes-${item.id}`}
                value={pending.notes ?? item.notes ?? ""}
                onSave={(notes) => update({ notes })}
              />
            </div>

            <div
              key={item.id}
              className="space-y-1 border-t border-(--line) px-6 pb-8 pt-4"
            >
              <Field label="Stage">
                <QuietSelect
                  label="Stage"
                  value={status}
                  options={CONTENT_STATUSES}
                  icon={<StageIcon status={status} />}
                  onSave={(next) => update({ status: next })}
                />
              </Field>
              <Field label="Due date">
                <QuietDate
                  label="Due date"
                  value={pending.plannedPublishDate ?? item.plannedPublishDate ?? ""}
                  onSave={(plannedPublishDate) => update({ plannedPublishDate })}
                />
              </Field>
              {status === "published" && (
                <Field label="Published date">
                  <QuietDate
                    label="Published date"
                    value={pending.publishedAt ?? item.publishedAt ?? ""}
                    onSave={(publishedAt) => update({ publishedAt })}
                  />
                </Field>
              )}
              <Field label="Target keyword">
                <QuietInput
                  label="Target keyword"
                  value={pending.targetKeyword ?? item.targetKeyword ?? ""}
                  placeholder="Add a keyword"
                  maxLength={200}
                  suggestions={keywordOptions}
                  onSave={(targetKeyword) => update({ targetKeyword })}
                />
              </Field>
              <Field
                label="Page URL"
                action={
                  item.targetUrl && (
                    <a
                      href={item.targetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={cx("inline-flex items-center gap-0.5 rounded-sm py-1.5 text-[13px] leading-5 text-(--fg-3) hover:text-(--fg)", focusRing)}
                    >
                      Open
                      <RiArrowRightUpLine className="size-3.5" aria-hidden />
                    </a>
                  )
                }
              >
                <QuietText
                  label="Page URL"
                  value={url}
                  display={readableUrl(url)}
                  placeholder="Add a link"
                  maxLength={500}
                  onSave={(next) => update({ targetUrl: fullUrl(next) })}
                  className="[overflow-wrap:break-word]"
                />
              </Field>
              <Field label="Type">
                <QuietSelect
                  label="Type"
                  value={pending.kind ?? (item.kind as (typeof CONTENT_KINDS)[number]["id"])}
                  options={CONTENT_KINDS}
                  onSave={(kind) => update({ kind })}
                />
              </Field>
              {customFields.map((field) => (
                <Field key={field.id} label={field.label}>
                  <QuietText
                    label={field.label}
                    value={custom[field.id] ?? ""}
                    placeholder="Empty"
                    maxLength={1000}
                    onSave={(next) => update({ custom: { [field.id]: next } })}
                  />
                </Field>
              ))}

              <div className="mt-3 border-t border-(--line) pt-4">
                <button
                  type="button"
                  role="switch"
                  aria-checked={blocked}
                  onClick={() => update({ blocked: !blocked })}
                  className={cx("flex w-full items-center justify-between rounded-md", focusRing)}
                >
                  Blocked
                  <span
                    aria-hidden
                    className={cx(
                      "relative h-[19px] w-8 rounded-full transition-colors",
                      blocked ? "bg-(--bad)" : "bg-(--ink)/[0.16]",
                    )}
                  >
                    <span
                      className={cx(
                        "absolute left-0.5 top-0.5 size-[15px] rounded-full bg-white shadow-xs transition-transform",
                        blocked && "translate-x-[13px]",
                      )}
                    />
                  </span>
                </button>
                {blocked && (
                  <QuietText
                    label="What is it waiting on?"
                    value={pending.blockedReason ?? item.blockedReason ?? ""}
                    placeholder="What is it waiting on?"
                    maxLength={300}
                    onSave={(blockedReason) => update({ blockedReason })}
                    className="mt-1.5 text-(--bad-text)"
                  />
                )}
              </div>
            </div>
          </div>

      <DeleteContentItemDialog
        item={item}
        workspaceId={workspaceId}
        open={deleting}
        onOpenChange={setDeleting}
      />
    </SidePanel>
  )
}
