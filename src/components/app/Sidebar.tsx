
import Link from "@/lib/router/link"
import { useEffect, useState } from "react"
import { useRouter as useTanstackRouter } from "@tanstack/react-router"
import { usePathname } from "@/lib/router/navigation"
import { GearIcon } from "./NavIcons"
import { NAV_ICONS } from "./navIconMap"
import { sidebarFooter, type NavGroup } from "@/app/siteConfig"
import { WorkspaceSwitcher, type SwitcherProps } from "./WorkspaceSwitcher"
import { onSaved } from "@/lib/rpc/client"
import { cx, focusRing } from "@/lib/utils"

export function Sidebar({
  switcher,
  groups,
}: {
  switcher: SwitcherProps
  groups: NavGroup[]
}) {
  const pathname = usePathname()
  // Highlight the clicked item at once, before the page arrives. The click is
  // remembered against the page it was made on and forgotten as soon as the
  // address changes, so Back never brings back a stale highlight.
  const [clicked, setClicked] = useState<{ href: string; from: string } | null>(null)
  if (clicked && clicked.from !== pathname) setClicked(null)
  const current = clicked?.from === pathname ? clicked.href : pathname
  const isActive = (href: string) =>
    href === "/" ? current === "/" : current.startsWith(href)
  useWarmPages(groups, switcher.active.slug)

  const onNavigate = (href: string) => (event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    setClicked({ href, from: pathname })
  }

  return (
    <nav className="flex h-full flex-col bg-(--bg)">
      {/* Exactly the top bar's height, so the two bottom lines meet. */}
      <div className="flex h-[52px] shrink-0 items-center border-b border-(--line) px-2">
        <WorkspaceSwitcher {...switcher} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {groups.map((group) => (
          <div key={group.section} className="px-2.5 pt-3.5 first:pt-5">
            <p className="px-1.5 pb-1.5 text-xs leading-[14px] font-medium text-(--dim)">
              {group.section}
            </p>
            <ul>
              {group.items.map((item) => {
                const Icon = NAV_ICONS[item.href as keyof typeof NAV_ICONS]
                return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate(item.href)}
                    aria-current={isActive(item.href) ? "page" : undefined}
                    className={cx(
                      "group flex items-center gap-[9px] rounded-lg px-2 py-1.5 text-sm leading-[17px]",
                      isActive(item.href)
                        ? "selected text-(--fg)"
                        : "text-(--fg-2) hover:bg-(--ink)/[0.04] hover:text-(--fg)",
                      focusRing,
                    )}
                  >
                    <Icon
                      className={cx(
                        "size-4 shrink-0 text-(--muted) group-hover:text-(--fg)",
                        isActive(item.href) && "text-(--fg)",
                      )}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate">{item.name}</span>
                  </Link>
                </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="shrink-0 border-t border-(--line) p-2.5">
        <Link
          href={sidebarFooter.href}
          onClick={onNavigate(sidebarFooter.href)}
          aria-current={isActive(sidebarFooter.href) ? "page" : undefined}
          className={cx(
            "group flex items-center gap-[9px] rounded-lg px-2 py-1.5 text-sm leading-[17px]",
            isActive(sidebarFooter.href)
              ? "selected text-(--fg)"
              : "text-(--fg-2) hover:bg-(--ink)/[0.04] hover:text-(--fg)",
            focusRing,
          )}
        >
          <GearIcon
            className={cx(
              "size-4 shrink-0 text-(--muted) group-hover:text-(--fg)",
              isActive(sidebarFooter.href) && "text-(--fg)",
            )}
            aria-hidden
          />
          <span className="min-w-0 flex-1 truncate">{sidebarFooter.name}</span>
        </Link>
      </div>
    </nav>
  )
}

/** The slower pages are loaded ahead at most this often for each website. */
const AHEAD_EVERY = 60 * 60 * 1000

/** Whether the slower pages are due, noting that they are now being loaded. */
function claimSlowPages(website: string) {
  try {
    const key = `loaded-ahead:${website}`
    if (Date.now() - Number(window.localStorage.getItem(key)) < AHEAD_EVERY) return false
    window.localStorage.setItem(key, String(Date.now()))
    return true
  } catch {
    return false
  }
}

/**
 * After the first page has settled, load the other pages' data in the
 * background, so the first click on each is instant too. The main pages go a
 * few at a time. The research explorers and the Website pages (which ask
 * PostHog, and it allows few questions at once) follow one by one, and only
 * once an hour: after that their copies answer (src/lib/pageCopies.ts).
 * Pages still fresh in the router's cache are skipped by the router itself.
 * A save makes every page out of date, so the main ones load again after it.
 */
function useWarmPages(groups: NavGroup[], website: string) {
  const router = useTanstackRouter()
  useEffect(() => {
    let cancelled = false
    const isSlow = (group: NavGroup, href: string) => group.id === "website" || href.startsWith("/research")
    const pick = (slow: boolean) => groups.flatMap((group) =>
      group.items.map((item) => item.href).filter((href) => isSlow(group, href) === slow))

    async function load(hrefs: string[], atOnce: number) {
      const queue = [...hrefs]
      await Promise.all(Array.from({ length: atOnce }, async () => {
        for (let href = queue.shift(); href && !cancelled; href = queue.shift()) {
          // A ready-made href stands in for a typed `to`, as in our Link.
          await router.preloadRoute({ href } as Parameters<typeof router.preloadRoute>[0]).catch(() => {})
        }
      }))
    }

    const hasIdle = typeof window.requestIdleCallback === "function"
    const idle = (fn: () => void) =>
      hasIdle ? window.requestIdleCallback(fn, { timeout: 1500 }) : globalThis.setTimeout(fn, 500)
    const handle = idle(async () => {
      await load([...pick(false), sidebarFooter.href], 3)
      if (!cancelled && claimSlowPages(website)) await load(pick(true), 1)
    })

    let again: ReturnType<typeof setTimeout> | undefined
    const stop = onSaved(() => {
      clearTimeout(again)
      again = setTimeout(() => void load(pick(false), 2), 8000)
    })
    return () => {
      cancelled = true
      stop()
      clearTimeout(again)
      if (hasIdle) window.cancelIdleCallback(handle as number)
      else globalThis.clearTimeout(handle as number)
    }
    // Once per website: the list of pages rarely changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [website])
}
