import { z } from "zod"
import { navigation, type NavGroup } from "@/app/siteConfig"

export const sidebarOrderSchema = z.object({
  sections: z.array(z.string().max(80)).max(20),
  items: z.record(z.string().max(80), z.array(z.string().max(200)).max(100)),
})

export type SidebarOrder = z.infer<typeof sidebarOrderSchema>

export function serializeSidebarOrder(groups: NavGroup[]): SidebarOrder {
  return {
    sections: groups.map((group) => group.id),
    items: Object.fromEntries(groups.map((group) => [group.id, group.items.map((item) => item.href)])),
  }
}

/** Keep new pages visible and discard stale or duplicate saved entries. */
export function resolveSidebarOrder(value: unknown): NavGroup[] {
  const parsed = sidebarOrderSchema.safeParse(value)
  const saved = parsed.success ? parsed.data : { sections: [], items: {} }
  const ids = [...new Set([...saved.sections, ...navigation.map((group) => group.id)])]
  return ids.flatMap((id) => {
    const group = navigation.find((candidate) => candidate.id === id)
    if (!group) return []
    const hrefs = [...new Set([...(saved.items[id] ?? []), ...group.items.map((item) => item.href)])]
    return [{ ...group, items: hrefs.flatMap((href) => {
      const item = group.items.find((candidate) => candidate.href === href)
      return item ? [item] : []
    }) }]
  })
}

/**
 * Pages that can't be turned off: Overview is where every "go back" lands.
 * Connections and imports live in Settings, which is always there.
 */
export const ALWAYS_ON_PAGES: readonly string[] = ["/"]

const ALL_PAGES = navigation.flatMap((group) => group.items)

export const hiddenPagesSchema = z.array(z.string().max(200)).max(100)

/** Keep only real pages that are allowed to be turned off, once each. */
export function resolveHiddenPages(value: unknown): string[] {
  const parsed = hiddenPagesSchema.safeParse(value)
  if (!parsed.success) return []
  return [...new Set(parsed.data)].filter((href) =>
    !ALWAYS_ON_PAGES.includes(href) && ALL_PAGES.some((item) => item.href === href))
}

/** The sidebar without turned-off pages, and without sections left empty. */
export function visibleGroups(groups: NavGroup[], hidden: readonly string[]): NavGroup[] {
  return groups
    .map((group) => ({ ...group, items: group.items.filter((item) => !hidden.includes(item.href)) }))
    .filter((group) => group.items.length > 0)
}

/** The turned-off page an address belongs to, including its sub-pages. */
export function turnedOffPage(pathname: string, hidden: readonly string[]) {
  return ALL_PAGES.find((item) =>
    hidden.includes(item.href) && (pathname === item.href || pathname.startsWith(`${item.href}/`)))
}
