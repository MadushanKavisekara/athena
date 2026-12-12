import "@tanstack/react-start/server-only"
import { createHmac } from "node:crypto"
import { isIP } from "node:net"
import { eq, sql } from "drizzle-orm"
import { db } from "@/db"
import { serverRequestLimits } from "@/db/schema"

export const REQUEST_LIMITS = {
  login: { count: 30, seconds: 600 },
  loginTotal: { count: 120, seconds: 60 },
  reads: { count: 300, seconds: 60 },
  actions: { count: 120, seconds: 60 },
  upload: { count: 20, seconds: 600 },
  provider: { count: 20, seconds: 60 },
  job: { count: 6, seconds: 600 },
  cron: { count: 2, seconds: 600 },
  /** Views of a share link, per visitor. */
  share: { count: 60, seconds: 60 },
} as const

export class RequestLimitError extends Error {
  constructor(public retryAfter: number) { super("Too many requests. Wait a moment and try again.") }
}

let lastPrune = 0

/** Atomic database counters, shared by every worker and protected by RLS. */
export async function consumeRequestLimit(scope: string, subject: string, budget: { count: number; seconds: number }) {
  const secret = process.env.SESSION_SECRET
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error("Request protection is not configured.")
  const key = createHmac("sha256", secret).update(`${scope}\0${subject}`).digest("hex")
  if (Date.now() - lastPrune > 600_000) {
    await db.delete(serverRequestLimits).where(sql`${serverRequestLimits.expiresAt} < now()`)
    lastPrune = Date.now()
  }
  const [allowed] = await db.insert(serverRequestLimits).values({
    key,
    requestCount: 1,
    expiresAt: sql`now() + ${budget.seconds} * interval '1 second'`,
  }).onConflictDoUpdate({
    target: serverRequestLimits.key,
    set: {
      requestCount: sql`CASE WHEN ${serverRequestLimits.expiresAt} <= now() THEN 1 ELSE ${serverRequestLimits.requestCount} + 1 END`,
      expiresAt: sql`CASE WHEN ${serverRequestLimits.expiresAt} <= now() THEN now() + ${budget.seconds} * interval '1 second' ELSE ${serverRequestLimits.expiresAt} END`,
    },
    setWhere: sql`${serverRequestLimits.expiresAt} <= now() OR ${serverRequestLimits.requestCount} < ${budget.count}`,
  }).returning({ key: serverRequestLimits.key })
  if (allowed) return
  const [row] = await db.select({ expiresAt: serverRequestLimits.expiresAt }).from(serverRequestLimits).where(eq(serverRequestLimits.key, key))
  throw new RequestLimitError(Math.max(1, Math.ceil(((row?.expiresAt.getTime() ?? Date.now() + 60_000) - Date.now()) / 1000)))
}

/** Only trust an IP header supplied and overwritten by the hosting proxy. */
export function requestClient(headers: Headers) {
  const name = process.env.TRUSTED_PROXY_IP_HEADER?.toLowerCase()
  const value = name ? headers.get(name)?.split(",")[0]?.trim() : undefined
  return value && isIP(value) ? value : "shared-installation"
}

export function requestLimitResponse(error: unknown) {
  return Response.json({ error: error instanceof RequestLimitError ? error.message : "Request protection is unavailable. Try again shortly." }, {
    status: error instanceof RequestLimitError ? 429 : 503,
    headers: { "Retry-After": String(error instanceof RequestLimitError ? error.retryAfter : 60), "Cache-Control": "private, no-store" },
  })
}
