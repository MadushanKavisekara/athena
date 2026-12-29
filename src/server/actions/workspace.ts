
import { requireUser } from "@/lib/auth/access"

import { cookies } from "@/server/request"
import { revalidatePath } from "@/server/request"
import { getOpenWorkspace, WORKSPACE_COOKIE } from "@/lib/workspace"
import { clearPreview } from "@/lib/auth/preview"

export async function setActiveWorkspace(slug: string) {
  await requireUser()
  const { all, shared } = await getOpenWorkspace()
  if (![...all, ...shared.map((s) => s.workspace)].some((workspace) => workspace.slug === slug)) throw new Error("Workspace not found.")
  await clearPreview()
  const store = await cookies()
  store.set(WORKSPACE_COOKIE, slug, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  })
  revalidatePath("/", "layout")
}
