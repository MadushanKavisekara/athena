import * as React from "react"

const FIRST = 60
const STEP = 150

/**
 * Draws a long list a screenful at a time: the first rows at once, and more
 * as the person scrolls near the end. A table of a few thousand rows then
 * opens as fast as a short one. Put `more` on an element after the last row,
 * and pass a `view` that changes when the list shows something else (a new
 * search or filter), which starts it again from the top.
 */
export function useGrowingList<T>(items: T[], view = "") {
  const [shown, setShown] = React.useState({ view, count: FIRST })
  const count = shown.view === view ? shown.count : FIRST
  const left = items.length > count

  const more = React.useCallback((element: HTMLElement | null) => {
    if (!element || !left) return
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setShown({ view, count: count + STEP })
    }, { root: element.closest("main"), rootMargin: "1500px 0px" })
    watcher.observe(element)
    return () => watcher.disconnect()
  }, [left, view, count])

  return { rows: left ? items.slice(0, count) : items, more, left }
}
