import "@tanstack/react-start/server-only"
import { createHmac } from "node:crypto"
import { isIP } from "node:net"
import { eq, lt, sql } from "drizzle-orm"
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

/**
 * Per-minute budgets (every page visit, saves, share views) use Cloudflare's
 * rate limiter, which answers on the spot without a trip to the database.
 * Each binding in wrangler.jsonc allows a fixed number of requests a minute.
 */
type RateLimiter = { limit(options: { key: string }): Promise<{ success: boolean }> }
const PER_MINUTE: Record<number, string> = { 20: "RATE_20", 60: "RATE_60", 120: "RATE_120", 300: "RATE_300" }

async function rateLimiter(budget: { count: number; seconds: number }) {
  if (budget.seconds !== 60 || !PER_MINUTE[budget.count]) return null
  try {
    const { env } = await import("cloudflare:workers")
    return ((env as Record<string, unknown>)[PER_MINUTE[budget.count]] as RateLimiter | undefined) ?? null
  } catch {
    // Scripts and tests: no Worker, so the database counter below.
    return null
  }
}

/**
 * Atomic counters shared by every worker. Per-minute budgets go to the rate
 * limiter; longer windows (sign-in attempts, uploads, jobs) to the database.
 */
export async function consumeRequestLimit(scope: string, subject: string, budget: { count: number; seconds: number }) {
  const secret = process.env.SESSION_SECRET
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error("Request protection is not configured.")
  const key = createHmac("sha256", secret).update(`${scope}\0${subject}`).digest("hex")
  const limiter = await rateLimiter(budget)
  if (limiter) {
    const { success } = await limiter.limit({ key })
    if (success) return
    throw new RequestLimitError(60)
  }
  const now = Date.now()
  if (now - lastPrune > 600_000) {
    await db.delete(serverRequestLimits).where(lt(serverRequestLimits.expiresAt, new Date(now)))
    lastPrune = now
  }
  const expiry = now + budget.seconds * 1000
  const [allowed] = await db.insert(serverRequestLimits).values({
    key,
    requestCount: 1,
    expiresAt: new Date(expiry),
  }).onConflictDoUpdate({
    target: serverRequestLimits.key,
    set: {
      requestCount: sql`CASE WHEN ${serverRequestLimits.expiresAt} <= ${now} THEN 1 ELSE ${serverRequestLimits.requestCount} + 1 END`,
      expiresAt: sql`CASE WHEN ${serverRequestLimits.expiresAt} <= ${now} THEN ${expiry} ELSE ${serverRequestLimits.expiresAt} END`,
    },
    setWhere: sql`${serverRequestLimits.expiresAt} <= ${now} OR ${serverRequestLimits.requestCount} < ${budget.count}`,
  }).returning({ key: serverRequestLimits.key })
  if (allowed) return
  const [row] = await db.select({ expiresAt: serverRequestLimits.expiresAt }).from(serverRequestLimits).where(eq(serverRequestLimits.key, key))
  throw new RequestLimitError(Math.max(1, Math.ceil(((row?.expiresAt.getTime() ?? now + 60_000) - now) / 1000)))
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
