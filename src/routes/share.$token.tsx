import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { and, eq, isNull } from "drizzle-orm"
import { db } from "@/db"
import { workspaces } from "@/db/schema"
import { headers } from "@/server/request"
import { buildOverview } from "@/server/overview"
import { consumeRequestLimit, REQUEST_LIMITS, requestClient } from "@/lib/requestLimits"
import { PageHeader } from "@/components/app/PageHeader"
import { OverviewBody } from "@/components/app/OverviewBody"
import { plainSearch } from "@/lib/router/search"
import { siteConfig } from "@/app/siteConfig"
import type { SearchParams } from "@/lib/searchParams"

/** A share token: 32 random bytes, base64url, as createShareLink makes them. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/

/**
 * The read-only shared view of one website's Overview. No sign-in: the
 * token in the address is the key. Turning the link off (or making a new
 * one) clears the token, so an old address shows "turned off" at once.
 */
const loadShared = createServerFn()
  .validator((input: { token: string; search: SearchParams }) => input)
  .handler(async ({ data }) => {
    // Public, so every view counts against the visitor's own limit.
    await consumeRequestLimit("share", requestClient(await headers()), REQUEST_LIMITS.share)
    if (!TOKEN.test(data.token)) return null
    const [workspace] = await db
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.shareToken, data.token), isNull(workspaces.archivedAt)))
      .limit(1)
    if (!workspace) return null
    const overview = await buildOverview(workspace, data.search)
    return {
      name: workspace.name,
      domain: workspace.domain,
      // Nothing private rides along: no ids, no setup state.
      overview: { ...overview, workspaceId: "", setup: null },
    }
  })

export const Route = createFileRoute("/share/$token")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps }) => loadShared({ data: { token: params.token, search: deps } }),
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.name} · ${siteConfig.name}` : siteConfig.name },
      // A private link: keep it out of search engines.
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  // Numbers change once a morning; keep a viewed range for five minutes.
  staleTime: 5 * 60_000,
  component: SharedOverview,
})

function SharedOverview() {
  const data = Route.useLoaderData()
  if (!data) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-(--bg) px-4">
        <div className="card max-w-sm p-6 text-center">
          <p className="text-sm font-semibold text-(--fg)">This link is turned off</p>
          <p className="mt-1.5 text-[13px] text-(--muted)">
            Ask whoever sent it for a new one.
          </p>
        </div>
      </main>
    )
  }
  return (
    <div className="min-h-dvh bg-(--bg)">
      <header className="flex h-[52px] items-center gap-2.5 border-b border-(--line) px-4 lg:px-6">
        <span className="text-sm font-medium text-(--fg)">{data.name}</span>
        <span className="text-(--muted)">/</span>
        <span className="truncate text-sm text-(--muted)">{data.domain}</span>
        <span className="ml-auto rounded-full bg-(--ink)/[0.05] px-2.5 py-1 text-xs text-(--muted) shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ink)_9%,transparent)]">
          Read-only view
        </span>
      </header>
      <main className="mx-auto max-w-[1400px] px-4 py-4 sm:px-5 lg:px-6 lg:pt-[22px] lg:pb-12">
        <PageHeader title="Overview" filters={data.overview.filters} />
        <OverviewBody data={data.overview} shared />
      </main>
    </div>
  )
}
