import { addDays, min } from "date-fns"
import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { upsertFacts, type Fact } from "@/db/facts"
import { replaceAiReferrals, type AiReferralInput } from "@/db/googleDetails"
import { connections, workspaces } from "@/db/schema"
import { fromISO, rangeDays, toISO, type DateRange } from "@/lib/dates"
import { hogqlString, runHogQL, type PostHogCredentials } from "@/lib/posthog/api"
import { classifySource, normalizeSource, readAiReferrerPatterns } from "./ga4"

/** PostHog stops a query after 10 seconds, so long ranges are read in parts. */
const CHUNK_DAYS = 92

/**
 * Daily visits from PostHog: sessions that arrived from search, and sessions
 * referred by AI assistants (with their landing pages). Writes the same
 * metrics as Google Analytics, at a lower priority, so a site with both keeps
 * GA4's numbers and a site with only PostHog still gets the full picture.
 */
export async function syncPostHog(input: {
  workspaceId: string
  connectionId: string
  credentials: PostHogCredentials
  range: DateRange
}) {
  const patterns = await readAiReferrerPatterns(input.workspaceId)
  // Path rules such as "bing.com/chat" would match all of bing.com here,
  // because PostHog keeps only the referring host. Hosts alone are safe.
  const hosts = [
    ...new Set(
      Object.values(patterns)
        .flat()
        .filter((pattern) => !pattern.replace(/^https?:\/\//, "").includes("/"))
        .map(normalizeSource)
        .filter((host) => /^[a-z0-9.-]+$/.test(host))
        .flatMap((host) => [host, `www.${host}`]),
    ),
  ]

  const organicByDate = new Map<string, number>()
  const referrals = new Map<string, AiReferralInput>()

  for (const part of chunks(input.range)) {
    const where = `toDate($start_timestamp) >= toDate(${hogqlString(part.from)}) AND toDate($start_timestamp) <= toDate(${hogqlString(part.to)})`
    const organic = await runHogQL(
      input.credentials,
      `SELECT toString(toDate($start_timestamp)) AS day, count() AS sessions
       FROM sessions
       WHERE ${where} AND $channel_type = 'Organic Search'
       GROUP BY day ORDER BY day LIMIT 50000`,
      "athena_organic_sessions",
    )
    for (const row of organic) organicByDate.set(String(row.day), Number(row.sessions ?? 0))

    if (hosts.length === 0) continue
    const ai = await runHogQL(
      input.credentials,
      `SELECT toString(toDate($start_timestamp)) AS day,
              $entry_referring_domain AS domain,
              $entry_pathname AS path,
              count() AS sessions,
              countIf($pageview_count > 1 OR $session_duration >= 10) AS engaged
       FROM sessions
       WHERE ${where} AND $entry_referring_domain IN (${hosts.map(hogqlString).join(", ")})
       GROUP BY day, domain, path LIMIT 50000`,
      "athena_ai_referrals",
    )
    for (const row of ai) {
      const aiSource = classifySource(String(row.domain ?? ""), patterns)
      if (!aiSource) continue
      const date = String(row.day)
      const landingPage = String(row.path || "(all)")
      const key = `${date}|${aiSource}|${landingPage}`
      const current = referrals.get(key)
      referrals.set(key, {
        workspaceId: input.workspaceId,
        date,
        aiSource,
        landingPage,
        sessions: Number(current?.sessions ?? 0) + Number(row.sessions ?? 0),
        engagedSessions: Number(current?.engagedSessions ?? 0) + Number(row.engaged ?? 0),
        conversions: 0,
        source: "posthog",
      })
    }
  }

  const facts: Fact[] = []
  const aiByDate = new Map<string, { sessions: number; engaged: number }>()
  for (const row of referrals.values()) {
    const current = aiByDate.get(row.date) ?? { sessions: 0, engaged: 0 }
    current.sessions += Number(row.sessions ?? 0)
    current.engaged += Number(row.engagedSessions ?? 0)
    aiByDate.set(row.date, current)
  }
  for (const date of rangeDays(input.range)) {
    const ai = aiByDate.get(date) ?? { sessions: 0, engaged: 0 }
    facts.push(
      fact(input, "organic_search", date, "sessions", organicByDate.get(date) ?? 0),
      fact(input, "ai_search", date, "ai_sessions", ai.sessions),
      fact(input, "ai_search", date, "ai_engaged_sessions", ai.engaged),
    )
  }

  // Google Analytics stays the source for the assistant and landing page
  // breakdown when both are connected, so the two never add up twice.
  const rows = [...referrals.values()]
  const keepDetail = !(await usesGoogleAnalytics(input.workspaceId))
  if (keepDetail) await replaceAiReferrals(input.workspaceId, input.range.from, input.range.to, rows)

  const result = await upsertFacts(facts)
  return { written: result.written + (keepDetail ? rows.length : 0), skipped: result.skipped }
}

async function usesGoogleAnalytics(workspaceId: string) {
  const [row] = await db
    .select({ propertyId: workspaces.ga4PropertyId, status: connections.status })
    .from(workspaces)
    .leftJoin(connections, and(eq(connections.workspaceId, workspaces.id), eq(connections.provider, "ga4")))
    .where(eq(workspaces.id, workspaceId))
  return Boolean(row?.propertyId) && (row?.status === "connected" || row?.status === "configured")
}

function chunks(range: DateRange): DateRange[] {
  const parts: DateRange[] = []
  const end = fromISO(range.to)
  let start = fromISO(range.from)
  while (start <= end) {
    const partEnd = min([addDays(start, CHUNK_DAYS - 1), end])
    parts.push({ from: toISO(start), to: toISO(partEnd) })
    start = addDays(partEnd, 1)
  }
  return parts
}

function fact(
  input: { workspaceId: string; connectionId: string },
  channelId: "organic_search" | "ai_search",
  date: string,
  metricKey: string,
  value: number,
): Fact {
  return { workspaceId: input.workspaceId, connectionId: input.connectionId, channelId, date, metricKey, value, source: "posthog" }
}
