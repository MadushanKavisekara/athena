import { z } from "zod"
import { ACCESS_PAGES, cleanPages } from "@/lib/access"
import { requireUser, requireWorkspaceAccess } from "@/lib/auth/access"
import { clearPreview, writePreview } from "@/lib/auth/preview"
import { isSignupOpen } from "@/lib/auth/signup"
import { getAccount } from "@/lib/auth/users"
import { WORKSPACE_COOKIE } from "@/lib/workspace"
import { addMember, countMembers, MAX_MEMBERS, removeMember, setMemberAccess } from "@/db/members"
import { cookies, revalidatePath } from "@/server/request"
import type { ActionResult } from "./metrics"

/** Who can open a workspace, and what they see there. Only its owner can change this. */

const accessSchema = z.object({
  level: z.enum(["view", "edit"]),
  /** Null means every page. */
  pages: z.array(z.string().max(200)).max(100).transform(cleanPages)
    .refine((pages) => pages.length > 0, "Turn on at least one page.")
    // Every switch on today still means "only these": a page added later stays off.
    .nullable(),
})
export type AccessInput = z.input<typeof accessSchema>

const Email = z.email("Enter a full email address, like name@gmail.com.").max(254)
const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "Check the access and try again."

export async function inviteMember(workspaceId: string, address: string, input: AccessInput): Promise<ActionResult> {
  const me = await requireUser()
  const workspace = await requireWorkspaceAccess(workspaceId)
  const email = Email.safeParse(String(address).trim().toLowerCase())
  if (!email.success) return { ok: false, error: firstIssue(email.error) }
  const access = accessSchema.safeParse(input)
  if (!access.success) return { ok: false, error: firstIssue(access.error) }
  if (email.data === me.email) return { ok: false, error: "That's you. You already have access." }

  // Sharing a workspace never lets back in someone the installation's owner
  // removed, and while sign-up is closed only that owner can bring in new people.
  const account = await getAccount(email.data)
  if (account ? !account.active : me.role !== "owner" && !(await isSignupOpen())) {
    return {
      ok: false,
      error: me.role === "owner"
        ? "You removed this person from Athena. Approve them in People and sign-up first."
        : "This person can't sign in to Athena yet. Ask whoever runs it to approve them first.",
    }
  }
  if (await countMembers(workspaceId) >= MAX_MEMBERS) {
    return { ok: false, error: `You can share a website with up to ${MAX_MEMBERS} people. Remove someone first.` }
  }
  if (!(await addMember(workspaceId, email.data, access.data))) return { ok: false, error: `${email.data} already has access.` }
  revalidatePath("/settings/sharing")
  return { ok: true, message: `${email.data} can now open ${workspace.name}.` }
}

export async function changeMember(workspaceId: string, email: string, input: AccessInput): Promise<ActionResult> {
  await requireWorkspaceAccess(workspaceId)
  const access = accessSchema.safeParse(input)
  if (!access.success) return { ok: false, error: firstIssue(access.error) }
  if (!(await setMemberAccess(workspaceId, String(email), access.data))) return { ok: false, error: "This person no longer has access." }
  revalidatePath("/settings/sharing")
  return { ok: true, message: "Access saved." }
}

export async function removeMemberAccess(workspaceId: string, email: string): Promise<ActionResult> {
  await requireWorkspaceAccess(workspaceId)
  await removeMember(workspaceId, String(email))
  revalidatePath("/settings/sharing")
  return { ok: true, message: "Access removed." }
}

/** Shows the owner their own workspace as someone with this access sees it. Returns the page to open. */
export async function startPreview(workspaceId: string, label: string, input: AccessInput): Promise<ActionResult & { href?: string }> {
  const workspace = await requireWorkspaceAccess(workspaceId)
  const access = accessSchema.safeParse(input)
  if (!access.success) return { ok: false, error: firstIssue(access.error) }
  await writePreview({ workspaceId, label: String(label).slice(0, 254), ...access.data })
  const store = await cookies()
  store.set(WORKSPACE_COOKIE, workspace.slug, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" })
  revalidatePath("/", "layout")
  const first = access.data.pages?.[0] ?? ACCESS_PAGES[0].href
  return { ok: true, message: "Preview started.", href: first === "/research" ? "/research/saved" : first }
}

export async function endPreview() {
  await requireUser()
  await clearPreview()
  revalidatePath("/", "layout")
}
