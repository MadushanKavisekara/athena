
import { revalidatePath } from "@/server/request"
import { currentUser } from "@/lib/auth/users"
import { requireWorkspaceAccess } from "@/lib/auth/access"
import { saveHiddenPages, saveSidebarOrder } from "@/db/sidebar"
import { hiddenPagesSchema, resolveHiddenPages, sidebarOrderSchema, type SidebarOrder } from "@/lib/sidebarOrder"

export async function updateSidebarOrder(order: SidebarOrder) {
  const user = await currentUser()
  if (!user) return { ok: false as const, error: "Sign in to customize your sidebar." }
  const parsed = sidebarOrderSchema.safeParse(order)
  if (!parsed.success) return { ok: false as const, error: "The sidebar order is invalid. Reset it and try again." }
  try {
    await saveSidebarOrder(user.email, parsed.data)
    revalidatePath("/", "layout")
    return { ok: true as const }
  } catch {
    return { ok: false as const, error: "Your sidebar order could not be saved. Try again." }
  }
}

/** Replace the list of pages turned off for one site. */
export async function updateHiddenPages(workspaceId: string, hidden: string[]) {
  const parsed = hiddenPagesSchema.safeParse(hidden)
  if (!parsed.success) return { ok: false as const, error: "The list of turned-off pages is invalid. Reset it and try again." }
  try {
    await requireWorkspaceAccess(workspaceId)
    await saveHiddenPages(workspaceId, parsed.data)
    revalidatePath("/", "layout")
    return { ok: true as const }
  } catch {
    return { ok: false as const, error: "Your turned-off pages could not be saved. Try again." }
  }
}

/** Turn one page back on, from the note shown when it is opened directly. */
export async function turnPageBackOn(workspaceId: string, href: string) {
  try {
    const workspace = await requireWorkspaceAccess(workspaceId)
    await saveHiddenPages(workspaceId, resolveHiddenPages(workspace.hiddenPages).filter((page) => page !== href))
    revalidatePath("/", "layout")
    return { ok: true as const }
  } catch {
    return { ok: false as const, error: "The page could not be turned back on. Try again." }
  }
}
