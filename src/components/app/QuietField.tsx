import * as React from "react"
import { cx } from "@/lib/utils"

/**
 * Fields that read as plain text until you point at them, for pages you mostly
 * read. They save when you leave them, so there is no button.
 *
 * The `!` marks beat the shared input styles in styles.css.
 */
export const quietField =
  "-mx-2 block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-lg border border-transparent! bg-transparent! px-2 py-[5px] text-sm leading-5 text-(--fg) outline-hidden transition-colors placeholder:text-(--muted-2) hover:bg-(--ink)/[0.045]! focus:border-(--accent)! focus:bg-(--input-bg)! focus:ring-0!"

/** Keeps a text box exactly as tall as its text. */
export function useAutoGrow(text: string) {
  const ref = React.useRef<HTMLTextAreaElement>(null)
  React.useLayoutEffect(() => {
    const fit = () => {
      const box = ref.current
      if (!box) return
      box.style.height = "auto"
      box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`
    }
    fit()
    window.addEventListener("resize", fit)
    return () => window.removeEventListener("resize", fit)
  }, [text])
  return ref
}

/** What is typed so far. A new saved value replaces it, unless you're typing. */
function useTyped(value: string) {
  const [typed, setTyped] = React.useState<string | null>(null)
  return { text: typed ?? value, typing: typed !== null, setTyped }
}

/** One line of meaning that wraps when it's long. Enter saves it. */
export function QuietText({
  label,
  value,
  display = value,
  placeholder,
  maxLength,
  required,
  className,
  onSave,
}: {
  label: string
  value: string
  /** What to show while it isn't being edited. */
  display?: string
  placeholder?: string
  maxLength?: number
  required?: boolean
  className?: string
  onSave: (value: string) => void
}) {
  const { text, typing, setTyped } = useTyped(value)
  const shown = typing ? text : display
  const ref = useAutoGrow(shown)
  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={label}
      value={shown}
      placeholder={placeholder}
      maxLength={maxLength}
      onFocus={() => setTyped(value)}
      onChange={(event) => setTyped(event.target.value.replace(/\n/g, " "))}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return
        event.preventDefault()
        event.currentTarget.blur()
      }}
      onBlur={() => {
        const next = text.trim()
        setTyped(null)
        if (next !== value && (next || !required)) onSave(next)
      }}
      className={cx(quietField, className)}
    />
  )
}

/** The same with suggestions, which only a one-line input can show. */
export function QuietInput({
  label,
  value,
  placeholder,
  maxLength,
  suggestions,
  onSave,
}: {
  label: string
  value: string
  placeholder?: string
  maxLength?: number
  suggestions: string[]
  onSave: (value: string) => void
}) {
  const { text, setTyped } = useTyped(value)
  const listId = React.useId()
  return (
    <>
      <input
        aria-label={label}
        title={value || undefined}
        value={text}
        placeholder={placeholder}
        maxLength={maxLength}
        list={listId}
        autoComplete="off"
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur()
        }}
        onBlur={() => {
          const next = text.trim()
          setTyped(null)
          if (next !== value) onSave(next)
        }}
        className={cx(quietField, "text-ellipsis")}
      />
      <datalist id={listId}>
        {suggestions.map((suggestion) => (
          <option key={suggestion} value={suggestion} />
        ))}
      </datalist>
    </>
  )
}

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

/** Reads as "12 Jan 2027". A click opens the calendar. */
export function QuietDate({
  label,
  value,
  onSave,
}: {
  label: string
  value: string
  onSave: (value: string) => void
}) {
  const ref = React.useRef<HTMLInputElement>(null)
  React.useEffect(() => {
    if (ref.current && ref.current !== document.activeElement) ref.current.value = value
  }, [value])
  return (
    <div className="group/date relative">
      <span
        aria-hidden
        className={cx(
          "-mx-2 block rounded-lg border border-transparent px-2 py-[5px] text-sm leading-5 transition-colors group-focus-within/date:invisible group-hover/date:bg-(--ink)/[0.045]",
          value ? "text-(--fg)" : "text-(--muted-2)",
        )}
      >
        {value ? DATE.format(new Date(`${value}T00:00:00Z`)) : "Add a date"}
      </span>
      <input
        ref={ref}
        type="date"
        aria-label={label}
        defaultValue={value}
        onChange={(event) => {
          const next = event.target.value
          // Typing a year passes through 0002, 0020 and 0202 on the way.
          if (next !== value && next >= "2000") onSave(next)
        }}
        onBlur={(event) => {
          // Cleared for good, not just while typing a new date.
          if (!event.target.value && value && !event.target.validity.badInput) onSave("")
          else event.target.value = value
        }}
        className={cx(
          quietField,
          "absolute inset-0 cursor-pointer opacity-0 focus:opacity-100 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0",
        )}
      />
    </div>
  )
}

export function QuietSelect<T extends string>({
  label,
  value,
  options,
  icon,
  onSave,
}: {
  label: string
  value: T
  options: readonly { id: T; label: string }[]
  icon?: React.ReactNode
  onSave: (value: T) => void
}) {
  return (
    <div className="relative">
      {icon && <span className="pointer-events-none absolute left-px top-[9px] z-10">{icon}</span>}
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onSave(event.target.value as T)}
        className={cx(
          quietField,
          "cursor-pointer appearance-none truncate bg-none! pr-7 [&>option]:bg-(--popover) [&>option]:text-(--fg)",
          icon && "pl-[30px]",
        )}
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none absolute right-0 top-2 size-4 text-(--dim)"
        aria-hidden
      >
        <path d="m5 6.5 3 3 3-3" />
      </svg>
    </div>
  )
}
