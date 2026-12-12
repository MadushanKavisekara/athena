import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser, requireWorkspaceAccess } from "@/lib/auth/access"
import { Panel } from "@/components/app/Panel"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { ConnectionRow } from "@/components/app/ConnectionRow"
import type { BingAccount } from "@/components/app/BingSourceControls"
import { IndexNowSettings } from "@/components/app/IntegrationSettings"
import { getActiveWorkspace } from "@/lib/workspace"
import { getConnections, getConnectionStatuses, getRecentSyncRuns } from "@/db/queries"
import { DATA_SOURCES, SOURCE_BY_ID, SOURCE_CATEGORIES, resolveSourceStatus } from "@/lib/dataSources"
import { relativeTime } from "@/lib/format"
import { cx } from "@/lib/utils"
import { currentUser } from "@/lib/auth/users"
import { getSeoSummary } from "@/db/seoResearch"
import { getUserSites } from "@/lib/bing/api"
import { getBingApiKey } from "@/lib/bing/credentials"
import { getPostHogSummary } from "@/lib/posthog/credentials"
import { safeErrorMessage } from "@/lib/security"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"

/** The Bing key is per person: check it is saved and list its sites, never send the key. */
async function loadBingAccount(workspaceId: string, ownerEmail: string): Promise<BingAccount> {
  await requireWorkspaceAccess(workspaceId)
  const apiKey = await getBingApiKey(ownerEmail)
  if (!apiKey) return { hasKey: false, sites: [], sitesError: null }
  try {
    return { hasKey: true, sites: await getUserSites(apiKey), sitesError: null }
  } catch (error) {
    return {
      hasKey: true,
      sites: [],
      sitesError: safeErrorMessage(error, "Couldn't reach Bing. Check the key and try again."),
    }
  }
}

const loadIntegrations = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const { workspace } = await getActiveWorkspace()
    if (!workspace) return null
    const user = await currentUser()
    if (!user) return null

    const [seoConnection, postHog, connections, statuses, syncs, bing] = await Promise.all([
      getSeoSummary({ workspaceId: workspace.id, ownerEmail: user.email }),
      getPostHogSummary(workspace.id),
      getConnections(workspace.id),
      getConnectionStatuses(workspace.id),
      getRecentSyncRuns(workspace.id, 8),
      loadBingAccount(workspace.id, user.email),
    ])

    const byProvider = Object.fromEntries(connections.map((c) => [c.provider, c]))
    const values: Record<string, unknown> = {
      ...workspace,
      dataforseoConnection: seoConnection.connected,
      posthogConnection: postHog.connected,
    }
    const sources = DATA_SOURCES.map((source) => ({
      id: source.id,
      status: resolveSourceStatus(
        source,
        values,
        source.id === "dataforseo" && seoConnection.connected ? "connected" : statuses[source.id],
      ),
    }))
    // Nudge the first search engine that still needs connecting, nothing else.
    const nextToConnect = sources.find(
      ({ id, status }) => SOURCE_BY_ID[id].category === "search" && status !== "connected" && status !== "configured",
    )?.id ?? null
    const openSource = typeof params.source === "string" ? params.source : null
    const error =
      typeof params.syncError === "string"
        ? params.syncError
        : typeof params.googleError === "string"
          ? params.googleError
          : null
    const notice =
      typeof params.sync === "string"
        ? params.sync
        : params.google === "cancelled"
          ? "Google wasn't connected. You can try again any time."
          : params.google ? "Google connected." : null
    const quiet = params.google === "cancelled"

    return {
      workspace,
      seoConnection,
      postHog,
      bing,
      sources,
      byProvider,
      nextToConnect,
      openSource,
      error,
      notice,
      quiet,
      syncs: syncs.map((s) => ({
        id: s.id,
        provider: s.provider,
        status: s.status,
        rowsWritten: s.rowsWritten,
        rowsSkipped: s.rowsSkipped,
        dateFrom: s.dateFrom,
        dateTo: s.dateTo,
        error: s.error,
        startedAt: s.startedAt,
      })),
    }
  })

export const Route = createFileRoute("/_main/settings/integrations/")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadIntegrations({ data: deps }),
  head: () => pageTitle("Integrations"),
  pendingComponent: () => <PageSkeleton sections={["table", "table", "table"]} bare />,
  component: IntegrationsPage,
})

function IntegrationsPage() {
  const data = Route.useLoaderData()
  if (!data) return null
  const { workspace, seoConnection, postHog, bing, sources, byProvider, nextToConnect, openSource, error, notice, quiet, syncs } = data

  return (
    <div className="space-y-3.5">
      {(error || notice) && (
        <p className={cx("flex items-center gap-2 text-sm", error ? "text-(--bad-text)" : quiet ? "text-(--fg-3)" : "text-(--good-text)")}>
          <span className={cx("size-1.5 rounded-full", error ? "bg-(--bad)" : quiet ? "bg-(--fg-3)" : "bg-(--good)")} aria-hidden />
          {error ?? notice}
        </p>
      )}

      {SOURCE_CATEGORIES.map((category) => {
        const rows = sources.filter(({ id }) => SOURCE_BY_ID[id].category === category.id)
        if (rows.length === 0) return null
        return (
          <Panel key={category.id} title={category.title} description={category.description} bodyClassName="p-0">
            {rows.map(({ id, status }) => (
              <ConnectionRow
                key={id}
                source={SOURCE_BY_ID[id]}
                status={status}
                workspace={workspace}
                connection={byProvider[id]}
                open={openSource === id}
                emphasis={id === nextToConnect}
                seoConnection={seoConnection}
                postHog={postHog}
                bing={bing}
                canManage={true}
              />
            ))}
          </Panel>
        )
      })}

      <Panel
        title="IndexNow"
        description="Tell Bing, Yandex and other search engines about new or changed pages at once."
      >
        <IndexNowSettings workspaceId={workspace.id} domain={workspace.domain} indexNowKey={workspace.indexNowKey} />
      </Panel>

      <Panel title="Recent updates" description="Connected sources update every morning. Sync now runs one straight away." bodyClassName="p-0">
        {syncs.length === 0 ? (
          <p className="px-4 py-3 text-sm text-(--muted-2)">Nothing synced yet.</p>
        ) : (
          <ul>
            {syncs.map((s) => {
              const failed = s.status === "error"
              const running = s.status === "running"
              return (
                <li key={s.id} className="flex items-center gap-3 border-b border-(--line) px-4 py-2.5 text-sm last:border-b-0">
                  <span
                    className={cx("size-1.5 shrink-0 rounded-full", failed ? "bg-(--bad)" : running ? "bg-(--accent)" : "bg-(--good)")}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate leading-5 text-(--fg-2)">
                    {SOURCE_BY_ID[s.provider]?.name ?? s.provider}
                    {failed && s.error && <span className="block truncate text-xs text-(--bad-text)">{s.error}</span>}
                  </span>
                  <span
                    className="shrink-0 text-xs tabular-nums text-(--muted-2)"
                    title={[
                      s.dateFrom && s.dateTo ? `${s.dateFrom} to ${s.dateTo}` : "",
                      s.rowsSkipped ? `${s.rowsSkipped} kept as manual entries` : "",
                    ].filter(Boolean).join(". ")}
                  >
                    {failed ? "Failed" : running ? "Running" : `${s.rowsWritten.toLocaleString()} rows`}
                    {" · "}
                    {relativeTime(s.startedAt)}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
    </div>
  )
}
