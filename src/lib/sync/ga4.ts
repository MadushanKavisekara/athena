import { analyticsdata } from "@/lib/google/api"
import { eq } from "drizzle-orm"
import { db } from "@/db"
import { upsertFacts, type Fact } from "@/db/facts"
import { replaceAiReferrals, type AiReferralInput } from "@/db/googleDetails"
import { settings, workspaces } from "@/db/schema"
import {
  AI_SOURCES,
  DEFAULT_AI_REFERRER_PATTERNS,
  type AiSourceId,
} from "@/lib/constants"
import { rangeDays, type DateRange } from "@/lib/dates"
import { authorizedGoogleClient, persistClientTokens } from "@/lib/google/oauth"
import { compactGoogleDate } from "./ranges"

type ReportRow = {
  dimensionValues?: Array<{ value?: string | null }> | null
  metricValues?: Array<{ value?: string | null }> | null
}

export async function syncGoogleAnalytics(input: {
  workspaceId: string
  connectionId: string
  propertyId: string
  range: DateRange
}) {
  const auth = await authorizedGoogleClient(input.workspaceId)
  const client = analyticsdata({ version: "v1beta", auth })
  const patterns = await readAiReferrerPatterns(input.workspaceId)

  const organicRows = await runReport(client, input.propertyId, {
    dateRanges: [{ startDate: input.range.from, endDate: input.range.to }],
    dimensions: [{ name: "date" }],
    metrics: [{ name: "sessions" }, { name: "keyEvents" }],
    dimensionFilter: {
      filter: {
        fieldName: "sessionDefaultChannelGroup",
        stringFilter: {
          matchType: "EXACT",
          value: "Organic Search",
          caseSensitive: false,
        },
      },
    },
  })

  const organicByDate = new Map(
    organicRows.map((row) => [
      compactGoogleDate(dimension(row, 0)),
      { sessions: metric(row, 0), conversions: metric(row, 1) },
    ]),
  )
  const facts: Fact[] = []
  for (const date of rangeDays(input.range)) {
    const values = organicByDate.get(date) ?? { sessions: 0, conversions: 0 }
    facts.push(
      makeFact(input, "organic_search", date, "sessions", values.sessions),
      makeFact(
        input,
        "organic_search",
        date,
        "conversions",
        values.conversions,
      ),
    )
  }

  const sourceValues = [
    ...new Set(Object.values(patterns).flat().map(normalizeSource)),
  ].filter(Boolean)
  const aiRows = sourceValues.length
    ? await runReport(client, input.propertyId, {
        dateRanges: [{ startDate: input.range.from, endDate: input.range.to }],
        dimensions: [
          { name: "date" },
          { name: "sessionSource" },
          { name: "landingPagePlusQueryString" },
        ],
        metrics: [
          { name: "sessions" },
          { name: "engagedSessions" },
          { name: "keyEvents" },
        ],
        dimensionFilter: {
          filter: {
            fieldName: "sessionSource",
            inListFilter: { values: sourceValues, caseSensitive: false },
          },
        },
      })
    : []

  const combined = new Map<string, AiReferralInput>()
  for (const row of aiRows) {
    const date = compactGoogleDate(dimension(row, 0))
    const aiSource = classifySource(dimension(row, 1), patterns)
    if (!aiSource) continue
    const landingPage = dimension(row, 2) || "(all)"
    const key = `${date}|${aiSource}|${landingPage}`
    const current = combined.get(key)
    combined.set(key, {
      workspaceId: input.workspaceId,
      date,
      aiSource,
      landingPage,
      sessions: Number(current?.sessions ?? 0) + metric(row, 0),
      engagedSessions: Number(current?.engagedSessions ?? 0) + metric(row, 1),
      conversions: Number(current?.conversions ?? 0) + metric(row, 2),
      source: "ga4",
    })
  }
  const referrals = [...combined.values()]
  await replaceAiReferrals(input.workspaceId, input.range.from, input.range.to, referrals)

  const aiByDate = new Map<
    string,
    { sessions: number; engaged: number; conversions: number }
  >()
  for (const row of referrals) {
    const current = aiByDate.get(row.date) ?? {
      sessions: 0,
      engaged: 0,
      conversions: 0,
    }
    current.sessions += Number(row.sessions ?? 0)
    current.engaged += Number(row.engagedSessions ?? 0)
    current.conversions += Number(row.conversions ?? 0)
    aiByDate.set(row.date, current)
  }
  for (const date of rangeDays(input.range)) {
    const values = aiByDate.get(date) ?? {
      sessions: 0,
      engaged: 0,
      conversions: 0,
    }
    facts.push(
      makeFact(input, "ai_search", date, "ai_sessions", values.sessions),
      makeFact(
        input,
        "ai_search",
        date,
        "ai_engaged_sessions",
        values.engaged,
      ),
      makeFact(
        input,
        "ai_search",
        date,
        "ai_conversions",
        values.conversions,
      ),
    )
  }

  const factResult = await upsertFacts(facts)
  await persistClientTokens(input.workspaceId, auth)
  return {
    written: factResult.written + referrals.length,
    skipped: factResult.skipped,
  }
}

function makeFact(
  input: { workspaceId: string; connectionId: string },
  channelId: "organic_search" | "ai_search",
  date: string,
  metricKey: string,
  value: number,
): Fact {
  return {
    workspaceId: input.workspaceId,
    connectionId: input.connectionId,
    channelId,
    date,
    metricKey,
    value,
    source: "ga4",
  }
}

export function classifySource(
  value: string,
  patterns: Record<AiSourceId, string[]>,
) {
  const source = normalizeSource(value)
  return AI_SOURCES.find(({ id }) =>
    patterns[id].some((pattern) => {
      const clean = normalizeSource(pattern)
      return source === clean || source.endsWith(`.${clean}`)
    }),
  )?.id
}

export function normalizeSource(value: string) {
  return value
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0]
}

function dimension(row: ReportRow, index: number) {
  return row.dimensionValues?.[index]?.value ?? ""
}

function metric(row: ReportRow, index: number) {
  return Number(row.metricValues?.[index]?.value ?? 0)
}

async function runReport(
  client: ReturnType<typeof analyticsdata>,
  propertyId: string,
  requestBody: Record<string, unknown>,
) {
  const rows: ReportRow[] = []
  const limit = 100_000
  let offset = 0

  while (true) {
    const response = await client.properties.runReport({
      property: `properties/${propertyId}`,
      requestBody: {
        ...requestBody,
        limit: String(limit),
        offset: String(offset),
        returnPropertyQuota: true,
      },
    })
    const page = (response.data.rows ?? []) as ReportRow[]
    rows.push(...page)
    const rowCount = Number(response.data.rowCount ?? rows.length)
    if (rows.length >= rowCount || page.length < limit) break
    offset += limit
  }
  return rows
}

export async function readAiReferrerPatterns(workspaceId: string) {
  const [workspace] = await db.select({ ownerEmail: workspaces.ownerEmail }).from(workspaces).where(eq(workspaces.id, workspaceId))
  if (!workspace) throw new Error("Workspace not found.")
  const [row] = await db
    .select()
    .from(settings)
    .where(eq(settings.key, `ai_referrer_patterns:${workspace.ownerEmail}`))
  return (row?.value ?? DEFAULT_AI_REFERRER_PATTERNS) as Record<
    AiSourceId,
    string[]
  >
}
