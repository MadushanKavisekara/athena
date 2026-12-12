import { upsertFacts, type Fact } from "@/db/facts"
import { getDailyTraffic } from "@/lib/bing/api"

/**
 * Bing has no date parameters: every call returns everything it still keeps
 * (about six months). Each sync rewrites the daily totals it was given, and
 * older days already saved stay as the long-term archive.
 */
export async function syncBing(input: {
  workspaceId: string
  connectionId: string
  apiKey: string
  siteUrl: string
}) {
  // Only daily totals are kept. Bing's search terms and pages are fetched
  // when a page shows them (src/lib/searchDetail.ts).
  const daily = await getDailyTraffic(input.apiKey, input.siteUrl)

  const facts: Fact[] = daily.flatMap((day) => [
    fact(input, day.date, "bing_clicks", day.clicks),
    fact(input, day.date, "bing_impressions", day.impressions),
  ])
  const factResult = await upsertFacts(facts)

  const dates = daily.map((d) => d.date).sort()
  return {
    written: factResult.written,
    skipped: factResult.skipped,
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
  }
}

function fact(
  input: { workspaceId: string; connectionId: string },
  date: string,
  metricKey: string,
  value: number,
): Fact {
  return {
    workspaceId: input.workspaceId,
    connectionId: input.connectionId,
    channelId: "bing_search",
    date,
    metricKey,
    value,
    source: "bing",
  }
}
