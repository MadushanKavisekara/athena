import { eq } from "drizzle-orm"
import { db } from "."
import { settings, workspaces } from "./schema"
import { resolveHiddenPages, resolveSidebarOrder, serializeSidebarOrder, sidebarOrderSchema, type SidebarOrder } from "@/lib/sidebarOrder"

const keyFor = (email: string) => `sidebar_order:${email.toLowerCase()}`

export async function getSidebarNavigation(email: string) {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, keyFor(email)))
  return resolveSidebarOrder(row?.value)
}

export async function saveSidebarOrder(email: string, order: SidebarOrder) {
  const value = serializeSidebarOrder(resolveSidebarOrder(sidebarOrderSchema.parse(order)))
  await db.insert(settings).values({ key: keyFor(email), value }).onConflictDoUpdate({ target: settings.key, set: { value } })
}

/** Pages turned off for one site. Unknown and always-on pages are dropped. */
export async function saveHiddenPages(workspaceId: string, hidden: string[]) {
  const value = resolveHiddenPages(hidden)
  await db.update(workspaces).set({ hiddenPages: value }).where(eq(workspaces.id, workspaceId))
  return value
}
