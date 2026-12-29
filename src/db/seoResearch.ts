import { randomUUID } from "node:crypto"
import { and, desc, eq, gte, inArray, ne, or, sql, type SQL } from "drizzle-orm"
import { db } from "."
import { runBatch } from "./bulk"
import { seoDataConnections, seoResearchRuns } from "./schema"
import { decryptSecret, encryptSecret } from "../lib/google/crypto"
import type { ApiCredentials } from "../lib/dataforseo/api"
import { DEFAULT_AI_PRICES, type ConnectionSummary, type ResearchInput, type ResearchKind, type ResearchPrices, type ResearchResult, type ResearchView } from "../lib/dataforseo/types"

export type ResearchScope = { workspaceId: string; ownerEmail: string }
const owns = (scope: ResearchScope) => and(eq(seoDataConnections.workspaceId, scope.workspaceId), eq(seoDataConnections.ownerEmail, scope.ownerEmail))
const dayStart = () => new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`)
const budgetRows = (connectionId: string | SQL) => and(
  eq(seoResearchRuns.connectionId, connectionId), ne(seoResearchRuns.status, "quoted"),
  or(gte(seoResearchRuns.startedAt, dayStart()), eq(seoResearchRuns.status, "running"), eq(seoResearchRuns.status, "unknown")),
)
const charged = sql<number>`coalesce(sum(coalesce(${seoResearchRuns.costMicros}, ${seoResearchRuns.reservedMicros})), 0)`

export async function getSeoConnection(scope: ResearchScope) {
  const [row] = await db.select().from(seoDataConnections).where(owns(scope))
  return row ?? null
}

export async function getSeoSummary(scope: ResearchScope): Promise<ConnectionSummary> {
  const connection = db.select({ id: seoDataConnections.id }).from(seoDataConnections).where(owns(scope))
  const [row, [usage]] = await Promise.all([
    getSeoConnection(scope),
    db.select({ amount: charged }).from(seoResearchRuns).where(budgetRows(sql`(${connection})`)),
  ])
  return {
    connected: Boolean(row?.encryptedCredentials), login: row?.login ?? null, balance: row?.balance ?? null,
    dailyLimitMicros: row?.dailyLimitMicros ?? 1_000_000, usedMicros: usage?.amount ?? 0,
    checkedAt: row?.checkedAt?.toISOString() ?? null,
    available: Object.keys(row?.prices ?? {}) as ResearchKind[],
    // Connections saved before the AI tools existed have no rates for them yet.
    prices: row?.encryptedCredentials ? { ...DEFAULT_AI_PRICES, ...row.prices } : {},
  }
}

export async function saveSeoConnection(scope: ResearchScope, credentials: ApiCredentials, account: { balance: number; prices: ResearchPrices }, dailyLimitMicros: number) {
  const encryptedCredentials = encryptSecret(credentials)
  await db.insert(seoDataConnections).values({
    id: randomUUID(), ...scope, encryptedCredentials, login: credentials.login,
    ...account, dailyLimitMicros, checkedAt: new Date(),
  }).onConflictDoUpdate({
    target: [seoDataConnections.ownerEmail, seoDataConnections.workspaceId],
    set: { encryptedCredentials, login: credentials.login, ...account, dailyLimitMicros,
      revision: sql`${seoDataConnections.revision} + 1`, checkedAt: new Date() },
  })
}

export async function updateSeoLimit(scope: ResearchScope, dailyLimitMicros: number) {
  await db.update(seoDataConnections).set({ dailyLimitMicros }).where(owns(scope))
}

export async function disconnectSeo(scope: ResearchScope) {
  // Keep the ledger and saved results. Reconnection must not reset today's spending.
  await db.update(seoDataConnections).set({
    encryptedCredentials: null, login: null, balance: null, prices: {}, checkedAt: null,
    revision: sql`${seoDataConnections.revision} + 1`,
  }).where(owns(scope))
}

export async function createResearchQuote(scope: ResearchScope, input: ResearchInput, reservedMicros: number, revision: number, account: { balance: number; prices: ResearchPrices }) {
  const [connection] = await db.select().from(seoDataConnections).where(owns(scope))
  if (!connection?.encryptedCredentials || connection.revision !== revision) throw new Error("The connection changed. Request a new estimate.")
  if (reservedMicros > connection.dailyLimitMicros) throw new Error("This request exceeds your daily workspace limit.")
  const id = randomUUID()
  // A quote spends nothing; reserveResearch checks the revision again before it does.
  await runBatch([
    db.update(seoDataConnections).set({ ...account, checkedAt: new Date() }).where(eq(seoDataConnections.id, connection.id)),
    db.insert(seoResearchRuns).values({ id, connectionId: connection.id, input, reservedMicros, connectionRevision: revision }),
  ])
  return { id, reservedMicros, expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(), input }
}

/**
 * Reserves budget for a quoted request. The checks below give clear messages;
 * the final update repeats the budget and revision checks inside one
 * statement, which the database runs on its own, so two tabs or requests
 * can't both spend the last of the day's limit.
 */
export async function reserveResearch(scope: ResearchScope, id: string) {
  const [connection] = await db.select().from(seoDataConnections).where(owns(scope))
  if (!connection?.encryptedCredentials) throw new Error("Connect your DataForSEO account first.")
  const [run] = await db.select().from(seoResearchRuns).where(and(eq(seoResearchRuns.id, id), eq(seoResearchRuns.connectionId, connection.id)))
  if (!run) throw new Error("Research request not found.")
  if (run.status !== "quoted") return { alreadyStarted: true as const, id: run.id }
  if (run.connectionRevision !== connection.revision || Date.now() - run.createdAt.getTime() > 5 * 60_000) {
    throw new Error("This estimate has expired. Request a new estimate before collecting data.")
  }
  const [usage] = await db.select({ amount: charged }).from(seoResearchRuns).where(budgetRows(connection.id))
  if (usage.amount + run.reservedMicros > connection.dailyLimitMicros) {
    throw new Error("Your daily workspace limit has been reached. Running requests and unknown charges are included.")
  }
  if (connection.balance === null || Math.round(connection.balance * 1_000_000) < run.reservedMicros) {
    throw new Error("Your last checked DataForSEO balance is too low. Top up and request a new estimate.")
  }
  // Decrypt before marking a task running so a bad encryption key cannot consume a reservation.
  const credentials = decryptSecret<ApiCredentials>(connection.encryptedCredentials)
  const spent = db.select({ amount: charged }).from(seoResearchRuns).where(budgetRows(connection.id))
  const started = await db.update(seoResearchRuns).set({ status: "running", startedAt: new Date() }).where(and(
    eq(seoResearchRuns.id, id),
    eq(seoResearchRuns.status, "quoted"),
    sql`(${spent}) + ${run.reservedMicros} <= (select ${seoDataConnections.dailyLimitMicros} from ${seoDataConnections} where ${seoDataConnections.id} = ${connection.id} and ${seoDataConnections.revision} = ${run.connectionRevision})`,
  )).returning({ id: seoResearchRuns.id })
  if (!started.length) {
    const [now] = await db.select({ status: seoResearchRuns.status }).from(seoResearchRuns).where(eq(seoResearchRuns.id, id))
    if (now && now.status !== "quoted") return { alreadyStarted: true as const, id }
    throw new Error("Your daily workspace limit has been reached. Running requests and unknown charges are included.")
  }
  return { alreadyStarted: false as const, id, credentials, input: run.input }
}

export async function finishResearch(scope: ResearchScope, id: string, outcome: {
  costMicros: number | null; result?: ResearchResult; error?: string; providerTaskId?: string | null
}) {
  const connection = await getSeoConnection(scope)
  if (!connection) throw new Error("Connection not found.")
  await db.update(seoResearchRuns).set({
    status: outcome.costMicros === null ? "unknown" : outcome.error ? "error" : "complete",
    costMicros: outcome.costMicros, result: outcome.result ?? null, error: outcome.error ?? null,
    providerTaskId: outcome.providerTaskId ?? null, completedAt: new Date(),
  }).where(and(eq(seoResearchRuns.id, id), eq(seoResearchRuns.connectionId, connection.id), eq(seoResearchRuns.status, "running")))
}

export async function getResearchHistory(scope: ResearchScope) {
  const connection = await getSeoConnection(scope)
  if (!connection) return []
  return db.select({
    id: seoResearchRuns.id, input: seoResearchRuns.input, status: seoResearchRuns.status,
    costMicros: seoResearchRuns.costMicros, reservedMicros: seoResearchRuns.reservedMicros,
    savedName: seoResearchRuns.savedName, createdAt: seoResearchRuns.createdAt,
    error: seoResearchRuns.error,
    rowCount: sql<number | null>`json_array_length(${seoResearchRuns.result}, '$.rows')`,
  }).from(seoResearchRuns).where(and(eq(seoResearchRuns.connectionId, connection.id), ne(seoResearchRuns.status, "quoted"),
    // Tracker and keyword checks live on their own pages, not in Saved Research.
    sql`${seoResearchRuns.input}->>'kind' not in ('ai_answers', 'ai_overviews')`))
    .orderBy(desc(seoResearchRuns.createdAt)).limit(100)
}

export async function getResearchRun(scope: ResearchScope, id: string) {
  const [row] = await db.select({ run: seoResearchRuns }).from(seoResearchRuns)
    .innerJoin(seoDataConnections, eq(seoResearchRuns.connectionId, seoDataConnections.id))
    .where(and(owns(scope), eq(seoResearchRuns.id, id)))
  return row?.run ?? null
}

export async function saveResearchView(scope: ResearchScope, id: string, savedName: string, savedView: ResearchView) {
  const run = await getResearchRun(scope, id)
  if (!run?.result) throw new Error("Saved research not found.")
  await db.update(seoResearchRuns).set({ savedName, savedView }).where(and(eq(seoResearchRuns.id, id), eq(seoResearchRuns.connectionId, run.connectionId)))
}

/** A user can reconcile an interrupted request after checking the provider's usage ledger. */
export async function reconcileResearchCharge(scope: ResearchScope, id: string, costMicros: number) {
  if (!Number.isSafeInteger(costMicros) || costMicros < 0 || costMicros > 100_000_000) throw new Error("Enter a charge between $0 and $100.")
  const [connection] = await db.select().from(seoDataConnections).where(owns(scope))
  if (!connection) throw new Error("Connection not found.")
  const [run] = await db.select().from(seoResearchRuns).where(and(eq(seoResearchRuns.connectionId, connection.id), eq(seoResearchRuns.id, id)))
  if (!run || !["unknown", "running"].includes(run.status) || !run.startedAt) throw new Error("This request has no unresolved charge.")
  if (Date.now() - run.startedAt.getTime() < 2 * 60_000) throw new Error("Wait two minutes after collection before reconciling its charge.")
  // Only while still unresolved, so two tabs can't both settle it.
  await db.update(seoResearchRuns).set({ costMicros, status: run.result ? "complete" : "error", completedAt: new Date(),
    error: "Charge entered by you after checking DataForSEO usage. No request was retried." })
    .where(and(eq(seoResearchRuns.id, id), inArray(seoResearchRuns.status, ["unknown", "running"])))
}
