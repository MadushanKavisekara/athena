import { searchconsole } from "@/lib/google/api"
import { analyticsadmin } from "@/lib/google/api"
import { ANALYTICS_SCOPE, authorizedGoogleClient, persistClientTokens } from "./oauth"
import { getStoredGoogleCredential } from "./credentials"
import type { GooglePropertyLists } from "./types"

export async function listGoogleProperties(
  workspaceId: string,
): Promise<GooglePropertyLists> {
  const auth = await authorizedGoogleClient(workspaceId)
  const stored = await getStoredGoogleCredential(workspaceId)
  const analyticsGranted = Boolean(stored?.scopes.includes(ANALYTICS_SCOPE))
  const searchConsole = searchconsole({ version: "v1", auth })
  const analyticsAdmin = analyticsadmin({ version: "v1beta", auth })

  const [sitesResponse, analyticsProperties] = await Promise.all([
    searchConsole.sites.list(),
    analyticsGranted ? listAnalyticsProperties(analyticsAdmin) : Promise.resolve([]),
  ])
  await persistClientTokens(workspaceId, auth)

  return {
    analyticsGranted,
    searchConsole: (sitesResponse.data.siteEntry ?? [])
      .filter((site) => Boolean(site.siteUrl))
      .map((site) => ({
        id: site.siteUrl ?? "",
        name: site.siteUrl ?? "",
        permissionLevel: site.permissionLevel ?? "unknown",
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    analytics: analyticsProperties.sort((a, b) =>
      `${a.accountName}/${a.name}`.localeCompare(`${b.accountName}/${b.name}`),
    ),
  }
}

async function listAnalyticsProperties(
  client: ReturnType<typeof analyticsadmin>,
) {
  const properties: GooglePropertyLists["analytics"] = []
  let pageToken: string | undefined

  do {
    const response = await client.accountSummaries.list({
      pageSize: 200,
      pageToken,
    })
    for (const account of response.data.accountSummaries ?? []) {
      for (const property of account.propertySummaries ?? []) {
        const id = property.property?.replace(/^properties\//, "")
        if (!id) continue
        properties.push({
          id,
          name: property.displayName ?? `Property ${id}`,
          accountName: account.displayName ?? "Google Analytics",
        })
      }
    }
    pageToken = response.data.nextPageToken ?? undefined
  } while (pageToken)

  return properties
}
