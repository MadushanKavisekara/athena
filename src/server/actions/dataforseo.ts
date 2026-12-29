
import { consumeRequestLimit, REQUEST_LIMITS } from "@/lib/requestLimits"
import { revalidatePath } from "@/server/request"
import { z } from "zod"
import { currentUser } from "@/lib/auth/users"
import { requirePageAccess, requireWorkspaceAccess } from "@/lib/auth/access"
import { getOpenWorkspace } from "@/lib/workspace"
import { decryptSecret } from "@/lib/google/crypto"
import { DataForSeoError, estimateMicros, fetchResearch, readAccount, type ApiCredentials } from "@/lib/dataforseo/api"
import { money, researchInputSchema, type ResearchInput } from "@/lib/dataforseo/types"
import { RESEARCH_PAGES } from "@/lib/researchNavigation"
import {
  createResearchQuote, disconnectSeo, finishResearch, getSeoConnection, reserveResearch,
  saveResearchView, saveSeoConnection, updateSeoLimit,
  reconcileResearchCharge,
} from "@/db/seoResearch"
import type { ActionResult } from "./metrics"

/**
 * The owner's DataForSEO account for the open workspace. Collecting data and
 * saving views is for anyone who can edit Research; the account itself, its
 * limit and its charges are for the owner.
 */
async function scopeFor(workspaceId: string, who: "owner" | "editor" = "owner") {
  const user = await currentUser()
  if (!user) throw new Error("Sign in to manage your SEO data.")
  const { workspace: open } = await getOpenWorkspace()
  if (!open || open.id !== workspaceId) throw new Error("The active workspace changed. Reload this page and try again.")
  const workspace = who === "owner" ? await requireWorkspaceAccess(workspaceId) : await requirePageAccess(workspaceId, "/research", "edit")
  await consumeRequestLimit("research-actions", user.email, REQUEST_LIMITS.actions)
  return { workspaceId: workspace.id, ownerEmail: workspace.ownerEmail }
}
const limitSchema = z.coerce.number().finite().min(0).max(100).transform((dollars) => Math.round(dollars * 1_000_000))
const message = (error: unknown) => error instanceof DataForSeoError ? error.message :
  error instanceof z.ZodError ? error.issues[0]?.message ?? "Check the entered values." :
  error instanceof Error && !/query|sql|database|credentials have|ENCRYPTION|decrypt/i.test(error.message)
    ? error.message : "The request could not be saved. Try again or check the server configuration."
function refresh() {
  revalidatePath("/settings/integrations")
  revalidatePath("/research")
  for (const page of RESEARCH_PAGES) revalidatePath(page.href)
}

export async function connectDataForSeo(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  try {
    const scope = await scopeFor(String(form.get("workspaceId") ?? ""))
    const credentials = z.object({
      login: z.string().trim().email().max(254), password: z.string().trim().min(1).max(500),
    }).parse({ login: form.get("login"), password: form.get("password") })
    const limit = limitSchema.parse(form.get("dailyLimit"))
    const account = await readAccount(credentials)
    await saveSeoConnection(scope, credentials, account, limit)
    refresh()
    return { ok: true, message: "Account connected. Open a Research tool and review a cost estimate before collecting data." }
  } catch (error) { return { ok: false, error: message(error) } }
}

export async function changeDataForSeoLimit(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  try {
    const scope = await scopeFor(String(form.get("workspaceId") ?? ""))
    await updateSeoLimit(scope, limitSchema.parse(form.get("dailyLimit")))
    refresh()
    return { ok: true, message: "Daily workspace limit saved. Set it to zero to pause new collections." }
  } catch (error) { return { ok: false, error: message(error) } }
}

export async function disconnectDataForSeo(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  try {
    const scope = await scopeFor(String(form.get("workspaceId") ?? ""))
    await disconnectSeo(scope)
    refresh()
    return { ok: true, message: "Credentials removed. Your saved research and spending history remain available." }
  } catch (error) { return { ok: false, error: message(error) } }
}

export type SearchState =
  | { ok: true; id: string; kind: ResearchInput["kind"]; message: string }
  /** The price went up since the page loaded. Nothing was collected. */
  | { ok: false; error: string; priceMicros: number; input: ResearchInput }
  | { ok: false; error: string }
  | null

/**
 * One click from the Search button. The button shows the most the search can
 * cost, and that is the approval: Athena re-reads the provider's rates and
 * collects only if the fresh estimate is no higher. Otherwise it stops and
 * returns the new price for the person to approve with another click.
 */
export async function searchDataForSeo(_prev: SearchState, form: FormData): Promise<SearchState> {
  try {
    const scope = await scopeFor(String(form.get("workspaceId") ?? ""), "editor")
    const input = researchInputSchema.parse(Object.fromEntries(form))
    const approvedMicros = z.coerce.number().int().min(0).catch(0).parse(form.get("approvedMicros"))
    const connection = await getSeoConnection(scope)
    if (!connection?.encryptedCredentials) throw new Error("Connect your DataForSEO account in Settings, Integrations first.")
    const credentials = decryptSecret<ApiCredentials>(connection.encryptedCredentials)
    const account = await readAccount(credentials)
    const reservedMicros = estimateMicros(account.prices[input.kind], input.limit)
    if (reservedMicros > Math.round(account.balance * 1_000_000)) throw new Error("Your DataForSEO balance is too low for this search.")
    if (reservedMicros > approvedMicros) {
      refresh()
      return { ok: false, error: `The price is now up to ${money(reservedMicros)}. Click Search again to approve it.`, priceMicros: reservedMicros, input }
    }
    const quote = await createResearchQuote(scope, input, reservedMicros, connection.revision, account)
    const reservation = await reserveResearch(scope, quote.id)
    if (reservation.alreadyStarted) return { ok: true, id: quote.id, kind: input.kind, message: "This search was already submitted." }
    // Keep provider failures separate from persistence failures. A failed save must
    // never trigger a second paid call or erase an uncertain charge.
    let response: Awaited<ReturnType<typeof fetchResearch>>
    try {
      response = await fetchResearch(reservation.credentials, reservation.input, quote.id)
    } catch (error) {
      const problem = error instanceof DataForSeoError ? error : new DataForSeoError("The search failed. Its charge is unknown.")
      await finishResearch(scope, quote.id, { costMicros: problem.costMicros, error: problem.message })
      refresh()
      return { ok: false, error: problem.message }
    }
    await finishResearch(scope, quote.id, { ...response, providerTaskId: response.taskId })
    refresh()
    return { ok: true, id: quote.id, kind: input.kind, message: `Saved ${response.result.rows.length} rows.` }
  } catch (error) { return { ok: false, error: message(error) } }
}

export async function bookmarkResearch(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  try {
    const scope = await scopeFor(String(form.get("workspaceId") ?? ""), "editor")
    const input = z.object({
      id: z.string().uuid(), name: z.string().trim().min(1).max(80), search: z.string().max(300),
      sort: z.string().max(30), direction: z.enum(["asc", "desc"]), pageUrl: z.string().max(2000),
      filters: z.string().max(2000).default("{}").transform((v, ctx) => {
        const parsed = z.record(z.string().max(30), z.string().max(100)).safeParse((() => { try { return JSON.parse(v) } catch { return null } })())
        if (!parsed.success || Object.keys(parsed.data).length > 10) { ctx.addIssue({ code: "custom", message: "Those filters could not be saved." }); return z.NEVER }
        return parsed.data
      }),
    }).parse(Object.fromEntries(form))
    await saveResearchView(scope, input.id, input.name, { search: input.search, sort: input.sort, direction: input.direction, pageUrl: input.pageUrl, filters: input.filters })
    refresh()
    return { ok: true, message: "View saved with these filters." }
  } catch (error) { return { ok: false, error: message(error) } }
}

export async function recordResearchCharge(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  try {
    const scope = await scopeFor(String(form.get("workspaceId") ?? ""))
    const id = z.string().uuid().parse(form.get("id"))
    if (form.get("verified") !== "on") throw new Error("Check the charge in your DataForSEO usage history first.")
    const amount = limitSchema.parse(form.get("cost"))
    await reconcileResearchCharge(scope, id, amount)
    refresh()
    return { ok: true, message: "Charge recorded and the reservation updated." }
  } catch (error) { return { ok: false, error: message(error) } }
}
