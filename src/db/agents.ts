import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { and, desc, eq, exists, gt, isNotNull, isNull, lt, or } from "drizzle-orm"
import { db } from "./index"
import { runBatch } from "./bulk"
import { agentConnections, agentTokens } from "./schema"
import type { AccessLevel } from "@/lib/access"
import type { AgentActor } from "@/server/context"

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** How long the approval code, the working key and the renewal key last. */
export const CODE_LIFE = 5 * MINUTE
export const ACCESS_LIFE = HOUR
export const REFRESH_LIFE = 90 * DAY

/** An app that lost the answer, or asked twice at once, may renew again this soon. */
const RENEW_GRACE = MINUTE

const PREFIX = { code: "athena_code_", access: "athena_key_", refresh: "athena_renew_" } as const
type Kind = keyof typeof PREFIX

const hashOf = (token: string) => createHash("sha256").update(token).digest("base64url")

/** Only the hash is stored, so a copy of the database holds no usable key. */
function newToken(connectionId: string, kind: Kind, life: number) {
  const token = `${PREFIX[kind]}${randomBytes(32).toString("base64url")}`
  return { token, insert: db.insert(agentTokens).values({ hash: hashOf(token), connectionId, kind, expiresAt: new Date(Date.now() + life) }) }
}

type NewConnection = {
  email: string
  clientId: string
  clientName: string
  redirectUri: string
  codeChallenge: string
  level: AccessLevel
  workspaceIds: string[] | null
}

/** Saves an approval and returns the one-time code the app swaps for its keys. */
export async function createAgentConnection(details: NewConnection) {
  const id = `agent_${crypto.randomUUID()}`
  const code = newToken(id, "code", CODE_LIFE)
  await runBatch([
    // Approvals the app never picked up.
    db.delete(agentConnections).where(and(
      eq(agentConnections.email, details.email), isNull(agentConnections.connectedAt), lt(agentConnections.createdAt, new Date(Date.now() - HOUR)),
    )),
    db.insert(agentConnections).values({ id, ...details }),
    code.insert,
  ])
  return code.token
}

export async function deleteAgentConnection(id: string, email?: string) {
  const gone = await db.delete(agentConnections)
    .where(and(eq(agentConnections.id, id), email ? eq(agentConnections.email, email) : undefined))
    .returning({ clientName: agentConnections.clientName })
  return gone[0] ?? null
}

/** Returns false when the agent is no longer connected. */
export async function setAgentAccess(id: string, email: string, access: { level: AccessLevel; workspaceIds: string[] | null }) {
  const saved = await db.update(agentConnections).set(access)
    .where(and(eq(agentConnections.id, id), eq(agentConnections.email, email))).returning({ id: agentConnections.id })
  return saved.length > 0
}

async function issueKeys(connection: { id: string; connectedAt: Date | null }) {
  const access = newToken(connection.id, "access", ACCESS_LIFE)
  const refresh = newToken(connection.id, "refresh", REFRESH_LIFE)
  await runBatch([
    db.delete(agentTokens).where(and(eq(agentTokens.connectionId, connection.id), lt(agentTokens.expiresAt, new Date()))),
    access.insert,
    refresh.insert,
    ...(connection.connectedAt ? [] : [db.update(agentConnections).set({ connectedAt: new Date() }).where(eq(agentConnections.id, connection.id))]),
  ])
  return { access: access.token, refresh: refresh.token, expiresIn: ACCESS_LIFE / 1000 }
}

async function findToken(token: string, kind: Kind) {
  if (!token.startsWith(PREFIX[kind]) || token.length > 200) return null
  const [row] = await db.select({ token: agentTokens, connection: agentConnections }).from(agentTokens)
    .innerJoin(agentConnections, eq(agentConnections.id, agentTokens.connectionId))
    .where(and(eq(agentTokens.hash, hashOf(token)), eq(agentTokens.kind, kind), gt(agentTokens.expiresAt, new Date())))
  return row ?? null
}

/** Marks a one-time key as used. False when something else got there first. */
async function spendToken(hash: string) {
  const used = await db.update(agentTokens).set({ usedAt: new Date() })
    .where(and(eq(agentTokens.hash, hash), isNull(agentTokens.usedAt))).returning({ hash: agentTokens.hash })
  return used.length > 0
}

function provesChallenge(verifier: string, challenge: string) {
  const expected = Buffer.from(challenge)
  const received = Buffer.from(createHash("sha256").update(verifier).digest("base64url"))
  return expected.length === received.length && timingSafeEqual(expected, received)
}

/** Swaps the one-time code for keys. Null when anything about it is off. */
export async function redeemCode(input: { code: string; clientId: string; redirectUri: string; verifier: string }) {
  const found = await findToken(input.code, "code")
  if (!found) return null
  const { connection } = found
  const genuine = connection.clientId === input.clientId && connection.redirectUri === input.redirectUri &&
    provesChallenge(input.verifier, connection.codeChallenge)
  if (!genuine || !(await spendToken(found.token.hash))) {
    // A code tried twice, or by another app, has leaked: end it all.
    await deleteAgentConnection(connection.id)
    return null
  }
  return { email: connection.email, ...(await issueKeys(connection)) }
}

/** Swaps a renewal key for fresh ones. Null when it no longer works. */
export async function renewKeys(input: { refresh: string; clientId: string }) {
  const found = await findToken(input.refresh, "refresh")
  if (!found || found.connection.clientId !== input.clientId) return null
  if (!(await spendToken(found.token.hash))) {
    const [row] = await db.select({ usedAt: agentTokens.usedAt }).from(agentTokens).where(eq(agentTokens.hash, found.token.hash))
    if (!row?.usedAt || Date.now() - row.usedAt.getTime() > RENEW_GRACE) {
      await deleteAgentConnection(found.connection.id)
      return null
    }
  }
  return { email: found.connection.email, ...(await issueKeys(found.connection)) }
}

/** Who an agent's key acts for, and its limits. Null when the key doesn't work. */
export async function findAgent(access: string): Promise<AgentActor | null> {
  const found = await findToken(access, "access")
  if (!found) return null
  const { id, email, level, workspaceIds } = found.connection
  return { connectionId: id, email, level: level === "edit" ? "edit" : "view", workspaceIds }
}

/** Ends the connection a key belongs to, when the app itself signs out. */
export async function revokeByToken(token: string, clientId: string) {
  const found = await findToken(token, "refresh") ?? await findToken(token, "access")
  if (found && found.connection.clientId === clientId) await deleteAgentConnection(found.connection.id)
}

/** Notes that an agent asked for something, at most every ten minutes. */
export async function recordAgentUse(connectionId: string) {
  const now = new Date()
  await db.update(agentConnections).set({ lastUsedAt: now }).where(and(
    eq(agentConnections.id, connectionId),
    or(isNull(agentConnections.lastUsedAt), lt(agentConnections.lastUsedAt, new Date(now.getTime() - 10 * MINUTE))),
  ))
}

/** The agents someone has connected that can still get in, newest first. */
export async function listAgentConnections(email: string) {
  return db.select({
    id: agentConnections.id, clientName: agentConnections.clientName, redirectUri: agentConnections.redirectUri,
    level: agentConnections.level, workspaceIds: agentConnections.workspaceIds,
    connectedAt: agentConnections.connectedAt, lastUsedAt: agentConnections.lastUsedAt,
  }).from(agentConnections).where(and(
    eq(agentConnections.email, email), isNotNull(agentConnections.connectedAt),
    exists(db.select({ hash: agentTokens.hash }).from(agentTokens).where(and(
      eq(agentTokens.connectionId, agentConnections.id), gt(agentTokens.expiresAt, new Date()),
    ))),
  )).orderBy(desc(agentConnections.createdAt))
}
