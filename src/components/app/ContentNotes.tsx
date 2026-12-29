import * as React from "react"
import { NOTES_MAX } from "@/lib/constants"
import { parseNotes, readableUrl } from "@/lib/noteText"
import { cx, focusRing } from "@/lib/utils"
import { quietField, useAutoGrow } from "./QuietField"

const PLACEHOLDER = "Add notes, links or feedback"
/** Long notes also save while typing, after a pause this long. */
const PAUSE_MS = 1500

function NoteLink({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={cx(
        "rounded-sm text-(--accent) underline decoration-(--accent)/35 underline-offset-[3px] hover:decoration-current dark:text-[color-mix(in_srgb,var(--accent)_72%,white)]",
        focusRing,
      )}
    >
      {readableUrl(href)}
    </a>
  )
}

function NotesText({ text }: { text: string }) {
  const blocks = React.useMemo(() => parseNotes(text), [text])
  if (!blocks.length) return <p className="text-(--muted-2)">{PLACEHOLDER}</p>
  return blocks.map((block, index) => {
    if (block.kind === "heading") {
      return (
        <p key={index} className="mt-[18px] font-medium text-(--fg) first:mt-0">
          {block.text}
        </p>
      )
    }
    if (block.kind === "links") {
      return (
        <ul key={index} className="mt-1.5 grid gap-2 leading-[22px] first:mt-0">
          {block.hrefs.map((href, i) => (
            <li key={i}>
              <NoteLink href={href} />
            </li>
          ))}
        </ul>
      )
    }
    return (
      <p key={index} className="mt-3.5 whitespace-pre-wrap first:mt-0">
        {block.parts.map((part, i) =>
          typeof part === "string" ? part : <NoteLink key={i} href={part.href} />,
        )}
      </p>
    )
  })
}

function NotesEditor({
  value,
  onSave,
  onDone,
}: {
  value: string
  onSave: (text: string) => void
  onDone: () => void
}) {
  const [text, setText] = React.useState(value)
  const ref = useAutoGrow(text)
  const sent = React.useRef(value)
  const timer = React.useRef<number | undefined>(undefined)

  React.useEffect(() => {
    const box = ref.current
    box?.focus({ preventScroll: true })
    box?.setSelectionRange(box.value.length, box.value.length)
    return () => window.clearTimeout(timer.current)
  }, [ref])

  function save(next: string) {
    window.clearTimeout(timer.current)
    if (next.trim() === sent.current.trim()) return
    sent.current = next
    onSave(next)
  }

  return (
    <textarea
      ref={ref}
      aria-label="Notes"
      value={text}
      maxLength={NOTES_MAX}
      placeholder={PLACEHOLDER}
      onChange={(event) => {
        const next = event.target.value
        setText(next)
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => save(next), PAUSE_MS)
      }}
      onBlur={(event) => {
        save(event.target.value)
        // Switching to another window also blurs the box, but it stays the
        // active element: keep it open so a copied link can be pasted in.
        if (document.activeElement !== event.target) onDone()
      }}
      className={cx(quietField, "min-h-[180px] p-2 text-[15px] leading-[25px]")}
    />
  )
}

/** A blog's notes: easy to read, with working links, and a click to edit. */
export function ContentNotes({
  value,
  onSave,
}: {
  value: string
  onSave: (text: string) => void
}) {
  const [editing, setEditing] = React.useState(false)

  return (
    <section aria-label="Notes">
      <div className="mb-1 mt-[22px] flex min-h-7 items-center justify-between">
        <h3 className="text-[13px] leading-4 text-(--muted)">Notes</h3>
        <button
          type="button"
          // Keeps the focus in the box, so this click is what finishes editing.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setEditing(!editing)}
          className={cx(
            "-mr-[9px] rounded-[7px] px-[9px] py-[3px] text-[13px] leading-5 text-(--fg-3) hover:bg-(--ink)/[0.06] hover:text-(--fg)",
            focusRing,
          )}
        >
          {editing ? "Done" : "Edit"}
        </button>
      </div>
      {editing ? (
        <NotesEditor value={value} onSave={onSave} onDone={() => setEditing(false)} />
      ) : (
        // The Edit button above does the same for the keyboard.
        <div
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) return
            if (window.getSelection()?.toString()) return
            setEditing(true)
          }}
          className="-mx-2 cursor-text rounded-lg border border-transparent p-2 text-[15px] leading-[25px] text-(--fg-2) transition-colors [overflow-wrap:anywhere] hover:bg-(--ink)/[0.045]"
        >
          <NotesText text={value} />
        </div>
      )}
    </section>
  )
}
