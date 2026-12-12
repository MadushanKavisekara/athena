// The site's entrance motion for pieces drawn inside the product windows:
// the same data-anim styles as the rest of the page (see global.css), with
// the element marking itself data-in once it scrolls into view.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"

export type Anim = "up" | "up-sm" | "up-lg" | "pop" | "settle" | "cursor"

export function Reveal({
  anim = "up",
  delay = 0,
  className,
  style,
  children,
}: {
  anim?: Anim
  /** Seconds after it comes into view. */
  delay?: number
  className?: string
  style?: CSSProperties
  children?: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setSeen(true)
        observer.disconnect()
      },
      { rootMargin: "0px 0px -8% 0px" },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return (
    <div
      ref={ref}
      data-anim={anim}
      data-in={seen ? "" : undefined}
      className={className}
      style={{ "--d": `${delay}s`, ...style } as CSSProperties}
    >
      {children}
    </div>
  )
}

/**
 * A multiplayer-style cursor: the notched black
 * arrow with a white outline and a soft shadow, no name tag.
 */
export function FigmaCursor() {
  return (
    <svg width="17" height="21" viewBox="0 0 17 21" fill="none" style={{ filter: "drop-shadow(0 1px 1.5px rgb(0 0 0 / 0.25))" }} aria-hidden="true">
      <path d="M1.5 1.5v18l5.92-5.15h7.08L1.5 1.5Z" fill="#000" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}
