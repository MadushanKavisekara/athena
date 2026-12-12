import "@tanstack/react-start/server-only"
import { decryptSecret } from "@/lib/google/crypto"
import { createResearchQuote, finishResearch, getSeoConnection, reserveResearch, type ResearchScope } from "@/db/seoResearch"
import { DataForSeoError, readAccount, type ApiCredentials } from "./api"
import { estimateCost, money, type ResearchInput, type ResearchPrices, type ResearchResult } from "./types"

export type PaidOutcome =
  | { ok: true; id: string; result: ResearchResult; costMicros: number | null }
  /** The price went up since the page showed it. Nothing was collected. */
  | { ok: false; error: string; priceMicros: number }
  | { ok: false; error: string }

/** The most one collection can cost under these rates. */
export function ceilingFor(prices: ResearchPrices, input: ResearchInput) {
  const estimate = estimateCost(prices[input.kind], input.limit)
  if (estimate === null) throw new DataForSeoError("Current pricing is unavailable for this dataset. No paid request was made.", 0)
  return estimate
}

/**
 * One paid collection, start to finish: re-read the account's rates, stop if
 * the price is above what was approved, reserve it against the daily limit,
 * collect once (never retried), then record the charge the provider reported.
 * A charge that can't be known keeps its reservation until it is reconciled.
 */
export async function runPaid(
  scope: ResearchScope,
  input: ResearchInput,
  approvedMicros: number,
  collect: (credentials: ApiCredentials, tag: string) => Promise<{ result: ResearchResult; costMicros: number | null; taskId?: string | null }>,
): Promise<PaidOutcome> {
  const connection = await getSeoConnection(scope)
  if (!connection?.encryptedCredentials) return { ok: false, error: "Connect your DataForSEO account in Settings, Integrations first." }
  const credentials = decryptSecret<ApiCredentials>(connection.encryptedCredentials)
  const account = await readAccount(credentials)
  const reservedMicros = ceilingFor(account.prices, input)
  if (reservedMicros > Math.round(account.balance * 1_000_000)) return { ok: false, error: "Your DataForSEO balance is too low for this check." }
  if (reservedMicros > approvedMicros) {
    return { ok: false, error: `The price is now up to ${money(reservedMicros)}. Click again to approve it.`, priceMicros: reservedMicros }
  }
  let quote: Awaited<ReturnType<typeof createResearchQuote>>
  let reservation: Awaited<ReturnType<typeof reserveResearch>>
  try {
    quote = await createResearchQuote(scope, input, reservedMicros, connection.revision, account)
    reservation = await reserveResearch(scope, quote.id)
  } catch (error) {
    // The daily limit, an expired estimate or a changed connection: nothing was charged.
    const readable = error instanceof Error && !/query|sql|database|credentials|ENCRYPTION|decrypt/i.test(error.message)
    return { ok: false, error: readable ? error.message : "The check could not start. Nothing was charged." }
  }
  if (reservation.alreadyStarted) return { ok: false, error: "This check was already submitted." }
  let response: Awaited<ReturnType<typeof collect>>
  try {
    response = await collect(reservation.credentials, quote.id)
  } catch (error) {
    const problem = error instanceof DataForSeoError ? error : new DataForSeoError("The check failed. Its charge is unknown.")
    await finishResearch(scope, quote.id, { costMicros: problem.costMicros, error: problem.message })
    return { ok: false, error: problem.message }
  }
  await finishResearch(scope, quote.id, { result: response.result, costMicros: response.costMicros, providerTaskId: response.taskId ?? null })
  return { ok: true, id: quote.id, result: response.result, costMicros: response.costMicros }
}
