const BASE = "https://ssl.bing.com/webmaster/api.svc/json"

export type BingDailyTraffic = { date: string; clicks: number; impressions: number }

export type BingStatRow = {
  key: string
  date: string
  clicks: number
  impressions: number
  position: number
}

type RawTraffic = { Date: string; Clicks: number; Impressions: number }
type RawStat = {
  Date: string
  Clicks: number
  Impressions: number
  AvgImpressionPosition: number
  Query: string
}
type RawSite = { Url: string; IsVerified: boolean }

async function call<T>(method: string, apiKey: string, params: Record<string, string> = {}) {
  const url = new URL(`${BASE}/${method}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  url.searchParams.set("apikey", apiKey)

  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(60_000) })
  const text = await res.text()
  if (!res.ok) throw new Error(readableBingError(res.status, text))
  const body = JSON.parse(text) as { d?: T }
  return body.d ?? ([] as T)
}

function readableBingError(status: number, body: string) {
  if (status === 401 || /InvalidApiKey|NotAuthorized/i.test(body)) {
    return "Bing didn't accept the API key. Copy it again from Bing Webmaster Tools, Settings, API access."
  }
  if (/NotFound|not verified|UserNotAuthorized/i.test(body)) {
    return "Bing doesn't know this site under your account. Check the site address matches Bing Webmaster Tools exactly."
  }
  return `Bing returned an error (${status}).`
}

/** "/Date(1399100400000-0700)/" to "2014-05-03", read in UTC. */
export function parseBingDate(value: string) {
  const ms = Number(/\/Date\((-?\d+)/.exec(value)?.[1])
  if (!Number.isFinite(ms)) return null
  return new Date(ms).toISOString().slice(0, 10)
}

export async function getUserSites(apiKey: string) {
  const sites = await call<RawSite[]>("GetUserSites", apiKey)
  return sites.filter((s) => s.IsVerified).map((s) => s.Url)
}

/** Daily clicks and impressions, as far back as Bing keeps (about six months). */
export async function getDailyTraffic(apiKey: string, siteUrl: string) {
  const rows = await call<RawTraffic[]>("GetRankAndTrafficStats", apiKey, { siteUrl })
  return rows.flatMap((r): BingDailyTraffic[] => {
    const date = parseBingDate(r.Date)
    return date ? [{ date, clicks: r.Clicks ?? 0, impressions: r.Impressions ?? 0 }] : []
  })
}

async function getStats(method: "GetQueryStats" | "GetPageStats", apiKey: string, siteUrl: string) {
  const rows = await call<RawStat[]>(method, apiKey, { siteUrl })
  return rows.flatMap((r): BingStatRow[] => {
    const date = parseBingDate(r.Date)
    if (!date || !r.Query) return []
    return [{
      key: r.Query,
      date,
      clicks: r.Clicks ?? 0,
      impressions: r.Impressions ?? 0,
      // Bing sends -1 when it has no position for the week.
      position: r.AvgImpressionPosition > 0 ? r.AvgImpressionPosition : 0,
    }]
  })
}

/** Weekly rows per search term. */
export const getQueryStats = (apiKey: string, siteUrl: string) =>
  getStats("GetQueryStats", apiKey, siteUrl)

/** Weekly rows per page. Bing puts the page address in the Query field. */
export const getPageStats = (apiKey: string, siteUrl: string) =>
  getStats("GetPageStats", apiKey, siteUrl)
