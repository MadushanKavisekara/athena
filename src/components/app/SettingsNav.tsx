import { useAccess } from "@/components/app/Access"
import { useEffect, useRef } from "react"
import Link from "@/lib/router/link"
import { usePathname } from "@/lib/router/navigation"
import { cx, focusRing } from "@/lib/utils"

type Section = { label: string; href: string; ownerOnly?: boolean; ownWorkspace?: boolean }

const GROUPS: { title: string; items: Section[] }[] = [
  {
    title: "This workspace",
    items: [
      { label: "General", href: "/settings" },
      { label: "Integrations", href: "/settings/integrations" },
      { label: "Import and enter data", href: "/settings/data" },
      { label: "Sharing", href: "/settings/sharing" },
    ],
  },
  {
    title: "Your account",
    items: [
      { label: "Profile", href: "/settings/profile" },
      { label: "Workspaces", href: "/settings/workspaces" },
      { label: "AI agents", href: "/settings/agents" },
      { label: "AI search", href: "/settings/ai", ownWorkspace: true },
      { label: "Sidebar", href: "/settings/sidebar", ownWorkspace: true },
    ],
  },
  {
    title: "Admin",
    items: [{ label: "People and sign-up", href: "/settings/people", ownerOnly: true }],
  },
]

/**
 * The Settings menu: a column on wide screens, a row of links that scrolls
 * sideways on phones. Each section is its own address, so links can point
 * straight at one.
 */
export function SettingsNav({ isOwner = false }: { isOwner?: boolean }) {
  const pathname = usePathname()
  const row = useRef<HTMLDivElement>(null)
  // On a phone the menu is one sideways row: bring the open section into view.
  useEffect(() => {
    const el = row.current
    if (!el || el.scrollWidth <= el.clientWidth) return
    const current = el.querySelector<HTMLElement>("[data-current]")
    if (!current) return
    const offset = current.getBoundingClientRect().left - el.getBoundingClientRect().left
    el.scrollLeft += offset - (el.clientWidth - current.offsetWidth) / 2
  }, [pathname])
  const isActive = (href: string) =>
    href === "/settings" ? pathname === "/settings" || pathname === "/settings/" : pathname.startsWith(href)
  // In a workspace someone shared, only what belongs to the person is left.
  const mine = useAccess().role === "owner"
  const groups = GROUPS
    .filter((group) => mine || group.title !== "This workspace")
    .map((group) => ({ ...group, items: group.items.filter((item) => (isOwner || !item.ownerOnly) && (mine || !item.ownWorkspace)) }))
    .filter((group) => group.items.length > 0)

  return (
    <nav aria-label="Settings sections" className="min-w-0">
      <div ref={row} className="relative -mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:block lg:space-y-4 lg:overflow-visible lg:px-0 lg:pb-0">
        {groups.map((group) => (
          <div key={group.title} className="contents lg:block">
            <p className="hidden px-2 pb-1.5 text-xs leading-[14px] font-medium text-(--dim) lg:block">{group.title}</p>
            <ul className="contents lg:block lg:space-y-0.5">
              {group.items.map((item) => (
                <li key={item.href} className="shrink-0">
                  <Link
                    href={item.href}
                    aria-current={isActive(item.href) ? "page" : undefined}
                    data-current={isActive(item.href) ? "" : undefined}
                    className={cx(
                      "block whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm leading-[17px]",
                      isActive(item.href)
                        ? "selected text-(--fg)"
                        : "text-(--fg-2) hover:bg-(--ink)/[0.04] hover:text-(--fg)",
                      focusRing,
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  )
}
