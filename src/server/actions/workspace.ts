
import { requireUser } from "@/lib/auth/access"

import { cookies } from "@/server/request"
import { revalidatePath } from "@/server/request"
import { WORKSPACE_COOKIE } from "@/lib/workspace"
import { getWorkspaces } from "@/db/queries"

export async function setActiveWorkspace(slug: string) {
  await requireUser()
  if (!(await getWorkspaces()).some((workspace) => workspace.slug === slug)) throw new Error("Workspace not found.")
  const store = await cookies()
  store.set(WORKSPACE_COOKIE, slug, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  })
  revalidatePath("/", "layout")
}
