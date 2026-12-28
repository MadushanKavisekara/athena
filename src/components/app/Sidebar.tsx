
import Link from "@/lib/router/link"
import { useEffect, useState } from "react"
import { useRouter as useTanstackRouter } from "@tanstack/react-router"
import { usePathname } from "@/lib/router/navigation"
import {
  AuditIcon,
  BookingIcon,
  BookmarkIcon,
  CalendarIcon,
  ChartIcon,
  DocIcon,
  GearIcon,
  GoogleIcon,
  KeyIcon,
  LinkIcon,
  PeopleIcon,
  PlayIcon,
  ResultsIcon,
  RouteIcon,
  SearchIcon,
  SparkIcon,
  SwordIcon,
} from "./NavIcons"
import { sidebarFooter, type NavGroup } from "@/app/siteConfig"
import { WorkspaceSwitcher } from "./WorkspaceSwitcher"
import { cx, focusRing } from "@/lib/utils"
import type { Workspace } from "@/db/schema"

const NAV_ICONS = {
  "/research/keywords": KeyIcon,
  "/research/competitors": SwordIcon,
  "/research/backlinks": LinkIcon,
  "/research/serp": ResultsIcon,
  "/research/ai-visibility": SparkIcon,
  "/research/saved": BookmarkIcon,
  "/": ChartIcon,
  "/organic": SearchIcon,
  "/ai-search": SparkIcon,
  "/visitors": PeopleIcon,
  "/journeys": RouteIcon,
  "/results": BookingIcon,
  "/recordings": PlayIcon,
  "/content": DocIcon,
  "/audits": AuditIcon,
  "/indexing": GoogleIcon,
  "/keywords": KeyIcon,
  "/competitors": SwordIcon,
  "/backlinks": LinkIcon,
  "/annotations": CalendarIcon,
  "/settings": GearIcon,
}

export function Sidebar({
  workspaces,
  active,
  groups,
}: {
  workspaces: Workspace[]
  active: Workspace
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
  useWarmPages(groups)

  const onNavigate = (href: string) => (event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    setClicked({ href, from: pathname })
  }

  return (
    <nav className="flex h-full flex-col bg-(--bg)">
      {/* Exactly the top bar's height, so the two bottom lines meet. */}
      <div className="flex h-[52px] shrink-0 items-center border-b border-(--line) px-2">
        <WorkspaceSwitcher workspaces={workspaces} active={active} />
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

/**
 * After the first page has settled, load the main pages' data in the
 * background, one at a time, so the first click on each is instant too. The
 * research explorers are left out (heavier, and rarely opened in a row), and
 * so are the Website pages: each asks PostHog, which allows few questions at once.
 * Pages still fresh in the router's cache are skipped by the router itself.
 */
function useWarmPages(groups: NavGroup[]) {
  const router = useTanstackRouter()
  useEffect(() => {
    let cancelled = false
    const hrefs = groups
      .filter((group) => group.id !== "website")
      .flatMap((group) => group.items.map((item) => item.href))
      .filter((href) => !href.startsWith("/research"))
    const hasIdle = typeof window.requestIdleCallback === "function"
    const idle = (fn: () => void) =>
      hasIdle ? window.requestIdleCallback(fn, { timeout: 3000 }) : globalThis.setTimeout(fn, 1500)
    const handle = idle(async () => {
      for (const href of hrefs) {
        if (cancelled) return
        // A ready-made href stands in for a typed `to`, as in our Link.
        await router.preloadRoute({ href } as Parameters<typeof router.preloadRoute>[0]).catch(() => {})
      }
    })
    return () => {
      cancelled = true
      if (hasIdle) window.cancelIdleCallback(handle as number)
      else globalThis.clearTimeout(handle as number)
    }
    // Once per sidebar: the list of pages rarely changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
