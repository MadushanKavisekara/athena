import type { NavGroup } from "@/app/siteConfig"
import { GOALS, type GoalKind } from "./goals"

/** What a website has set up, which decides its pages in the Website section. */
export type WebsiteSetup = { connected: boolean; journeys: boolean; goal: GoalKind | null }

/**
 * The menu for one website. A page shows only once there is something to put
 * on it: visitors and recordings need PostHog, journeys a chosen button, and
 * the results page a chosen goal, whose name it takes.
 */
export function websitePages(groups: NavGroup[], setup: WebsiteSetup): NavGroup[] {
  const shows: Record<string, boolean> = {
    "/visitors": setup.connected,
    "/recordings": setup.connected,
    "/journeys": setup.connected && setup.journeys,
    "/results": setup.connected && setup.goal !== null,
  }
  return groups
    .map((group) => group.id !== "website" ? group : {
      ...group,
      items: group.items
        .filter((item) => shows[item.href] ?? true)
        .map((item) => (item.href === "/results" && setup.goal ? { ...item, name: GOALS[setup.goal].page } : item)),
    })
    .filter((group) => group.items.length > 0)
}
