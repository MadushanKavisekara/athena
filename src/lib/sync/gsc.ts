import { searchconsole } from "@/lib/google/api"
import { upsertFacts, type Fact } from "@/db/facts"
import { fillRankingsFromSearchConsole } from "@/db/keywordPositions"
import { rangeDays, type DateRange } from "@/lib/dates"
import { authorizedGoogleClient, persistClientTokens } from "@/lib/google/oauth"

const PAGE_SIZE = 25_000

type SearchRow = {
  keys?: string[] | null
  clicks?: number | null
  impressions?: number | null
  ctr?: number | null
  position?: number | null
}

export async function syncSearchConsole(input: {
  workspaceId: string
  connectionId: string
  property: string
  range: DateRange
}) {
  const auth = await authorizedGoogleClient(input.workspaceId)
  const client = searchconsole({ version: "v1", auth })

  const totals = await queryAll(client, input.property, input.range, ["date"])
  const byDate = new Map(totals.map((row) => [row.keys?.[0] ?? "", row]))
  const facts: Fact[] = []
  for (const date of rangeDays(input.range)) {
    const row = byDate.get(date)
    const clicks = Number(row?.clicks ?? 0)
    const impressions = Number(row?.impressions ?? 0)
    facts.push(
      makeFact(input, date, "clicks", clicks),
      makeFact(input, date, "impressions", impressions),
      makeFact(input, date, "ctr", impressions ? clicks / impressions : 0),
      makeFact(input, date, "position", Number(row?.position ?? 0)),
    )
  }
  const factResult = await upsertFacts(facts)

  // Search terms and pages aren't kept (pages fetch them from Google when
  // needed); only the tracked keywords' positions are.
  await persistClientTokens(input.workspaceId, auth)
  await fillRankingsFromSearchConsole(input.workspaceId, input.range)

  await persistClientTokens(input.workspaceId, auth)
  return {
    written: factResult.written,
    skipped: factResult.skipped,
  }
}

function makeFact(
  input: { workspaceId: string; connectionId: string },
  date: string,
  metricKey: string,
  value: number,
): Fact {
  return {
    workspaceId: input.workspaceId,
    connectionId: input.connectionId,
    channelId: "organic_search",
    date,
    metricKey,
    value,
    source: "gsc",
  }
}

async function queryAll(
  client: ReturnType<typeof searchconsole>,
  siteUrl: string,
  range: DateRange,
  dimensions: string[],
) {
  const rows: SearchRow[] = []
  let startRow = 0

  while (true) {
    const response = await client.searchanalytics.query({
      siteUrl,
      requestBody: {
        startDate: range.from,
        endDate: range.to,
        dimensions,
        type: "web",
        aggregationType: dimensions.includes("page") ? "auto" : "byProperty",
        dataState: "final",
        rowLimit: PAGE_SIZE,
        startRow,
      },
    })
    const page = (response.data.rows ?? []) as SearchRow[]
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
    startRow += PAGE_SIZE
  }
  return rows
}
