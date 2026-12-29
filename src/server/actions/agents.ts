import { z } from "zod"
import { deleteAgentConnection, setAgentAccess } from "@/db/agents"
import { requireUser } from "@/lib/auth/access"
import { approveAuthorization, declineAuthorization, type AuthorizationParams } from "@/server/agents/oauth"
import { agentWebsites } from "@/server/agents/websites"
import { revalidatePath } from "@/server/request"
import type { ActionResult } from "./metrics"

/** The AI agents a person lets into Athena: approving, changing and disconnecting their own. */

const accessSchema = z.object({
  level: z.enum(["view", "edit"]),
  /** Null means every website. */
  workspaceIds: z.array(z.string().max(100)).max(500).nullable(),
})
export type AgentAccessInput = z.infer<typeof accessSchema>

/** Keeps only websites this person can open. A string is what's wrong. */
async function checkAccess(input: AgentAccessInput): Promise<AgentAccessInput | string> {
  const parsed = accessSchema.safeParse(input)
  if (!parsed.success) return "Check the access and try again."
  const { level, workspaceIds } = parsed.data
  if (!workspaceIds) return { level, workspaceIds: null }
  const mine = (await agentWebsites()).map(({ workspace }) => workspace.id)
  const chosen = mine.filter((id) => workspaceIds.includes(id))
  return chosen.length ? { level, workspaceIds: chosen } : "Turn on at least one website."
}

const STALE = "This request is no longer valid. Start again from your AI app."

/** Returns the address that takes the person back to their app. */
export async function approveAgent(params: AuthorizationParams, input: AgentAccessInput): Promise<{ ok: true; href: string } | { ok: false; error: string }> {
  await requireUser()
  const access = await checkAccess(input)
  if (typeof access === "string") return { ok: false, error: access }
  const href = await approveAuthorization(params ?? {}, access)
  return href ? { ok: true, href } : { ok: false, error: STALE }
}

export async function declineAgent(params: AuthorizationParams): Promise<{ ok: true; href: string } | { ok: false; error: string }> {
  await requireUser()
  const href = await declineAuthorization(params ?? {})
  return href ? { ok: true, href } : { ok: false, error: STALE }
}

export async function changeAgent(id: string, input: AgentAccessInput): Promise<ActionResult> {
  const user = await requireUser()
  const access = await checkAccess(input)
  if (typeof access === "string") return { ok: false, error: access }
  if (!(await setAgentAccess(String(id), user.email, access))) return { ok: false, error: "This agent is no longer connected." }
  revalidatePath("/settings/agents")
  return { ok: true, message: "Access saved." }
}

export async function disconnectAgent(id: string): Promise<ActionResult> {
  const user = await requireUser()
  const gone = await deleteAgentConnection(String(id), user.email)
  revalidatePath("/settings/agents")
  return { ok: true, message: gone ? `${gone.clientName} is disconnected.` : "It was already disconnected." }
}
