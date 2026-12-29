import * as React from "react"
import { createPortal } from "react-dom"
import { cx } from "@/lib/utils"

const SlotContext = React.createContext<HTMLElement | null>(null)

/** The app's frame gives pages a place on the right for a sidebar of their own. */
export const SidePanelSlot = SlotContext.Provider

/**
 * A sidebar on the right of the page. It takes its own space, so the page
 * beside it narrows and stays usable. A phone has no room for both, so there
 * it covers the page.
 */
export function SidePanel({
  label,
  focusKey,
  onClose,
  children,
}: {
  label: string
  /** Changes when the panel shows something else, to move the focus to it. */
  focusKey: string
  onClose: () => void
  children: React.ReactNode
}) {
  const slot = React.useContext(SlotContext)
  const ref = React.useRef<HTMLElement>(null)
  const opener = React.useRef<HTMLElement | null>(null)

  React.useEffect(() => {
    const panel = ref.current
    if (!panel) return
    const active = document.activeElement
    if (active instanceof HTMLElement && !panel.contains(active)) opener.current = active
    panel.focus({ preventScroll: true })
  }, [focusKey, slot])

  React.useEffect(() => {
    return () => {
      // Back to the card or row it was opened from, unless they moved on.
      if (document.activeElement === document.body) opener.current?.focus({ preventScroll: true })
    }
  }, [])

  const close = React.useEffectEvent(onClose)
  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const panel = ref.current
      if (event.key !== "Escape" || event.defaultPrevented || !panel) return
      // Menus and dialogs on top have the focus, and close themselves.
      const target = event.target as HTMLElement
      if (target !== document.body && !panel.contains(target)) return
      if (target.matches("textarea, input")) {
        target.blur()
        panel.focus({ preventScroll: true })
      } else {
        close()
      }
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [])

  if (!slot) return null
  return createPortal(
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      className={cx(
        "flex shrink-0 flex-col overflow-hidden bg-(--bg) text-sm text-(--fg) outline-hidden motion-safe:animate-side-panel-show",
        "max-[820px]:fixed max-[820px]:inset-0 max-[820px]:z-40",
        "min-[821px]:w-[clamp(400px,36vw,600px)] min-[821px]:border-l min-[821px]:border-(--line)",
      )}
    >
      {children}
    </aside>,
    slot,
  )
}
